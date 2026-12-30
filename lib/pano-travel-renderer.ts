import type { CustomRenderer } from "@photo-sphere-viewer/core";
import { Vector3, type Mesh, type MeshBasicMaterial, type Object3D, type SphereGeometry, type WebGLRenderer } from "three";

function previewSphere(root: Object3D) {
  let preview: Mesh<SphereGeometry, MeshBasicMaterial> | undefined;
  root.traverseVisible(object => {
    if (preview) return;
    const mesh = object as Mesh<SphereGeometry, MeshBasicMaterial>;
    // One textured preview sphere per panorama. Ignore tile-array shells,
    // navigation arrows, and PSV's untextured sphere used only for raycasting.
    if (mesh.isMesh && mesh.geometry.type === "SphereGeometry" &&
        !Array.isArray(mesh.material) && mesh.material.map?.isTexture &&
        mesh.geometry.parameters.radius > 0) preview = mesh;
  });
  return preview;
}

export function getPanoTravelOffsets(progress: number, radius: number, strength: number) {
  const t = Math.max(0, Math.min(1, progress));
  return { outgoing: -radius * strength * t, incoming: radius * strength * 0.5 * (1 - t) };
}

/**
 * Forward-travel approximation for still panoramas, not depth reconstruction.
 * PSV's incoming opacity supplies the clock: no extra RAF, camera/FOV animation,
 * screenshots or texture copies. Only panorama roots move; UI/arrows stay put.
 * Restore transforms synchronously so tile culling, picking and balcony guards
 * continue to use their exact calibrated coordinates outside this render pass.
 */
export function createPanoTravelRenderer(
  renderer: WebGLRenderer,
  getStrength: () => number,
  base: CustomRenderer = renderer,
): CustomRenderer {
  const direction = new Vector3();
  const origin = new Vector3();
  const oldPosition = new Vector3();
  const newPosition = new Vector3();
  return {
    ...(base.getIntersections ? { getIntersections: base.getIntersections.bind(base) } : {}),
    render(scene, camera) {
      const strength = getStrength();
      if (!(strength > 0)) { base.render(scene, camera); return; }
      const panoramas = scene.children.flatMap(root => {
        const preview = root.visible ? previewSphere(root) : undefined;
        return preview ? [{ root, preview }] : [];
      });
      // PSV appends the incoming panorama after the existing panorama. A single
      // sphere is a normal/initial frame, not a navigation transition.
      if (panoramas.length !== 2) { base.render(scene, camera); return; }
      const [outgoing, incoming] = panoramas;
      const progress = incoming.preview.material.opacity;
      if (!Number.isFinite(progress)) { base.render(scene, camera); return; }
      const offsets = getPanoTravelOffsets(progress, incoming.preview.geometry.parameters.radius, strength);
      camera.getWorldPosition(origin);
      camera.getWorldDirection(direction).add(origin);
      scene.worldToLocal(origin);
      scene.worldToLocal(direction).sub(origin);
      oldPosition.copy(outgoing.root.position);
      newPosition.copy(incoming.root.position);
      try {
        outgoing.root.position.addScaledVector(direction, offsets.outgoing);
        incoming.root.position.addScaledVector(direction, offsets.incoming);
        outgoing.root.updateMatrixWorld(true);
        incoming.root.updateMatrixWorld(true);
        base.render(scene, camera);
      } finally {
        outgoing.root.position.copy(oldPosition);
        incoming.root.position.copy(newPosition);
        outgoing.root.updateMatrixWorld(true);
        incoming.root.updateMatrixWorld(true);
      }
    },
  };
}
