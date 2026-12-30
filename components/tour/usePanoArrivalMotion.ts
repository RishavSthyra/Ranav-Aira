"use client";

import { useEffect, useState } from "react";
import { createPanoArrivalMotion } from "@/lib/pano-arrival-motion";

export function usePanoArrivalMotion() {
  const [motion] = useState(createPanoArrivalMotion);
  useEffect(() => {
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)");
    const compact = window.matchMedia("(max-width: 767px), (pointer: coarse)");
    const update = () => motion.setPreferences({ reducedMotion: reduced.matches, compact: compact.matches });
    const interrupt = () => motion.cancel();
    const visibility = () => { if (document.hidden) interrupt(); };
    update();
    reduced.addEventListener("change", update);
    compact.addEventListener("change", update);
    window.addEventListener("pointerdown", interrupt, { capture: true, passive: true });
    window.addEventListener("wheel", interrupt, { capture: true, passive: true });
    window.addEventListener("keydown", interrupt, true);
    document.addEventListener("visibilitychange", visibility);
    return () => {
      motion.cancel();
      reduced.removeEventListener("change", update);
      compact.removeEventListener("change", update);
      window.removeEventListener("pointerdown", interrupt, true);
      window.removeEventListener("wheel", interrupt, true);
      window.removeEventListener("keydown", interrupt, true);
      document.removeEventListener("visibilitychange", visibility);
    };
  }, [motion]);
  return motion;
}
