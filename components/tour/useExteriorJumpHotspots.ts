"use client";

import { useEffect, useRef, type RefObject } from "react";
import type { Viewer } from "@photo-sphere-viewer/core";
import type { ExteriorJumpHotspot } from "@/lib/exterior-tour/jump-hotspots";
import styles from "./ExteriorJumpHotspots.module.css";

/** Project a couple of native buttons with the camera, without React updates or a render loop. */
export function useExteriorJumpHotspots(
  viewerRef: RefObject<Viewer | null>,
  hotspots: readonly ExteriorJumpHotspot[],
  enabled: boolean,
  onJump: (hotspot: ExteriorJumpHotspot) => Promise<boolean>,
) {
  const onJumpRef = useRef(onJump);
  useEffect(() => { onJumpRef.current = onJump; }, [onJump]);

  useEffect(() => {
    const viewer = viewerRef.current;
    if (!viewer || !enabled || hotspots.length === 0) return;
    let disposed = false;
    let busy = false;
    const layer = document.createElement("div");
    layer.className = styles.layer;
    layer.dataset.exteriorJumpHotspots = "true";
    const stop = (event: Event) => event.stopPropagation();
    const markers = hotspots.map(hotspot => {
      const button = document.createElement("button");
      button.type = "button";
      button.className = styles.hotspot;
      button.hidden = true;
      button.dataset.exteriorJumpTarget = hotspot.targetId;
      button.dataset.exteriorJumpSource = hotspot.sourceId;
      button.dataset.exteriorJumpSteps = String(hotspot.steps);
      const distance = Math.round(hotspot.distanceMetres);
      button.setAttribute("aria-label", `Go to ${hotspot.label}, ${distance} metres along the path`);
      const beacon = document.createElement("span");
      beacon.className = styles.beacon;
      beacon.setAttribute("aria-hidden", "true");
      button.appendChild(beacon);
      let press: { x: number; y: number } | undefined;
      let dragged = false;
      // Do not let a hotspot tap become a panorama double-tap or drag-to-walk.
      for (const name of ["pointerdown", "pointerup", "pointermove", "pointercancel", "mousedown", "mouseup", "dblclick", "touchstart", "touchend"]) {
        button.addEventListener(name, stop);
      }
      button.addEventListener("pointerdown", event => {
        press = { x: event.clientX, y: event.clientY };
        dragged = false;
      });
      button.addEventListener("pointermove", event => {
        if (press && Math.hypot(event.clientX - press.x, event.clientY - press.y) > 10) dragged = true;
      });
      button.addEventListener("pointercancel", () => { dragged = true; press = undefined; });
      button.addEventListener("click", event => {
        event.stopPropagation();
        if (disposed || busy || (event.detail > 0 && dragged)) return;
        busy = true;
        markers.forEach(marker => { marker.button.disabled = true; });
        void onJumpRef.current(hotspot).catch(error => {
          console.warn("Exterior path shortcut could not load:", error);
        }).finally(() => {
          busy = false;
          if (!disposed) markers.forEach(marker => { marker.button.disabled = false; });
        });
      });
      layer.appendChild(button);
      return { button, point: viewer.dataHelper.sphericalCoordsToVector3(hotspot.position) };
    });
    viewer.container.appendChild(layer);
    const update = () => {
      const active = !disposed && document.visibilityState === "visible" && viewerRef.current === viewer;
      const size = viewer.getSize();
      for (const { button, point } of markers) {
        let visible = active && viewer.dataHelper.isPointVisible(point);
        if (visible) {
          const { x, y } = viewer.dataHelper.vector3ToViewerCoords(point);
          visible = Number.isFinite(x) && Number.isFinite(y) && x >= 28 && x <= size.width - 28 && y >= 28 && y <= size.height - 28;
          if (visible) button.style.transform = `translate3d(${x - 28}px, ${y - 28}px, 0)`;
        }
        button.hidden = !visible;
      }
    };
    viewer.addEventListener("before-render", update);
    document.addEventListener("visibilitychange", update);
    update();
    return () => {
      disposed = true;
      viewer.removeEventListener("before-render", update);
      document.removeEventListener("visibilitychange", update);
      layer.remove();
    };
  }, [viewerRef, hotspots, enabled]);
}
