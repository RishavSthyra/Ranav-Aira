import { CircleGeometry, DoubleSide, Group, Mesh, MeshBasicMaterial, RingGeometry, Vector3 } from "three";
import type { ExteriorJumpHotspot } from "./jump-hotspots";

export const EXTERIOR_GROUND_RING_RADIUS = 0.55;
const SURFACE_CLEARANCE_METRES = 0.008;

/** A horizontal footprint in panorama space, not a camera-facing CSS badge.
 * Nothing bobs, billboards, or moves vertically as the viewer looks around.
 */
export function createExteriorGroundRing(hotspot: ExteriorJumpHotspot) {
  const group = new Group();
  group.name = `exterior-ground-ring:${hotspot.targetId}`;
  group.position.set(hotspot.groundPosition.x, hotspot.groundPosition.y + SURFACE_CLEARANCE_METRES, hotspot.groundPosition.z);
  group.renderOrder = 20;
  const material = (color: string, opacity: number) => new MeshBasicMaterial({
    color, opacity, transparent: true, depthTest: false, depthWrite: false, side: DoubleSide,
  });
  const fillMaterial = material("#ffffff", 0.16);
  const rimMaterial = material("#ffffff", 0.88);
  const radius = hotspot.radiusMetres ?? EXTERIOR_GROUND_RING_RADIUS;
  const halo = new Mesh(new RingGeometry(radius * 0.891, radius * 1.055, 96), material("#28352e", 0.18));
  const fill = new Mesh(new CircleGeometry(radius * 0.927, 96), fillMaterial);
  const rim = new Mesh(new RingGeometry(radius * 0.918, radius, 96), rimMaterial);
  for (const [index, mesh] of [halo, fill, rim].entries()) {
    mesh.rotation.x = -Math.PI / 2;
    mesh.renderOrder = 20 + index;
    mesh.raycast = () => {}; // The native, keyboard-accessible button handles input.
    group.add(mesh);
  }
  const perimeter = Array.from({ length: 16 }, (_, i) => {
    const angle = i * Math.PI / 8;
    return new Vector3(group.position.x + Math.cos(angle) * radius,
      group.position.y, group.position.z + Math.sin(angle) * radius);
  });
  return { group, perimeter,
    setHighlighted(active: boolean) { fillMaterial.opacity = active ? 0.30 : 0.16; rimMaterial.opacity = active ? 1 : 0.88; },
    dispose() {
      for (const mesh of [halo, fill, rim]) { mesh.geometry.dispose(); mesh.material.dispose(); }
    },
  };
}
