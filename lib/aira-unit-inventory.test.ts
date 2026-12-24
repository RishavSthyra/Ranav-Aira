import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import source from "../data/aira-unit-inventory.json";
import availability from "../data/aira-unit-availability.json";
import calibration from "../data/aira-masterplan-calibration.json";
import { GET } from "../app/api/aira/inventory/route";
import { getAiraInventoryApartments } from "./aira-unit-inventory";
import { getAiraFloorPlan } from "./aira-floor-plans";
import { getAiraRoomDimensions } from "./aira-room-dimensions";
import { getInventoryApiPath, getInventoryFilterOptions, matchesInventoryStatus } from "./inventory-filter-options";
import { refreshInventoryPlanAssets } from "./inventory-plan-refresh";
import { AIRA_MASTER_PLAN_HOTSPOT_ALLOWLIST, isApartmentIdAllowedAtHotspot, isInventoryApartmentAllowedAtHotspot, MASTER_PLAN_HOTSPOT_KEYS } from "./master-plan-hotspots";
import { getAiraMasterPlanMeshIdentity } from "./master-plan-mesh-identity";

const apartments = getAiraInventoryApartments();

test("AIRA adapter imports every individually listed workbook unit with exact client values", () => {
  assert.equal(apartments.length, 60);
  assert.equal(new Set(apartments.map(unit => unit.id)).size, 60);
  apartments.forEach((unit, index) => {
    const original = source.units[index];
    assert.equal(unit.projectId, "aira");
    assert.equal(unit.id, `aira-${original.unitNumber}`);
    assert.equal(unit.title, original.unitNumber);
    assert.equal(unit.flatNumber, original.unitNumber);
    assert.equal(unit.bhk, original.bhk);
    assert.equal(unit.floor, original.floor);
    assert.equal(unit.facing, original.facing);
    assert.equal(unit.areaSqft, original.saleableAreaSqft);
    assert.equal(unit.carpetAreaSqft, original.carpetAreaSqft);
    assert.equal(unit.balconyAreaSqft, original.balconyAreaSqft);
    assert.equal(unit.plinthAreaSqft, original.plinthAreaSqft);
    assert.equal(unit.parkingSpaces, original.parkingSpaces);
    assert.equal(unit.bathrooms, original.toilets);
    assert.equal(unit.unitType, original.marketingTag.replaceAll("_", " "));
  });
  for (let floor = 1; floor <= 12; floor++) {
    assert.equal(apartments.filter(unit => unit.floor === floor).length, 5);
  }
  const min = Math.min(...apartments.map(unit => unit.areaSqft));
  const max = Math.max(...apartments.map(unit => unit.areaSqft));
  assert.equal(min, Math.min(...source.units.map(unit => unit.saleableAreaSqft)));
  assert.equal(max, Math.max(...source.units.map(unit => unit.saleableAreaSqft)));
});

test("AIRA filters use source-backed bedrooms and facings with all standard availability choices", () => {
  assert.deepEqual(getInventoryFilterOptions(apartments), {
    bedrooms: ["All", "3"], facings: ["All", "North", "East", "West"], statuses: ["All", "Available", "Reserved", "Sold"],
  });
  assert.deepEqual([...new Set(apartments.map(unit => unit.floor))], Array.from({ length: 12 }, (_, i) => i + 1));
  assert.equal(apartments.filter(unit => unit.facing === "North").length, 12);
  assert.equal(apartments.filter(unit => unit.facing === "East").length, 24);
  assert.equal(apartments.filter(unit => unit.facing === "West").length, 24);
  for (const unit of apartments) {
    assert(matchesInventoryStatus(unit, null));
    assert(matchesInventoryStatus(unit, "All"));
    assert(matchesInventoryStatus(unit, "Available"));
    for (const status of ["Unconfirmed", "Reserved", "Sold"] as const) assert(!matchesInventoryStatus(unit, status));
  }
  assert.deepEqual(getInventoryFilterOptions([{ ...apartments[0], status: "Reserved" }]).statuses, ["All", "Available", "Reserved", "Sold"]);
  assert.deepEqual(getInventoryFilterOptions([{ ...apartments[0], status: null }]).statuses, ["All", "Available", "Reserved", "Sold", "Unconfirmed"]);
  assert.deepEqual(getInventoryFilterOptions([]).statuses, ["All", "Available", "Reserved", "Sold"]);
});

test("Reserved and Sold filters match real statuses without relabelling available AIRA flats", () => {
  for (const status of ["Reserved", "Sold"] as const) {
    assert.equal(apartments.filter(unit => matchesInventoryStatus(unit, status)).length, 0);
    const matching = { ...apartments[0], status };
    assert(matchesInventoryStatus(matching, status));
    assert(!matchesInventoryStatus(matching, "Available"));
  }
  assert(apartments.every(unit => unit.status === "Available"));
});

