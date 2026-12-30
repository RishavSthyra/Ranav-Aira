type FetchPriority = "high" | "low" | "auto";

type BrowserImage = HTMLImageElement & {
  fetchPriority?: FetchPriority;
};

type BrowserLink = HTMLLinkElement & {
  fetchPriority?: FetchPriority;
};

type IdleCallbackHandle = number;
type IdleDeadline = {
  didTimeout: boolean;
  timeRemaining: () => number;
};

type IdleWindow = Window &
  typeof globalThis & {
    requestIdleCallback?: (
      callback: (deadline: IdleDeadline) => void,
      options?: { timeout?: number },
    ) => IdleCallbackHandle;
    cancelIdleCallback?: (handle: IdleCallbackHandle) => void;
  };

type BrochureImageWarmupOptions = {
  cacheOnly?: boolean;
  criticalCount?: number;
  priorityUrls?: string[];
  concurrency?: number;
  idleTimeoutMs?: number;
};

type BrochureImagePreloadOptions = {
  priorityUrls?: string[];
  concurrency?: number;
  onProgress?: (completed: number, total: number) => void;
};

const warmedBrochureImageUrls = new Set<string>();
const queuedBrochureImageUrls = new Set<string>();
const pendingBrochureImageUrls = new Map<string, Promise<void>>();
const cachedBrochureImageUrls = new Set<string>();
const pendingCacheUrls = new Map<string, Promise<void>>();

// Warm the HTTP disk cache without decoding the entire brochure into
// pixel buffers. The visible/nearby pages still use the image decoder below.
function cacheBrochureImage(url: string): Promise<void> {
  if (cachedBrochureImageUrls.has(url) || warmedBrochureImageUrls.has(url)) return Promise.resolve();
  const existing = pendingCacheUrls.get(url) ?? pendingBrochureImageUrls.get(url);
  if (existing) return existing;
  const controller = new AbortController();
  const timeout = window.setTimeout(() => controller.abort(), 30_000);
  const task = fetch(url, { cache: "force-cache", priority: "low", signal: controller.signal })
    .then(async response => {
      if (!response.ok) return;
      await response.arrayBuffer();
      cachedBrochureImageUrls.add(url);
    })
    .catch(() => undefined) // A later visit/preload can retry failed requests.
    .finally(() => {
      window.clearTimeout(timeout);
      pendingCacheUrls.delete(url);
    });
  pendingCacheUrls.set(url, task);
  return task;
}

function dedupeUrls(urls: string[]) {
  return [...new Set(urls.filter(Boolean))];
}

function preloadBrochureImage(
  url: string,
  fetchPriority: FetchPriority,
): Promise<void> {
  if (typeof document === "undefined" || warmedBrochureImageUrls.has(url)) {
    return Promise.resolve();
  }

  const pendingPreload = pendingBrochureImageUrls.get(url);

  if (pendingPreload) {
    return pendingPreload;
  }

  queuedBrochureImageUrls.add(url);
  const preloadPromise = new Promise<void>((resolve) => {
    const preloadLink = document.createElement("link") as BrowserLink;
    preloadLink.rel = "preload";
    preloadLink.as = "image";
    preloadLink.href = url;
    preloadLink.fetchPriority = fetchPriority;

    const image = new window.Image() as BrowserImage;
    image.decoding = "async";
    image.fetchPriority = fetchPriority;

    let settled = false;

    const finish = (didLoad: boolean) => {
      if (settled) {
        return;
      }

      settled = true;
      image.onload = null;
      image.onerror = null;
      preloadLink.remove();

      if (didLoad) {
        warmedBrochureImageUrls.add(url);
      }

      resolve();
    };

    const timeout = window.setTimeout(() => finish(false), 30_000);
    const start = () => {
      if (settled) return;
      document.head.appendChild(preloadLink);
      image.onload = () => { window.clearTimeout(timeout); finish(true); };
      image.onerror = () => { window.clearTimeout(timeout); finish(false); };
      image.src = url;
      if (image.complete) {
        window.clearTimeout(timeout);
        finish(image.naturalWidth > 0);
      } else if (typeof image.decode === "function") {
        void image.decode().then(() => {
          window.clearTimeout(timeout);
          finish(true);
        }, () => undefined);
      }
    };
    const cacheTask = pendingCacheUrls.get(url);
    if (cacheTask) void cacheTask.then(start);
    else start();
  }).finally(() => {
    queuedBrochureImageUrls.delete(url);
    pendingBrochureImageUrls.delete(url);
  });

  pendingBrochureImageUrls.set(url, preloadPromise);
  return preloadPromise;
}

