import { Box3, Mesh, Vector3, type Intersection, type Object3D } from "three";
import { getAiraMasterPlanMeshIdentity } from "./master-plan-mesh-identity";

export type MasterPlanPickingMode = "hotspot-allowlist" | "frontmost";

/** AIRA copies many window instances with their original L01 names. Resolve
 * their actual level against the export's labelled stack-01 wall bands.
 * Unit/stack labels are preserved; no new geometry or sales data is invented. */
export function resolveAiraModelApartmentIds(scene: Object3D): Map<string, string> {
  const meshes: Mesh[] = [];
  const floorBases = new Map<number, number[]>();
  scene.updateWorldMatrix(true, true);
  scene.traverse(object => {
    if (!(object instanceof Mesh) || !getAiraMasterPlanMeshIdentity(object.name)) return;
    // Explicit floor/unit names in the corrected export are authoritative.
    // Never feed them into the older component-name/floor-height workaround.
    meshes.push(object);
    // Stack 01 has a labelled wall band on all twelve levels. Other stacks
    // include reused/multi-level wall labels, so they are not floor anchors.
    if (!/^L\d{2}[ _]+U01[ _]/i.test(object.name) || !/[ _]Walls\d*/i.test(object.name)) return;
    const floor = Number(/^L(\d+)/i.exec(object.name)![1]);
    if (!object.geometry.boundingBox) object.geometry.computeBoundingBox();
    const bounds = object.geometry.boundingBox!.clone().applyMatrix4(object.matrixWorld);
    const candidates = floorBases.get(floor) ?? [];
    candidates.push(bounds.min.y);
    floorBases.set(floor, candidates);
  });
  // A few labelled wall objects span the entire elevation. Use the median of
  // each level's structural bases, so those outliers cannot redefine a floor.
  const levels = [...floorBases].map(([floor, bases]) => {
    bases.sort((a, b) => a - b);
    const middle = Math.floor(bases.length / 2);
    const median = bases.length % 2 ? bases[middle] : (bases[middle - 1] + bases[middle]) / 2;
    return [floor, median] as const;
  }).sort((a, b) => a[0] - b[0]);
  const completeLevels = levels.length === 12 && levels.every(([floor, base], index) =>
    floor === index + 1 && Number.isFinite(base) && (index === 0 || base > levels[index - 1][1]));
  const ids = new Map<string, string>();
  const center = new Vector3();
  for (const mesh of meshes) {
    let id = getAiraMasterPlanMeshIdentity(mesh.name)!;
    if (completeLevels && !/^Floor_/i.test(mesh.name.trim())) {
      if (!mesh.geometry.boundingBox) mesh.geometry.computeBoundingBox();
      const bounds = new Box3().copy(mesh.geometry.boundingBox!).applyMatrix4(mesh.matrixWorld);
      bounds.getCenter(center);
      const index = levels.findLastIndex(([, base]) => center.y >= base);
      // Only assign single-level components. Keep an explicit source identity
      // for any unusual multi-level geometry rather than guessing a split.
      if (index >= 0) {
        const [floor, base] = levels[index];
        const height = index + 1 < levels.length ? levels[index + 1][1] - base : base - levels[index - 1][1];
        if (bounds.max.y - bounds.min.y <= height * 1.1) {
          const unit = Number(/^L\d+[ _]+U(\d+)/i.exec(mesh.name)![1]);
          id = `Tower_A_${String(floor).padStart(2, "0")}_${floor * 100 + unit}`;
        }
      }
    }
    ids.set(mesh.uuid, id);
  }
  return ids;
}

/** Ray hits are distance-sorted. AIRA must not skip a nearer surface to find
 * a legacy-allowed flat behind it. Unlabelled/common surfaces occlude too. */
export function pickMasterPlanApartment(
  hits: Intersection[], direction: Vector3,
  mode: MasterPlanPickingMode = "hotspot-allowlist",
  isAllowed?: (apartmentId: string) => boolean,
): string | null {
  if (mode === "frontmost") {
    const id = hits[0]?.object.userData.apartmentId;
    return typeof id === "string" && (!isAllowed || isAllowed(id)) ? id : null;
  }
  const normal = new Vector3();
  const front = hits.find(hit => {
    if (typeof hit.object.userData.apartmentId !== "string") return false;
    return !hit.face || normal.copy(hit.face.normal).transformDirection(hit.object.matrixWorld).dot(direction) <= -0.02;
  });
  const id = (front ?? hits.find(hit => typeof hit.object.userData.apartmentId === "string"))?.object.userData.apartmentId ?? null;
  return id && (!isAllowed || isAllowed(id)) ? id : null;
}