test("all 60 availability values use the user's confirmation without rewriting workbook evidence", () => {
  assert.equal(availability.source, "user_confirmation");
  assert.equal(availability.confirmedOn, "2026-12-24");
  assert.equal(availability.status, "Available");
  assert.equal(availability.unitNumbers.length, 60);
  assert.deepEqual(new Set(availability.unitNumbers), new Set(source.units.map(unit => unit.unitNumber)));
  assert(apartments.every(unit => unit.status === "Available"));
  assert(source.units.every(unit => unit.availability === null), "The workbook did not supply availability; keep that original evidence intact");
});

test("AIRA uses its supplied plans and CAD dimensions without inventing prices or rewriting workbook evidence", () => {
  apartments.forEach(unit => {
    assert.equal(unit.priceLakhs, null);
    assert.equal(unit.status, "Available");
    assert.equal(source.units.find(original => original.unitNumber === unit.flatNumber)?.roomDimensions, null);
    assert.equal(unit.roomDimensions, getAiraRoomDimensions(unit.specificationGroup!));
    assert(unit.roomDimensions.split(" | ").length >= 12);
    const plan = getAiraFloorPlan(unit.specificationGroup!);
    assert(plan);
    assert.equal(unit.floorPlanId, plan.id);
    assert.equal(unit.floorPlanImage, plan.image);
    assert.equal(unit.floorPlanPreviewImage, plan.previewImage);
    assert.equal(unit.floorPlanR2Key, "");
    assert.equal(unit.floorPlanSourcePath, plan.sourcePath);
    assert.equal(refreshInventoryPlanAssets([unit])[0], unit, "Legacy refresh cannot attach TULA plans to AIRA");
  });
});

test("all 60 AIRA flats use the correct first, typical or shared supplied plan", () => {
  const variants = new Set<string>();
  for (const unit of apartments) {
    const ending = Number(unit.flatNumber) % 100;
    const expectedSlug = ending === 4 ? "flat-104-204" : `flat-${(unit.floor === 1 ? 100 : 200) + ending}`;
    assert.equal(unit.floorPlanImage, `/unit-plans/aira/v1/preview/${expectedSlug}.avif`, unit.title);
    assert.equal(unit.floorPlanPreviewImage, `/unit-plans/aira/v1/preview/${expectedSlug}.avif`, unit.title);
    assert(!unit.floorPlanImage.includes("TULA"));
    variants.add(unit.floorPlanImage);
  }
  assert.equal(variants.size, 9);
  assert.equal(getAiraFloorPlan("unknown"), null);
  assert(source.units.every(unit => unit.floorPlanImage === null), "Do not rewrite workbook evidence with separately supplied images");
});

test("all 60 imported records match the actual GLB identities and requested view filters", () => {
  const bytes = readFileSync(`public/${calibration.modelAssetKey.replace(/^local:/, "")}`);
  const json = JSON.parse(bytes.subarray(20, 20 + bytes.readUInt32LE(12)).toString("utf8"));
  const geometryIds = new Set(json.nodes.map((node: { name?: string }) => getAiraMasterPlanMeshIdentity(node.name ?? "")).filter(Boolean));
  const unitIds = apartments.map(unit => `Tower_A_${String(unit.floor).padStart(2, "0")}_${unit.flatNumber}`);
  assert.equal(geometryIds.size, 60);
  assert.deepEqual(new Set(unitIds), geometryIds);
  MASTER_PLAN_HOTSPOT_KEYS.forEach((view, index) => {
    let allowed = 0;
    apartments.forEach((unit, unitIndex) => {
      const inventoryAllowed = isInventoryApartmentAllowedAtHotspot(unit, view, AIRA_MASTER_PLAN_HOTSPOT_ALLOWLIST);
      assert.equal(isApartmentIdAllowedAtHotspot(unitIds[unitIndex], view, "frontmost", AIRA_MASTER_PLAN_HOTSPOT_ALLOWLIST), inventoryAllowed);
      if (inventoryAllowed) allowed++;
    });
    assert.equal(allowed, [24, 12, 12, 24][index]);
  });
});

test("initial page and refresh endpoint use the same AIRA records without reading the legacy API", async () => {
  assert.equal(getInventoryApiPath("aira"), "/api/aira/inventory");
  assert.equal(getInventoryApiPath(), "/api/inventory");
  const response = GET();
  assert.equal(response.status, 200);
  const body = await response.json();
  assert.equal(body.source, "aira-client-workbook");
  assert.deepEqual(body.apartments, apartments);
  assert.notEqual(getAiraInventoryApartments()[0], apartments[0], "Callers cannot mutate shared adapter records");
});
