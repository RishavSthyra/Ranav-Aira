import type { CustomRenderer } from "@photo-sphere-viewer/core";
import type { WebGLRenderer } from "three";
import { createPanoTravelRenderer } from "./pano-travel-renderer";

export type PanoArrivalPosition = { yaw: number; pitch: number };
export type PanoArrivalPlan = {
  generation: number;
  start: PanoArrivalPosition;
  target: PanoArrivalPosition;
  fadeMs: number;
  travelStrength: number;
};

export function getPanoArrivalPlan(
  target: PanoArrivalPosition,
  { reducedMotion = false, compact = false, allowTravel = true } = {},
): Omit<PanoArrivalPlan, "generation"> {
  if (![target.yaw, target.pitch].every(Number.isFinite)) throw new Error("Pano arrival requires a finite view.");
  return {
    // No angular offset, arrival turn, or lasting zoom change. The calibrated
    // destination view is used from the first frame of the crossfade.
    start: { ...target },
    target: { ...target },
    fadeMs: reducedMotion ? 120 : compact ? 420 : 560,
    travelStrength: reducedMotion || !allowTravel ? 0 : compact ? 0.10 : 0.16,
  };
}

/** Reuse PSV's crossfade clock for travel; never animate the user's camera. */
export function createPanoArrivalMotion() {
  let generation = 0;
  let preferences = { reducedMotion: false, compact: false };
  let pending: PanoArrivalPlan | undefined;
  let reveal: Animation | undefined;
  const cancel = () => {
    generation++;
    pending = undefined;
    reveal?.cancel();
    reveal = undefined;
  };
  return {
    cancel,
    setPreferences(next: typeof preferences) {
      if (next.reducedMotion !== preferences.reducedMotion || next.compact !== preferences.compact) cancel();
      preferences = { ...next };
    },
    prepare(target: PanoArrivalPosition, { allowTravel = true } = {}): PanoArrivalPlan {
      cancel();
      pending = { ...getPanoArrivalPlan(target, { ...preferences, allowTravel }), generation };
      return pending;
    },
    createRenderer(renderer: WebGLRenderer, baseFactory?: (renderer: WebGLRenderer) => CustomRenderer) {
      return createPanoTravelRenderer(renderer, () => pending?.travelStrength ?? 0, baseFactory?.(renderer));
    },
    play(_viewer: unknown, plan: PanoArrivalPlan, revealHost?: HTMLElement) {
      // A gesture, newer request, reduced-motion change or unmount invalidates
      // an old asynchronous completion before it can clear newer travel.
      if (plan.generation !== generation) return false;
      pending = undefined;
      if (revealHost?.animate) {
        try {
          reveal = revealHost.animate([{ opacity: 0 }, { opacity: 1 }], {
            duration: plan.fadeMs, easing: "ease-out",
          });
        } catch { /* Opacity stays visible when Web Animations is unavailable. */ }
      }
      return true;
    },
  };
}
