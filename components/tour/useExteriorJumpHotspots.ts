"use client";

import { useEffect, useRef, type RefObject } from "react";
import type { Viewer } from "@photo-sphere-viewer/core";
import type { ExteriorJumpHotspot } from "@/lib/exterior-tour/jump-hotspots";
import { createExteriorGroundRing } from "@/lib/exterior-tour/ground-ring";
import styles from "./ExteriorJumpHotspots.module.css";

/** Ground meshes plus projected native hit targets; no independent render loop. */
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
      button.dataset.exteriorJumpAnchor = hotspot.anchorId;
      const distance = Math.round(hotspot.distanceMetres);
      button.setAttribute("aria-label", hotspot.ariaLabel ?? `Go to ${hotspot.label}, ${distance} metres along the path`);
      const ring = createExteriorGroundRing(hotspot);
      // PSV can bundle its own Three version. Use its own Vector3 instance for
      // visibility checks, which rely on instanceof rather than structural typing.
      const point = viewer.dataHelper.sphericalCoordsToVector3(hotspot.position);
      point.copy(ring.group.position);
      viewer.renderer.addObject(ring.group);
      const highlight = (active: boolean) => { ring.setHighlighted(active); viewer.needsUpdate(); };
      button.addEventListener("pointerenter", () => highlight(true));
      button.addEventListener("pointerleave", () => highlight(false));
      button.addEventListener("focus", () => highlight(true));
      button.addEventListener("blur", () => highlight(false));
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
          console.warn("Walkthrough destination could not load:", error);
        }).finally(() => {
          busy = false;
          if (!disposed) markers.forEach(marker => { marker.button.disabled = false; });
        });
      });
      layer.appendChild(button);
      return { button, ring, point };
    });
    viewer.container.appendChild(layer);
    const update = () => {
      const active = !disposed && document.visibilityState === "visible" && viewerRef.current === viewer;
      const size = viewer.getSize();
      for (const { button, ring, point } of markers) {
        let visible = active && viewer.dataHelper.isPointVisible(point);
        if (visible) {
          const { x, y } = viewer.dataHelper.vector3ToViewerCoords(ring.group.position);
          visible = Number.isFinite(x) && Number.isFinite(y) && x >= 24 && x <= size.width - 24 && y >= 24 && y <= size.height - 24;
          if (visible) {
            const projected = ring.perimeter.map(point => viewer.dataHelper.vector3ToViewerCoords(point));
            const width = Math.max(48, Math.max(...projected.map(p => p.x)) - Math.min(...projected.map(p => p.x)) + 12);
            const height = Math.max(48, Math.max(...projected.map(p => p.y)) - Math.min(...projected.map(p => p.y)) + 12);
            button.style.transform = `translate3d(${x - width / 2}px, ${y - height / 2}px, 0)`;
            button.style.width = `${width}px`; button.style.height = `${height}px`;
          }
        }
        ring.group.visible = visible;
        button.hidden = !visible;
      }
    };
    viewer.addEventListener("before-render", update);
    document.addEventListener("visibilitychange", update);
    update();
    viewer.needsUpdate();
    return () => {
      disposed = true;
      viewer.removeEventListener("before-render", update);
      document.removeEventListener("visibilitychange", update);
      layer.remove();
      markers.forEach(({ ring }) => { viewer.renderer.removeObject(ring.group); ring.dispose(); });
      viewer.needsUpdate();
    };
  }, [viewerRef, hotspots, enabled]);
}
