import assert from "node:assert/strict";
import test from "node:test";
import { bindCachedMasterplanVideo } from "./masterplan-cached-video";
import { MasterplanVideoCache, startMasterplanVideoDownload } from "./masterplan-video-cache";

const url = "https://media.test/aira.mp4?v=test";
const tick = (ms = 10) => new Promise(resolve => setTimeout(resolve, ms));
async function until(check: () => boolean) {
  for (let i = 0; i < 100; i++) { if (check()) return; await tick(); }
  assert(check(), "Expected media state before timeout");
}

function harness({ cached = false, blobFails = false, gate }: { cached?: boolean; blobFails?: boolean; gate?: Promise<void> } = {}) {
  const page = Object.assign(new EventTarget(), { hidden: false });
  const saved = { document: globalThis.document, requestAnimationFrame: globalThis.requestAnimationFrame, cancelAnimationFrame: globalThis.cancelAnimationFrame };
  Object.assign(globalThis, {
    document: page,
    requestAnimationFrame: (callback: FrameRequestCallback) => setTimeout(() => callback(0), 1),
    cancelAnimationFrame: clearTimeout,
  });
  const sources: string[] = [];
  let source = "", time = 0, freezes = 0, draws = 0, requests = 0;
  let ready = 0, idle = false, target = 5.3;
  const video = Object.assign(new EventTarget(), {
    dataset: {} as Record<string, string>, crossOrigin: null as string | null,
    readyState: 0, duration: 12, paused: true, seeking: false,
    videoWidth: 3840, videoHeight: 2160, nextSibling: null,
    pause() { this.paused = true; },
    getAttribute(name: string) { return name === "src" && source ? source : null; },
    removeAttribute() { source = ""; },
    load() {
      if (!source) return;
      sources.push(source);
      if (source.startsWith("blob:") && blobFails) { queueMicrotask(() => video.dispatchEvent(new Event("error"))); return; }
      queueMicrotask(() => {
        this.readyState = 2;
        video.dispatchEvent(new Event("loadedmetadata"));
        video.dispatchEvent(new Event("loadeddata"));
        video.dispatchEvent(new Event("canplay"));
      });
    },
    ownerDocument: {
      createElement(type: string) {
        assert.equal(type, "canvas", "No second video decoder is created");
        let removed = false;
        return { width: 0, height: 0, className: "", dataset: {},
          getContext: () => ({ drawImage: () => { draws++; } }),
          remove: () => { if (!removed) { removed = true; freezes--; } },
        };
      },
    },
    parentElement: { insertBefore: () => { freezes++; } },
  });
  Object.defineProperties(video, {
    src: { get: () => source, set: (value: string) => {
      assert.equal(video.crossOrigin, "anonymous", "CORS is enabled before assigning the CDN source");
      source = value; time = 0; video.readyState = 0;
    } },
    currentTime: { get: () => time, set: (value: number) => {
      time = value; video.seeking = true;
      queueMicrotask(() => { video.seeking = false; video.dispatchEvent(new Event("seeked")); });
    } },
  });
  const cache = new MasterplanVideoCache({
    url, bytes: 6, chunkBytes: 2, objectURL: () => "blob:complete",
    storage: async () => ({
      match: async () => cached ? new Response(new Uint8Array(6), { headers: { "content-type": "video/mp4" } }) : undefined,
      put: async () => {}, keys: async () => [], delete: async () => true,
    }),
    fetch: async () => { requests++; await gate; return new Response(new Uint8Array(2), { status: 206, headers: { "content-type": "video/mp4" } }); },
  });
  const stop = bindCachedMasterplanVideo({
    video: video as unknown as HTMLVideoElement, cache, source: url, fps: 30,
    isIdle: () => idle, targetTime: () => target, onReady: () => { ready++; },
  });
  return {
    video, cache, sources, page, requests: () => requests, ready: () => ready,
    freezes: () => freezes, draws: () => draws,
    idle: () => { idle = true; }, target: (value: number) => { target = value; },
    cleanup: () => { stop(); Object.assign(globalThis, saved); },
  };
}

test("first visit plays natively, then changes the same player only at an idle decoded stop", async () => {
  let release!: () => void;
  const gate = new Promise<void>(resolve => { release = resolve; });
  const h = harness({ gate });
  try {
    await until(() => h.ready() === 1);
    assert.equal(h.video.getAttribute("src"), url);
    assert.equal((h.video as unknown as HTMLVideoElement).currentTime, 5.3);
    release();
    await h.cache.warm();
    await tick(280);
    assert.equal(h.video.getAttribute("src"), url, "No source change during scrubbing/settling");
    h.idle();
    await until(() => h.ready() === 2);
    assert.deepEqual(h.sources, [url, "blob:complete"]);
    assert.equal((h.video as unknown as HTMLVideoElement).currentTime, 5.3);
    assert.equal(h.draws(), 1);
    assert.equal(h.freezes(), 0, "Transient camera snapshot is removed after restore");
    assert.equal(h.video.dataset.masterplanSourceRestoring, undefined);
  } finally { release(); h.cleanup(); }
});

test("return visit restores storage directly without native source or video network requests", async () => {
  const h = harness({ cached: true });
  try {
    await until(() => h.ready() === 1);
    assert.deepEqual(h.sources, ["blob:complete"]);
    assert.equal(h.requests(), 0);
    assert.equal(h.video.dataset.cachedBytes, "6");
    assert.equal((h.video as unknown as HTMLVideoElement).currentTime, 5.3);
  } finally { h.cleanup(); }
});

test("failed Blob playback restores the native source and never retries that Blob", async () => {
  const h = harness({ cached: true, blobFails: true });
  try {
    h.idle();
    await until(() => h.ready() === 1);
    await tick(280);
    assert.deepEqual(h.sources, ["blob:complete", url]);
    assert.equal(h.video.dataset.fullVideoCache, "fallback");
    assert.equal((h.video as unknown as HTMLVideoElement).currentTime, 5.3);
  } finally { h.cleanup(); }
});

test("cleanup during storage lookup cannot attach a source or start another download", async () => {
  const h = harness();
  h.cleanup();
  await tick();
  assert.equal(h.sources.length, 0);
  assert.equal(h.requests(), 0);
});

test("a hidden page starts no network work until visible", async () => {
  const page = Object.assign(new EventTarget(), { hidden: true });
  let calls = 0;
  const cache = new MasterplanVideoCache({
    url, bytes: 2, storage: async () => undefined, objectURL: () => "blob:complete",
    fetch: async () => { calls++; return new Response(new Uint8Array(2), { status: 206, headers: { "content-type": "video/mp4" } }); },
  });
  const stop = startMasterplanVideoDownload(cache, page as unknown as Document);
  try {
    await tick();
    assert.equal(calls, 0);
    page.hidden = false;
    page.dispatchEvent(new Event("visibilitychange"));
    await until(() => Boolean(cache.getStatus().objectURL));
    assert.equal(calls, 1);
  } finally { stop(); }
});
