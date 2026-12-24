import type { Viewer } from "@photo-sphere-viewer/core";

type Arrival = { nodeId: string; yaw: number; pitch: number; zoom: number };
type Handoff = { target: string; arrival?: Arrival };
let active: Handoff | null = null;
let exteriorReturn: Arrival | undefined;
let cover: HTMLImageElement | null = null;
let watchdog: ReturnType<typeof setTimeout> | undefined;
const listeners = new Set<() => void>();
export const getWalkthroughHandoff = () => active;
export const getServerWalkthroughHandoff = () => null;
export function subscribeWalkthroughHandoff(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}
function notify() { listeners.forEach(listener => listener()); }

export function clearWalkthroughHandoff() {
  clearTimeout(watchdog);
  cover?.remove(); cover = null;
  active = null;
  notify();
}

/** Capture immediately after drawing so preserveDrawingBuffer can stay disabled. */
export async function beginWalkthroughHandoff(viewer: Viewer, target: string, nodeId: string) {
  if (active) return false;
  if (target === "/clubhouse-walkthrough") {
    exteriorReturn = { nodeId, ...viewer.getPosition(), zoom: viewer.getZoomLevel() };
  }
  active = { target, arrival: target === "/exterior-walkthrough" ? exteriorReturn ?? {
    nodeId: "Exterior_PANO_Spline_F0047", yaw: 153.36 * Math.PI / 180, pitch: -7.2 * Math.PI / 180, zoom: 0,
  } : undefined };
  notify();
  const image = await new Promise<string | null>(resolve => {
    let done = false;
    const finish = (value: string | null) => {
      if (done) return;
      done = true; clearTimeout(timer); viewer.removeEventListener("render", capture); resolve(value);
    };
    const capture = () => {
      try { finish(viewer.container.querySelector("canvas")?.toDataURL("image/jpeg", 0.9) ?? null); }
      catch { finish(null); }
    };
    const timer = setTimeout(() => finish(null), 500);
    viewer.addEventListener("render", capture);
    viewer.needsUpdate();
  });
  if (!active || active.target !== target) return false;
  if (image) {
    cover = document.createElement("img");
    cover.src = image;
    cover.alt = "";
    cover.setAttribute("aria-hidden", "true");
    cover.dataset.walkthroughHandoff = "";
    cover.style.cssText = "position:fixed;inset:0;width:100%;height:100%;object-fit:cover;z-index:10020;pointer-events:none;opacity:1;";
    document.body.appendChild(cover);
  }
  // A missing destination asset must never leave an opaque cover permanently.
  watchdog = setTimeout(clearWalkthroughHandoff, 20000);
  return true;
}

export function completeWalkthroughHandoff(target: string) {
  if (active?.target !== target) return;
  clearTimeout(watchdog);
  if (!cover || window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
    clearWalkthroughHandoff(); return;
  }
  cover.style.transition = "opacity 220ms ease-out";
  cover.style.opacity = "0";
  watchdog = setTimeout(clearWalkthroughHandoff, 240);
}
