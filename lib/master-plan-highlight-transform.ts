import { BufferGeometry, Matrix4, Vector3 } from "three";

const expandedMatrices = new WeakMap<
  BufferGeometry,
  WeakMap<Matrix4, Map<number, Matrix4>>
>();

/** Expand the edge around its own geometry centre, never the scene origin.
 * AIRA vertices carry large baked-in offsets from 3ds Max. Origin-based
 * scaling moves the whole outline away from the unchanged highlight fill.
 */
export function getExpandedMasterPlanHighlightMatrix(
  geometry: BufferGeometry,
  matrix: Matrix4,
  scaleMultiplier: number,
): Matrix4 {
  if (scaleMultiplier === 1) return matrix;

  const geometryMatrices = expandedMatrices.get(geometry) ?? new WeakMap();
  const scaledMatrices = geometryMatrices.get(matrix) ?? new Map<number, Matrix4>();
  const cached = scaledMatrices.get(scaleMultiplier);
  if (cached) return cached;

  if (!geometry.boundingBox) geometry.computeBoundingBox();
  const centre = geometry.boundingBox!.getCenter(new Vector3());
  // T(centre) * S * T(-centre), in the same local space as the source vertices.
  const localExpansion = new Matrix4()
    .makeScale(scaleMultiplier, scaleMultiplier, scaleMultiplier)
    .setPosition(centre.multiplyScalar(1 - scaleMultiplier));
  const expanded = matrix.clone().multiply(localExpansion);

  scaledMatrices.set(scaleMultiplier, expanded);
  geometryMatrices.set(matrix, scaledMatrices);
  expandedMatrices.set(geometry, geometryMatrices);
  return expanded;
}
