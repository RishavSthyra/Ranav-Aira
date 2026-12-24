import type { InventoryApartment, InventoryFacing, InventoryStatus } from "@/types/inventory";

export type InventoryStatusFilter = "All" | InventoryStatus | "Unconfirmed";

export function getInventoryApiPath(source?: "aira") {
  return source === "aira" ? "/api/aira/inventory" : "/api/inventory";
}

export function getInventoryFilterOptions(apartments: readonly InventoryApartment[]) {
  const bedrooms = [...new Set(apartments.map(unit => unit.bhk))].sort((a, b) => a - b);
  const directions: InventoryFacing[] = ["North", "South", "East", "West"];
  const statuses: InventoryStatus[] = ["Available", "Reserved", "Sold"];
  return {
    bedrooms: ["All", ...bedrooms.map(String)],
    facings: ["All", ...directions.filter(facing => apartments.some(unit => unit.facing === facing))] as Array<"All" | InventoryFacing>,
    // Keep the full lifecycle visible even when a status currently has no flats.
    statuses: ["All", ...statuses,
      ...(apartments.some(unit => unit.status === null) ? ["Unconfirmed"] : [])] as InventoryStatusFilter[],
  };
}

export function matchesInventoryStatus(unit: InventoryApartment, status: InventoryStatusFilter | null) {
  return status === null || status === "All" ||
    (status === "Unconfirmed" ? unit.status === null : unit.status === status);
}
