import { startMasterplanVideoDownload, type MasterplanVideoCache } from "./masterplan-video-cache";

type Options = {
  video: HTMLVideoElement;
  cache: MasterplanVideoCache;
  source: string;
  fps: number;
  isIdle: () => boolean;
  targetTime: () => number;
  onReady: () => void;
};

/** Keep the existing player; adopt the complete Blob only at a decoded idle
 * stop. One transient canvas preserves that camera during the source switch. */
export function bindCachedMasterplanVideo({ video, cache, source, fps, isIdle, targetTime, onReady }: Options) {
  let cancelled = false, rejectedBlob = false, notified = false, restoring = false;
  let freeze: HTMLCanvasElement | undefined;
  let poll: ReturnType<typeof setInterval> | undefined;
  let timeout: ReturnType<typeof setTimeout> | undefined;
  let paint = 0, presentation = 0;
  const tolerance = 0.5 / fps;
  const stopPaint = () => {
    cancelAnimationFrame(paint);
    if (presentation) video.cancelVideoFrameCallback?.(presentation);
    presentation = 0;
  };
  const desiredTime = () => Math.max(0, Math.min(targetTime(), Math.max(0, video.duration - 1 / fps)));
  const finish = () => {
    if (cancelled || video.seeking || video.readyState < 2) return;
    if (restoring && Math.abs(video.currentTime - desiredTime()) > tolerance) {
      video.currentTime = desiredTime();
      return;
    }
    stopPaint();
    clearTimeout(timeout);
    restoring = false;
    delete video.dataset.masterplanSourceRestoring;
    freeze?.remove();
    freeze = undefined;
    if (!notified) { notified = true; onReady(); }
  };
  const check = () => {
    if (cancelled || video.seeking || video.readyState < 2 || notified) return;
    if (restoring && Math.abs(video.currentTime - desiredTime()) > tolerance) {
      video.currentTime = desiredTime();
      return;
    }
    if (!restoring) { finish(); return; }
    stopPaint();
    if (video.requestVideoFrameCallback) presentation = video.requestVideoFrameCallback(finish);
    // Some browsers omit frame callbacks for paused, same-frame seeks.
    paint = requestAnimationFrame(() => { paint = requestAnimationFrame(finish); });
  };
  const restoreTime = () => {
    if (restoring && Number.isFinite(video.duration)) video.currentTime = desiredTime();
  };
  const applySource = (url: string, preserveFrame: boolean) => {
    if (cancelled) return;
    stopPaint();
    notified = false;
    restoring = preserveFrame;
    if (restoring) video.dataset.masterplanSourceRestoring = "true";
    else delete video.dataset.masterplanSourceRestoring;
    video.pause();
    // Keep CDN frames origin-clean for the snapshot used during Blob promotion.
    video.crossOrigin = "anonymous";
    video.src = url;
    video.load();
    clearTimeout(timeout);
    if (url.startsWith("blob:")) timeout = setTimeout(fail, 10_000);
  };
  function fail() {
    if (cancelled || !video.src.startsWith("blob:") || rejectedBlob) return;
    rejectedBlob = true;
    video.dataset.fullVideoCache = "fallback";
    // Retain the captured still until the original URL restores the same view.
    applySource(source, true);
  }
  const promote = () => {
    const status = cache.getStatus();
    if (video.dataset.fullVideoCache !== "fallback") video.dataset.fullVideoCache = status.objectURL ? "ready" : status.error ? "error" : "loading";
    video.dataset.cachedBytes = String(status.bytes);
    if (cancelled || rejectedBlob || !status.objectURL || !video.getAttribute("src") ||
      video.src === status.objectURL || restoring || !isIdle() ||
      !video.paused || video.seeking || video.readyState < 2 ||
      Math.abs(video.currentTime - desiredTime()) > tolerance) return;
    const canvas = video.ownerDocument.createElement("canvas");
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    const context = canvas.getContext("2d");
    if (!context || !canvas.width || !video.parentElement) return;
    try { context.drawImage(video, 0, 0); } catch { return; }
    canvas.className = "pointer-events-none absolute inset-0 h-full w-full";
    canvas.dataset.masterplanCacheFreeze = "";
    freeze?.remove();
    freeze = canvas;
    video.parentElement.insertBefore(canvas, video.nextSibling);
    applySource(status.objectURL, true);
  };
  const events = ["loadeddata", "canplay", "seeked"];
  for (const event of events) video.addEventListener(event, check);
  video.addEventListener("loadedmetadata", restoreTime);
  video.addEventListener("error", fail);
  const unsubscribe = cache.subscribe(promote);
  let stopDownload: (() => void) | undefined;
  // No speculative native src until the dedicated disk cache has been checked.
  void cache.restore().then(() => {
    if (cancelled) return;
    promote();
    applySource(cache.getStatus().objectURL ?? source, true);
    stopDownload = startMasterplanVideoDownload(cache);
    poll = setInterval(promote, 250);
  });
  return () => {
    cancelled = true;
    stopDownload?.();
    unsubscribe();
    clearInterval(poll);
    clearTimeout(timeout);
    stopPaint();
    freeze?.remove();
    for (const event of events) video.removeEventListener(event, check);
    video.removeEventListener("loadedmetadata", restoreTime);
    video.removeEventListener("error", fail);
    delete video.dataset.masterplanSourceRestoring;
    video.pause();
    video.removeAttribute("src");
    video.load();
  };
}
