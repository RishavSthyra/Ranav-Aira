import assert from "node:assert/strict";
import test from "node:test";
import audit from "../data/unit-room-dimensions.audit.json";
import mapping from "../data/floor_plan_mapping.json";
import { getMappedApartments, resolveMappedApartment } from "./floor-plan-mapping";

const imperial = (metres: string) => {
  const inches = Math.round(Number(metres) * 100 / 2.54);
  return `${Math.floor(inches / 12)}'-${inches % 12}"`;
};

test("every unit variant has CAD provenance and a bedroom/bathroom count matching its schedule", () => {
  assert.equal(audit.unitVariants.length, 50);
  assert.equal(new Set(audit.unitVariants.map((variant) => `${variant.tower}:${variant.flat}:${variant.floorRange}`)).size, 50);
  const layouts = audit.roomLayouts as Record<string, { sourceFile: string; cadBlock: string; rooms: Array<{ name: string; metres: string[]; cadHandle: string }> }>;
  const balconies = audit.balconyLayouts as Record<string, { sourceFile: string; cadBlock: string; balconies: Array<{ name: string; sections: Array<{ widthMetres: string; cadHandle: string }> }> }>;
  for (const variant of audit.unitVariants) {
    const schedule = mapping.unit_mappings.find((record) => record.tower === variant.tower && record.flat === variant.flat && record.floor_range === variant.floorRange);
    assert(schedule);
    const layout = layouts[variant.roomLayout];
    const balcony = balconies[variant.balconyLayout];
    assert(layout && balcony);
    assert.equal(layout.rooms.filter((room) => /^(Master )?Bedroom/.test(room.name)).length, Math.floor(parseFloat(schedule.type)));
    assert.equal(layout.rooms.filter((room) => /^Toilet/.test(room.name)).length, Number(schedule.type.match(/(\d+)T/)?.[1]));
    assert.equal(layout.rooms.filter((room) => room.name === "Master Bedroom").length, 1);
    assert.equal(new Set(layout.rooms.map((room) => room.name)).size, layout.rooms.length);
    assert.equal(balcony.balconies.length, schedule.type.startsWith("4BHK") ? 3 : 2);
    for (const room of layout.rooms) {
      assert(room.cadHandle);
      assert(room.metres.every((dimension) => Number(dimension) > 0));
    }
    const expected = [
      ...layout.rooms.map((room) => `${room.name}: ${room.metres.map(imperial).join(" × ")}`),
      ...balcony.balconies.map((item) => `${item.name}: ${item.sections.map((section) => imperial(section.widthMetres)).join(" / ")} wide${item.sections.length > 1 ? " (sections)" : ""}`),
    ].join(" | ");
    assert.equal(schedule.room_dimensions, expected);
  }
});

test("B-1406 has one master bedroom and two physical balconies, with connected width sections grouped", () => {
  const unit = resolveMappedApartment({ tower: "B", floor: 14, flatNumber: "06" });
  assert(unit);
  const spaces = unit.roomDimensions.split(" | ");
  assert.equal(spaces.length, 12);
  assert.equal(spaces.filter((space) => space.startsWith("Master Bedroom:")).length, 1);
  assert.equal(spaces.filter((space) => space.startsWith("Bedroom ")).length, 2);
  assert.deepEqual(spaces.filter((space) => space.startsWith("Balcony ")), [
    "Balcony 1: 4'-0\" / 8'-0\" wide (sections)",
    "Balcony 2: 5'-0\" wide",
  ]);
  assert(spaces.includes("Kitchen: 10'-0\" × 9'-0\""));
  assert(spaces.includes("Master Bedroom: 11'-6\" × 14'-0\""));
  assert(!unit.roomDimensions.includes("Duct:"));
  assert.equal(unit.roomDimensions, resolveMappedApartment({ tower: "B", floor: 13, flatNumber: "06" })?.roomDimensions);
});

test("all 294 runtime flats display feet and inches only, including missing-image variants", () => {
  assert.equal(getMappedApartments().length, 294);
  for (const apartment of getMappedApartments()) {
    const spaces = apartment.roomDimensions.split(" | ");
    assert(spaces.length >= 10);
    assert(spaces.every((space) => /\d+'-\d+"/.test(space)));
    assert(!spaces.some((space) => /\bm\b|metres|meters/.test(space)));
    assert(!spaces.some((space) => /^Duct:|^Planter|Master Bedroom [12]:|Balcony [4-9]:/.test(space)));
  }
  for (const [tower, floor, flat] of [["A", 1, "05"], ["B", 1, "05"], ["D", 1, "04"]] as const) {
    assert.match(resolveMappedApartment({ tower, floor, flatNumber: flat })?.roomDimensions ?? "", /\d+'-\d+"/);
  }
});
