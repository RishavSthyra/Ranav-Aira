import { startMasterplanVideoDownload, type MasterplanVideoCache } from "./masterplan-video-cache";

type Connection = { saveData?: boolean; effectiveType?: string; downlink?: number };
type Page = Pick<Document, "hidden" | "addEventListener" | "removeEventListener">;

export function shouldWarmMasterplan(connection?: Connection) {
  return !connection?.saveData &&
    !["slow-2g", "2g", "3g"].includes(connection?.effectiveType ?? "") &&
    !(typeof connection?.downlink === "number" && connection.downlink < 2);
}

function scheduleBrowserIdle(callback: () => void) {
  let idle: number | undefined;
  const timer = window.setTimeout(() => {
    if ("requestIdleCallback" in window) idle = window.requestIdleCallback(callback, { timeout: 2_000 });
    else callback();
  }, 1_000);
  return () => {
    window.clearTimeout(timer);
    if (idle !== undefined) window.cancelIdleCallback(idle);
  };
}

/** Speculation starts only AFTER the hero is ready. Encoded bytes share the
 * real player's cache; no hidden video, extra decoder, or readiness gate.
 * Stop at a chunk boundary on route exit, and resume immediately on entry.
 */
export function scheduleMasterplanWarmup(cache: MasterplanVideoCache, options: {
  connection?: Connection;
  page?: Page;
  scheduleIdle?: (callback: () => void) => () => void;
} = {}) {
  if (!shouldWarmMasterplan(options.connection)) return () => {};
  let cancelled = false;
  let stopDownload: (() => void) | undefined;
  const cancelIdle = (options.scheduleIdle ?? scheduleBrowserIdle)(() => {
    if (!cancelled && shouldWarmMasterplan(options.connection)) {
      stopDownload = startMasterplanVideoDownload(cache, options.page ?? document);
    }
  });
  return () => {
    cancelled = true;
    cancelIdle();
    stopDownload?.();
  };
}