export async function preloadBrochureImageSet(
  urls: string[],
  {
    priorityUrls = [],
    concurrency = 6,
    onProgress,
  }: BrochureImagePreloadOptions = {},
) {
  if (typeof window === "undefined") {
    return;
  }

  const baseQueue = dedupeUrls(urls);
  const priorityQueue = dedupeUrls(priorityUrls).filter((url) =>
    baseQueue.includes(url),
  );
  const queue = [
    ...priorityQueue,
    ...baseQueue.filter((url) => !priorityQueue.includes(url)),
  ];
  const priorityUrlSet = new Set(priorityQueue);
  const workerCount = Math.max(1, Math.min(concurrency, queue.length));
  let nextQueueIndex = 0;
  let completed = 0;

  onProgress?.(completed, queue.length);

  const runWorker = async () => {
    while (nextQueueIndex < queue.length) {
      const url = queue[nextQueueIndex];
      nextQueueIndex += 1;

      await preloadBrochureImage(
        url,
        priorityUrlSet.has(url) ? "high" : "low",
      );

      completed += 1;
      onProgress?.(completed, queue.length);
    }
  };

  await Promise.all(Array.from({ length: workerCount }, runWorker));
}

export function scheduleBrochureImageWarmup(
  urls: string[],
  {
    cacheOnly = false,
    criticalCount = 2,
    priorityUrls = [],
    concurrency = 2,
    idleTimeoutMs = 400,
  }: BrochureImageWarmupOptions = {},
) {
  if (typeof window === "undefined") {
    return () => undefined;
  }

  const runtimeWindow = window as IdleWindow;
  const baseQueue = dedupeUrls(urls);
  const criticalQueue = dedupeUrls([
    ...baseQueue.slice(0, criticalCount),
    ...priorityUrls,
  ]);
  const queue = [
    ...criticalQueue,
    ...baseQueue.filter((url) => !criticalQueue.includes(url)),
  ];

  if (queue.length === 0) {
    return () => undefined;
  }

  let cancelled = false;
  let nextQueueIndex = 0;
  let activeTasks = 0;
  let idleHandle: IdleCallbackHandle | null = null;
  let timerHandle: number | null = null;

  const clearScheduledPump = () => {
    if (idleHandle !== null && runtimeWindow.cancelIdleCallback) {
      runtimeWindow.cancelIdleCallback(idleHandle);
      idleHandle = null;
    }

    if (timerHandle !== null) {
      window.clearTimeout(timerHandle);
      timerHandle = null;
    }
  };

  const pumpQueue = () => {
    if (cancelled) {
      return;
    }

    clearScheduledPump();

    while (activeTasks < concurrency && nextQueueIndex < queue.length) {
      const url = queue[nextQueueIndex];
      nextQueueIndex += 1;

      if (
        !url ||
        (cacheOnly ? cachedBrochureImageUrls.has(url) || warmedBrochureImageUrls.has(url) : warmedBrochureImageUrls.has(url)) ||
        queuedBrochureImageUrls.has(url)
      ) {
        continue;
      }

      if (!cacheOnly) queuedBrochureImageUrls.add(url);
      activeTasks += 1;

      const fetchPriority = criticalQueue.includes(url) ? "high" : "low";

      void (cacheOnly ? cacheBrochureImage(url) : preloadBrochureImage(url, fetchPriority)).finally(() => {
        activeTasks = Math.max(0, activeTasks - 1);

        if (cancelled || nextQueueIndex >= queue.length) {
          return;
        }

        scheduleNextPump();
      });
    }
  };

  const scheduleNextPump = () => {
    if (
      cancelled ||
      nextQueueIndex >= queue.length ||
      activeTasks >= concurrency
    ) {
      return;
    }

    clearScheduledPump();

    if (runtimeWindow.requestIdleCallback) {
      idleHandle = runtimeWindow.requestIdleCallback(() => {
        idleHandle = null;
        pumpQueue();
      }, { timeout: idleTimeoutMs });
      return;
    }

    timerHandle = window.setTimeout(() => {
      timerHandle = null;
      pumpQueue();
    }, 120);
  };

  pumpQueue();
  scheduleNextPump();

  return () => {
    cancelled = true;
    clearScheduledPump();
  };
}
