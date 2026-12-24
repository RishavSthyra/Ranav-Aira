"use client";

import { useEffect, type RefObject } from "react";
import { useRouter } from "next/navigation";
import type { Viewer } from "@photo-sphere-viewer/core";
import { getWalkthroughDoorway } from "@/lib/exterior-tour/ground-pointer";

export function useExteriorGroundPointer(viewerRef: RefObject<Viewer | null>, nodeId: string,
  enabled: boolean, assetBasePath: string) {
  const router = useRouter();
  useEffect(() => {
    const viewer = viewerRef.current;
    const doorway = getWalkthroughDoorway(nodeId, assetBasePath);
    if (!viewer || !enabled || !doorway) return;
    const { position, href, label } = doorway;
    let cancelled = false;
    let dispose: (() => void) | undefined;
    void (async () => {
      const [{ GLTFLoader }, { Mesh, Texture, Box3, Vector3 }, { createGroundPointer, GROUND_POINTER_MODEL_URL }] = await Promise.all([
        import("three/examples/jsm/loaders/GLTFLoader.js"), import("three"), import("@/lib/exterior-tour/ground-pointer"),
      ]);
      if (cancelled) return;
      const model = await new GLTFLoader().loadAsync(GROUND_POINTER_MODEL_URL);
      const mesh = model.scene.getObjectByProperty("isMesh", true);
      const pointer = !cancelled && mesh instanceof Mesh ? createGroundPointer(mesh.geometry, position) : null;
      model.scene.traverse(object => {
        if (object instanceof Mesh) {
          object.geometry.dispose();
          const materials = Array.isArray(object.material) ? object.material : [object.material];
          materials.forEach(material => {
            Object.values(material).forEach(value => { if (value instanceof Texture) value.dispose(); });
            material.dispose();
          });
        }
      });
      if (!pointer) return;
      viewer.renderer.addObject(pointer.group);
      const link = document.createElement("a");
      link.href = href;
      link.dataset.clubhouseEntrance = nodeId;
      link.setAttribute("aria-label", label);
      link.title = label;
      link.className = "focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-white";
      link.style.cssText = "position:absolute;z-index:5;display:none;cursor:pointer;border-radius:12px;background:transparent;touch-action:manipulation;";
      const stop = (event: Event) => event.stopPropagation();
      ["pointerdown", "pointerup", "mousedown", "mouseup", "dblclick", "touchstart", "touchend"].forEach(name => link.addEventListener(name, stop));
      link.addEventListener("click", event => {
        event.stopPropagation();
        if (event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
        event.preventDefault();
        router.push(href);
      });
      viewer.container.appendChild(link);
      const bounds = new Box3(), corner = new Vector3();
      const media = window.matchMedia("(prefers-reduced-motion: reduce)");
      const start = performance.now();
      let continuous = false;
      const update = () => {
        // Don't keep drawing a 12K pano when the arrow is off-screen or the tab is hidden.
        const visible = document.visibilityState === "visible" && viewer.renderer.isObjectVisible(pointer.group.position);
        const shouldAnimate = visible && !media.matches;
        if (continuous !== shouldAnimate) {
          viewer.needsContinuousUpdate(shouldAnimate);
          continuous = shouldAnimate;
        }
        link.style.display = visible ? "block" : "none";
        if (visible) {
          pointer.update((performance.now() - start) / 1000, media.matches);
          bounds.setFromObject(pointer.group);
          let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
          for (let i = 0; i < 8; i++) {
            corner.set(i & 1 ? bounds.max.x : bounds.min.x, i & 2 ? bounds.max.y : bounds.min.y, i & 4 ? bounds.max.z : bounds.min.z);
            const { x, y } = viewer.dataHelper.vector3ToViewerCoords(corner);
            minX = Math.min(minX, x); maxX = Math.max(maxX, x);
            minY = Math.min(minY, y); maxY = Math.max(maxY, y);
          }
          const width = Math.max(44, maxX - minX + 8), height = Math.max(44, maxY - minY + 8);
          link.style.left = `${(minX + maxX - width) / 2}px`;
          link.style.top = `${(minY + maxY - height) / 2}px`;
          link.style.width = `${width}px`; link.style.height = `${height}px`;
        }
      };
      const sync = () => { update(); viewer.needsUpdate(); };
      viewer.addEventListener("before-render", update);
      media.addEventListener("change", sync);
      document.addEventListener("visibilitychange", sync);
      sync();
      dispose = () => {
        viewer.removeEventListener("before-render", update);
        media.removeEventListener("change", sync);
        document.removeEventListener("visibilitychange", sync);
        if (continuous) viewer.needsContinuousUpdate(false);
        link.remove();
        viewer.renderer.removeObject(pointer.group);
        pointer.dispose();
        viewer.needsUpdate();
      };
    })().catch(error => { if (!cancelled) console.warn("Clubhouse entrance marker could not load:", error); });
    return () => { cancelled = true; dispose?.(); };
  }, [viewerRef, nodeId, enabled, assetBasePath, router]);
}
