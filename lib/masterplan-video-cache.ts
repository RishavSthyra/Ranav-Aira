import { AIRA_MASTERPLAN_VIDEO_BYTES, AIRA_MASTERPLAN_VIDEO_PATH } from "./aira-masterplan-media";

export const MASTERPLAN_VIDEO_CACHE = "aira-masterplan-video-v1";
export const MASTERPLAN_CHUNK_BYTES = 4 * 1024 * 1024;
type CacheStore = Pick<Cache, "match" | "put" | "keys" | "delete">;
type Options = {
  url: string;
  bytes: number;
  fetch: typeof fetch;
  storage: () => Promise<CacheStore | undefined>;
  objectURL: (blob: Blob) => string;
  chunkBytes?: number;
};
export type VideoCacheStatus = {
  bytes: number;
  total: number;
  objectURL?: string;
  source?: "storage" | "network";
  error?: string;
};

/** Complete encoded MP4 cache, including all keyframes. Never a decoded frame
 * bank, second video decoder or service worker. Only complete files persist. */
export class MasterplanVideoCache {
  private chunks: Blob[] = [];
  private pending?: Promise<void>;
  private restoring?: Promise<void>;
  private store?: CacheStore;
  private etag?: string;
  private listeners = new Set<() => void>();
  private status: VideoCacheStatus;

  constructor(private options: Options) {
    this.status = { bytes: 0, total: options.bytes };
  }
  getStatus = () => this.status;
  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => { this.listeners.delete(listener); };
  };
  private update(value: Partial<VideoCacheStatus>) {
    this.status = { ...this.status, ...value };
    for (const listener of this.listeners) listener();
  }
  /** Disk lookup is separate from download, so a remount never waits for an
   * in-flight full download before it can fall back to native MP4 playback. */
  restore() {
    return this.restoring ??= this.readStorage();
  }
  private async readStorage() {
    try {
      this.store = await this.options.storage();
      const response = await this.store?.match(this.options.url);
      if (!response) return;
      if (response.status === 200 && response.headers.get("content-type")?.includes("video/mp4")) {
        const blob = await response.blob();
        if (blob.size === this.options.bytes) {
          this.update({ bytes: blob.size, objectURL: this.options.objectURL(blob), source: "storage" });
          return;
        }
      }
      await this.store?.delete(this.options.url);
    } catch { /* Private mode, corrupt storage or quota: native/memory fallback. */ }
  }
  warm(allowed: () => boolean = () => true) {
    if (this.status.objectURL) return Promise.resolve();
    if (this.pending) return this.pending;
    this.pending = this.download(allowed).catch(error => {
      this.update({ error: error instanceof Error ? error.message : "Video cache unavailable" });
    }).finally(() => { this.pending = undefined; });
    return this.pending;
  }
  private async download(allowed: () => boolean) {
    await this.restore();
    if (this.status.objectURL) return;
    const { url, bytes } = this.options;
    this.update({ error: undefined });
    while (this.status.bytes < bytes && allowed()) {
      const start = this.status.bytes;
      const end = Math.min(bytes - 1, start + (this.options.chunkBytes ?? MASTERPLAN_CHUNK_BYTES) - 1);
      const response = await this.options.fetch(url, {
        headers: { Range: `bytes=${start}-${end}` }, credentials: "omit",
        priority: "low", signal: AbortSignal.timeout(90_000),
      });
      if (![200, 206].includes(response.status) || !response.headers.get("content-type")?.includes("video/mp4")) {
        throw new Error("Invalid masterplan video response");
      }
      const etag = response.headers.get("etag");
      if (this.etag && etag && etag !== this.etag) {
        this.chunks = [];
        this.etag = undefined;
        this.update({ bytes: 0 });
        throw new Error("Masterplan changed during download; restarting on retry");
      }
      this.etag = etag ?? this.etag;
      // Same-origin responses expose Content-Range; also tolerate CDNs that
      // omit this header from CORS, as Laurels does, while checking byte sizes.
      const range = response.headers.get("content-range");
      if (response.status === 206 && range && range !== `bytes ${start}-${end}/${bytes}`) {
        throw new Error("Unexpected masterplan video range");
      }
      const blob = await response.blob();
      if (response.status === 200 && start === 0 && blob.size === bytes) {
        this.chunks = [blob];
        this.update({ bytes });
      } else {
        if (response.status !== 206 || blob.size !== end - start + 1) throw new Error("Incomplete masterplan video range");
        this.chunks.push(blob);
        this.update({ bytes: end + 1 });
      }
    }
    if (this.status.bytes !== bytes) return;
    const blob = new Blob(this.chunks, { type: "video/mp4" });
    this.chunks = [];
    this.update({ objectURL: this.options.objectURL(blob), source: "network" });
    if (this.store) {
      try {
        await this.store.put(url, new Response(blob, { headers: { "Content-Type": "video/mp4", "Content-Length": String(bytes) } }));
        // This dedicated cache contains only masterplan revisions.
        for (const key of await this.store.keys()) if (key.url !== url) await this.store.delete(key);
      } catch { /* Full memory Blob still works if disk storage is denied/full. */ }
    }
  }
}

let cache: MasterplanVideoCache | undefined;
export function getAiraMasterplanVideoCache(path: string) {
  if (typeof window === "undefined") return undefined;
  const url = new URL(AIRA_MASTERPLAN_VIDEO_PATH, window.location.href).href;
  if (new URL(path, window.location.href).href !== url) return undefined;
  return cache ??= new MasterplanVideoCache({
    url, bytes: AIRA_MASTERPLAN_VIDEO_BYTES, fetch: window.fetch.bind(window),
    storage: async () => "caches" in window ? window.caches.open(MASTERPLAN_VIDEO_CACHE) : undefined,
    objectURL: blob => URL.createObjectURL(blob),
  });
}

/** Explicit masterplan entry downloads even with Save-Data enabled, but pauses
 * at chunk boundaries in hidden tabs. Remounts share already completed chunks. */
export function startMasterplanVideoDownload(cache: MasterplanVideoCache, page: Pick<Document, "hidden" | "addEventListener" | "removeEventListener"> = document) {
  let cancelled = false, running = false, failures = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const allowed = () => !cancelled && !page.hidden;
  const run = async () => {
    if (running || !allowed()) return;
    clearTimeout(timer);
    running = true;
    await cache.warm(allowed);
    running = false;
    if (cancelled || cache.getStatus().objectURL) return;
    if (cache.getStatus().error) failures++;
    // A speculative home download may be in flight when the real player mounts.
    // Its cancellation can stop that shared promise at the next chunk boundary;
    // continue immediately, not after the five-second NETWORK-error retry delay.
    if (allowed() && !cache.getStatus().error) { void run(); return; }
    if (allowed() && failures < 3) timer = setTimeout(() => { void run(); }, 5_000);
  };
  const resume = () => { if (allowed()) { failures = 0; void run(); } };
  page.addEventListener("visibilitychange", resume);
  void run();
  return () => {
    cancelled = true;
    clearTimeout(timer);
    page.removeEventListener("visibilitychange", resume);
  };
}
