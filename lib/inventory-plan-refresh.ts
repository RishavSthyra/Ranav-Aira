import type { InventoryApartment } from "@/types/inventory";
import { resolveMappedApartment } from "@/lib/floor-plan-mapping";

// Cached inventory can outlive an asset-manifest revision across deployments.
// Reapply the canonical schedule and image metadata outside that cache; keep
// status and areas intact. Never trust a stale floor-range/parity classification.
export function refreshInventoryPlanAssets(apartments: InventoryApartment[]) {
  return apartments.map((apartment) => {
    // AIRA's own adapter resolves its supplied plans. Never attach TULA art.
    if (apartment.projectId === "aira") return apartment;
    const tower = apartment.tower.replace(/^Tower\s+/i, "").trim().toUpperCase();
    const flat = apartment.flatNumber.replace(/\D/g, "").slice(-2).padStart(2, "0");
    const mapped = resolveMappedApartment({ tower, flatNumber: flat, floor: apartment.floor });
    if (!mapped) throw new Error(`Missing corrected unit mapping: ${tower}/${apartment.floor}/${flat}`);
    if (
      apartment.floorRange === mapped.floorRange &&
      apartment.floorPlanImage === mapped.floorPlanImage &&
      apartment.floorPlanR2Key === mapped.floorPlanR2Key &&
      apartment.floorPlanSourcePath === mapped.floorPlanSourcePath
    ) return apartment;
    return { ...apartment, floorRange: mapped.floorRange, floorPlanImage: mapped.floorPlanImage,
      floorPlanR2Key: mapped.floorPlanR2Key, floorPlanSourcePath: mapped.floorPlanSourcePath };
  });
}

export function getApartmentSignature(apartments: InventoryApartment[]) {
  // Include plan URLs, source keys and dimensions, not just the unchanged plan
  // ID: otherwise image-only updates never reach an already-open detail card.
  return JSON.stringify(apartments);
}
