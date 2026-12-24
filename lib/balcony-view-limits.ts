import calibration from "@/data/interior-balcony-units-v1/view-limits.json";

export type BalconyViewLimits = { minYaw: number; maxYaw: number };
type Position = { yaw: number; pitch: number };
const TAU = Math.PI * 2;
const RAD = Math.PI / 180;
const boundaries = calibration.panoramas as Record<string, { left: number; right: number }>;

/** Match the actual media folder, shared by furnished and bare-shell modes. */
export function getBalconyViewLimits(panorama: unknown): BalconyViewLimits | null {
  const url = typeof panorama === "string" ? panorama :
    panorama && typeof panorama === "object" && "baseUrl" in panorama ? panorama.baseUrl : null;
  if (typeof url !== "string") return null;
  let pathname: string;
  try { pathname = decodeURIComponent(new URL(url, "http://local.invalid").pathname); }
  catch { return null; }
  const marker = "/interior-balcony-units-v1/";
  const at = pathname.indexOf(marker);
  if (at < 0) return null;
  const folder = pathname.slice(at + marker.length).replace(/\/(?:preview\.jpg|tiles\/[^/]+)$/, "").replace(/\/$/, "");
  const bounds = boundaries[folder];
  // Fail closed for an uncalibrated balcony, without restricting indoor tours.
  const left = bounds?.left ?? 0.4, right = bounds?.right ?? 0.6;
  // Keep the left stop unchanged; use a smaller right-hand safety inset.
  return { minYaw: (left - 0.5) * TAU + 2 * RAD, maxYaw: (right - 0.5) * TAU - 1 * RAD };
}

export function balconyMaxHorizontalFov(limits: BalconyViewLimits) {
  return Math.min(160, (limits.maxYaw - limits.minYaw) / RAD - 12);
}

/** Furthest horizontal ray of a perspective viewport, including pitched corners. */
export function balconyHalfFootprint(pitch: number, hFov: number, vFov: number) {
  return Math.atan2(Math.tan(hFov * RAD / 2),
    Math.cos(pitch) - Math.tan(vFov * RAD / 2) * Math.abs(Math.sin(pitch)));
}

export function clampBalconyView(position: Position, limits: BalconyViewLimits, hFov: number, vFov: number): Position {
  const centre = (limits.minYaw + limits.maxYaw) / 2;
  const halfSpan = (limits.maxYaw - limits.minYaw) / 2;
  // Prevent looking over a pole to see the glass behind the camera. Normal
  // up/down looking stays free; only pitches that expose the forbidden sector stop.
  const allowedFootprint = Math.min(89 * RAD, halfSpan - RAD);
  const cosArgument = Math.tan(hFov * RAD / 2) / Math.tan(allowedFootprint) * Math.cos(vFov * RAD / 2);
  const maxPitch = Math.max(0, Math.acos(Math.min(1, Math.max(-1, cosArgument))) - vFov * RAD / 2);
  const pitch = Math.max(-maxPitch, Math.min(maxPitch, position.pitch));
  const footprint = balconyHalfFootprint(pitch, hFov, vFov);
  const extent = Math.max(0, halfSpan - footprint);
  const relativeYaw = ((position.yaw - centre + Math.PI) % TAU + TAU) % TAU - Math.PI;
  const yaw = centre + Math.max(-extent, Math.min(extent, relativeYaw));
  return { yaw: (yaw + TAU) % TAU, pitch };
}
