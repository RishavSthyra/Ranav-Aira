import source from "@/data/aira-unit-inventory.json";
import availability from "@/data/aira-unit-availability.json";
import { getAiraFloorPlan } from "@/lib/aira-floor-plans";
import { getAiraRoomDimensions } from "@/lib/aira-room-dimensions";
import type { InventoryApartment, InventoryFacing, InventoryStatus } from "@/types/inventory";

function readConfirmedStatus(value: string): InventoryStatus {
  if (value === "Available" || value === "Reserved" || value === "Sold") return value;
  throw new Error(`Invalid confirmed AIRA availability: ${value}`);
}
const confirmedStatus = readConfirmedStatus(availability.status);
const confirmedUnits = new Set(availability.unitNumbers);

/** Client workbook records, not the unrelated live TULA inventory. No estimates,
 * availability defaults, inferred room counts or legacy plan-image assignments.
 * Supplied AIRA PNGs and audited CAD room dimensions are mapped separately
 * to the existing layout variants; original workbook evidence stays intact.
 * Availability is a separate, explicit user confirmation for these 60 units. */
export function getAiraInventoryApartments(): InventoryApartment[] {
  return source.units.map((unit) => ({
    projectId: "aira",
    id: `aira-${unit.unitNumber}`,
    unitKey: `AIRA:${unit.unitNumber}`,
    title: unit.unitNumber,
    flatNumber: unit.unitNumber,
    // Internal model namespace only: Floor_* meshes resolve to Tower_A_* IDs.
    // The workbook does not name a tower and the UI must not advertise one.
    tower: "Tower A",
    bhk: unit.bhk,
    unitType: unit.marketingTag.replaceAll("_", " "),
    priceLakhs: unit.priceInr === null ? null : unit.priceInr / 100000,
    areaSqft: unit.saleableAreaSqft,
    carpetAreaSqft: unit.carpetAreaSqft,
    balconyAreaSqft: unit.balconyAreaSqft,
    floor: unit.floor,
    floorLabel: String(unit.floor),
    floorRange: unit.floor === 1 ? "First" : "Typical",
    facing: unit.facing as InventoryFacing,
    status: confirmedUnits.has(unit.unitNumber) ? confirmedStatus : unit.availability,
    bathrooms: unit.toilets,
    parkingSpaces: unit.parkingSpaces,
    plinthAreaSqft: unit.plinthAreaSqft,
    specificationGroup: unit.planVariantId,
    roomDimensions: unit.roomDimensions ?? getAiraRoomDimensions(unit.planVariantId),
    floorPlanId: getAiraFloorPlan(unit.planVariantId)?.id ?? "",
    floorPlanImage: getAiraFloorPlan(unit.planVariantId)?.image ?? "",
    floorPlanPreviewImage: getAiraFloorPlan(unit.planVariantId)?.previewImage ?? "",
    floorPlanR2Key: "",
    floorPlanSourcePath: getAiraFloorPlan(unit.planVariantId)?.sourcePath ?? "",
  }));
}
