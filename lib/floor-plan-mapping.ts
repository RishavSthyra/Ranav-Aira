import floorPlanMappingJson from "@/data/floor_plan_mapping.json";
import { resolveLatestUnitPlan } from "@/lib/unit-plan-assets";
import type {
  InventoryFacing,
  TowerType,
} from "@/types/inventory";

type MappingAreas = {
  saleable_sft: number;
  carpet_sft: number;
  balcony_sft: number;
};

type MappingRecord = {
  tower: string;
  flat: string;
  floors: string[];
  floor_range: string;
  plan_id: string;
  type: string;
  facing: string;
  areas: MappingAreas;
  room_dimensions: string;
  floorPlanImage: string;
  floorPlanSourcePath: string;
};

type FloorPlanMappingData = {
  floor_plans: Array<{ id: string; source_path: string }>;
  unit_mappings: MappingRecord[];
};

export type MappedApartment = {
  unitKey: string;
  unitLabel: string;
  tower: TowerType;
  towerCode: "A" | "B" | "C" | "D";
  flat: string;
  floor: number;
  floorLabel: string;
  floorRange: string;
  bhk: number;
  bhkLabel: string;
  unitType: string;
  facing: InventoryFacing;
  saleableAreaSqft: number;
  carpetAreaSqft: number;
  balconyAreaSqft: number;
  roomDimensions: string;
  floorPlanId: string;
  floorPlanImage: string;
  floorPlanR2Key: string;
  floorPlanSourcePath: string;
};

const mappingData = floorPlanMappingJson as FloorPlanMappingData;
const TOWER_CODES = ["A", "B", "C", "D"] as const;

export const TOWERS: TowerType[] = [
  "Tower A",
  "Tower B",
  "Tower C",
  "Tower D",
];

export function normalizeTower(value?: string | null): TowerType | null {
  if (!value) return null;

  const normalized = value.trim().toUpperCase().replace(/^TOWER\s*/, "");
  if (!TOWER_CODES.includes(normalized as (typeof TOWER_CODES)[number])) {
    return null;
  }

  return `Tower ${normalized}` as TowerType;
}

export function getTowerCode(tower: TowerType) {
  return tower.slice(-1) as MappedApartment["towerCode"];
}

export function parseFloorValue(value: string | number) {
  const normalizeFloor = (floor: number) => {
    if (!Number.isInteger(floor) || floor < 0 || floor > 14) return null;

    // Floor 13 is retained as a read-time alias for existing inventory rows.
    // The public numbering skips 13 and exposes that physical level as floor 14.
    return floor === 13 ? 14 : floor;
  };

  if (typeof value === "number") return normalizeFloor(value);

  const normalized = value.trim().toUpperCase();
  if (!normalized) return null;
  if (normalized === "G" || normalized === "GROUND") return 0;

  const parsed = Number.parseInt(normalized, 10);
  return normalizeFloor(parsed);
}

export function normalizeFlatNumber(value?: string | null) {
  if (!value) return null;

  const digits = value.match(/\d/g)?.join("") ?? "";
  if (!digits) return null;

  const flat = Number.parseInt(digits.slice(-2), 10);
  return Number.isInteger(flat) && flat > 0
    ? String(flat).padStart(2, "0")
    : null;
}

export function getUnitKey(tower: TowerType, floor: number, flat: string) {
  return `${getTowerCode(tower)}:${floor}:${flat}`;
}

export function getUnitLabel(tower: TowerType, floor: number, flat: string) {
  const floorToken = floor === 0 ? "G" : String(floor);
  return `${getTowerCode(tower)}-${floorToken}${flat}`;
}

function parseBhk(type: string) {
  const parsed = Number.parseFloat(type);
  if (!Number.isFinite(parsed) || parsed <= 0) {
    throw new Error(`Invalid BHK type in floor-plan mapping: ${type}`);
  }
  return parsed;
}

function floorLabelToNumber(label: string) {
  const floor = parseFloorValue(label);
  if (floor === null) {
    throw new Error(`Invalid floor label in floor-plan mapping: ${label}`);
  }
  return floor;
}

function createMappedApartment(
  mapping: MappingRecord,
  floor: number,
): MappedApartment {
  const tower = normalizeTower(mapping.tower);
  const flat = normalizeFlatNumber(mapping.flat);
  const facing = `${mapping.facing.slice(0, 1).toUpperCase()}${mapping.facing
    .slice(1)
    .toLowerCase()}` as InventoryFacing;

  if (!tower || !flat) {
    throw new Error(
      `Invalid tower/flat mapping: ${mapping.tower}/${mapping.flat}`,
    );
  }

  if (!["North", "South", "East", "West"].includes(facing)) {
    throw new Error(`Invalid facing in floor-plan mapping: ${mapping.facing}`);
  }

  const bhk = parseBhk(mapping.type);
  // Resolve by schedule variant, not displayed floor parity: floor 14 is the
  // renamed physical floor 13 and must retain its upper odd-floor plan.
  const latestPlan = resolveLatestUnitPlan(getTowerCode(tower), flat, mapping.floor_range);
  if (!latestPlan) {
    throw new Error(`Missing corrected unit plan: ${getTowerCode(tower)}/${flat}/${mapping.floor_range}`);
  }
  return {
    unitKey: getUnitKey(tower, floor, flat),
    unitLabel: getUnitLabel(tower, floor, flat),
    tower,
    towerCode: getTowerCode(tower),
    flat,
    floor,
    floorLabel: floor === 0 ? "G" : String(floor),
    floorRange: mapping.floor_range,
    bhk,
    bhkLabel: `${bhk} BHK`,
    unitType: mapping.type,
    facing,
    saleableAreaSqft: mapping.areas.saleable_sft,
    carpetAreaSqft: mapping.areas.carpet_sft,
    balconyAreaSqft: mapping.areas.balcony_sft,
    roomDimensions: mapping.room_dimensions,
    floorPlanId: mapping.plan_id,
    floorPlanImage: latestPlan.image,
    floorPlanR2Key: latestPlan.r2Key,
    floorPlanSourcePath: latestPlan.sourcePath,
  };
}

const mappedApartments = mappingData.unit_mappings.flatMap((mapping) =>
  mapping.floors.map((floor) =>
    createMappedApartment(mapping, floorLabelToNumber(floor)),
  ),
);

const mappedApartmentsByKey = new Map<string, MappedApartment>();
for (const apartment of mappedApartments) {
  if (mappedApartmentsByKey.has(apartment.unitKey)) {
    throw new Error(`Duplicate apartment mapping: ${apartment.unitKey}`);
  }
  mappedApartmentsByKey.set(apartment.unitKey, apartment);
}

if (mappedApartmentsByKey.size !== 294) {
  throw new Error(
    `Expected 294 mapped apartments, found ${mappedApartmentsByKey.size}`,
  );
}

export function getMappedApartments() {
  return Array.from(mappedApartmentsByKey.values());
}

export function resolveMappedApartment(options: {
  tower: string;
  floor: string | number;
  flatNumber: string;
}) {
  const tower = normalizeTower(options.tower);
  const floor = parseFloorValue(options.floor);
  const flat = normalizeFlatNumber(options.flatNumber);

  if (!tower || floor === null || !flat) return null;
  return mappedApartmentsByKey.get(getUnitKey(tower, floor, flat)) ?? null;
}

export function getFloorPlanSourcePaths() {
  return mappingData.floor_plans.map((plan) => plan.source_path);
}
