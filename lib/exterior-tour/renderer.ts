import type { CustomRenderer } from "@photo-sphere-viewer/core";
import type { BufferGeometry, Material, Mesh, WebGLRenderer } from "three";

type DrawGroup = BufferGeometry["groups"][number];

/** Merge only adjacent ranges using the exact same material (and texture). */
export function batchPanoramaGroups(groups: DrawGroup[], materials: Material[]): DrawGroup[] {
  const batched: DrawGroup[] = [];
  for (const group of groups) {
    const previous = batched[batched.length - 1];
    const material = materials[group.materialIndex ?? 0];
    if (
      previous && material &&
      previous.start + previous.count === group.start &&
      materials[previous.materialIndex ?? 0] === material
    ) {
      previous.count += group.count;
    } else {
      batched.push({ ...group });
    }
  }
  return batched;
}

/**
 * PSV keeps a draw group per sphere face, even when faces share a tile.
 * Batch those draws through its public custom-renderer hook. Restore the
 * original groups synchronously: the tile adapter needs them for UV updates.
 * No textures, UVs, material ordering, or image resolution are changed.
 */
export function createExteriorRenderer(renderer: WebGLRenderer): CustomRenderer {
  const cache = new WeakMap<BufferGeometry, {
    original: DrawGroup[];
    materials: Material[];
    batched: DrawGroup[];
  }>();

  return {
    render(scene, camera) {
      const restore = new Map<BufferGeometry, DrawGroup[]>();
      try {
        scene.traverseVisible((object) => {
          const mesh = object as Mesh;
          if (!mesh.isMesh || !Array.isArray(mesh.material) || mesh.geometry.groups.length < 128) return;
          const geometry = mesh.geometry;
          if (restore.has(geometry)) return;
          const original = geometry.groups;
          let entry = cache.get(geometry);
          if (
            !entry || entry.original !== original ||
            entry.materials.length !== mesh.material.length ||
            mesh.material.some((material, index) => entry!.materials[index] !== material)
          ) {
            entry = {
              original,
              materials: mesh.material.slice(),
              batched: batchPanoramaGroups(original, mesh.material),
            };
            cache.set(geometry, entry);
          }
          restore.set(geometry, original);
          geometry.groups = entry.batched;
        });
        renderer.render(scene, camera);
      } finally {
        for (const [geometry, groups] of restore) geometry.groups = groups;
      }
    },
  };
}
