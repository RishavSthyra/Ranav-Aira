export type HomeVideoLoadStatus = "loading" | "ready" | "unavailable";
export const HOME_VIDEO_PRELOAD_WAIT_MS = 3_150;

/** The still is mandatory; only the optional video-buffer wait is bounded. */
export function canRevealHomeHero(previewReady: boolean, videoStatus: HomeVideoLoadStatus, waitExpired: boolean) {
  return previewReady && (videoStatus !== "loading" || waitExpired);
}

/** Prefer a two-second contiguous playback buffer, or the complete short clip. */
export function hasHomeVideoBuffer(video: Pick<HTMLVideoElement, "readyState" | "duration" | "currentTime" | "buffered">) {
  if (video.readyState < 2 || !Number.isFinite(video.duration) || video.duration <= 0) return false;
  const target = Math.min(2, Math.max(0, video.duration - video.currentTime));
  for (let index = 0; index < video.buffered.length; index++) {
    if (video.buffered.start(index) <= video.currentTime + .05 &&
      video.buffered.end(index) - video.currentTime >= target - .05) return true;
  }
  return false;
}
