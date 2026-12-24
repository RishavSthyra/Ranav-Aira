import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import test from "node:test";
import rooms from "../data/aira-room-dimensions.json";
import inventory from "../data/aira-unit-inventory.json";
import { getAiraInventoryApartments } from "./aira-unit-inventory";
import { formatAiraMetresAsFeetAndInches, getAiraRoomDimensions, getAiraRoomMeasurements } from "./aira-room-dimensions";

test("all nine variants retain the existing AIRA CAD cross-reference, not numeric family order", () => {
  const variants: Record<string, { family: string; cadAuditVariant: string }> = rooms.variants;
  assert.equal(Object.keys(variants).length, 9);
  for (const variant of inventory.planVariants) {
    assert.equal(variants[variant.id]?.cadAuditVariant, variant.cadAuditVariant);
    assert.equal(variants[variant.id]?.family, variant.cadAuditVariant.split("-")[0]);
  }
  assert.deepEqual(["01", "02", "03", "04", "05"].map(stack =>
    variants[`AIRA-${stack}-${stack === "04" ? "COMMON" : "F1"}`].family), ["P1", "P4", "P5", "P3", "P2"]);
});

test("all 60 units have actual CAD dimensions while workbook evidence and official totals stay untouched", () => {
  const counts: Record<string, number> = {
    "AIRA-01-F1": 15, "AIRA-01-TYPICAL": 16,
    "AIRA-02-F1": 12, "AIRA-02-TYPICAL": 13,
    "AIRA-03-F1": 14, "AIRA-03-TYPICAL": 15,
    "AIRA-04-COMMON": 12, "AIRA-05-F1": 13, "AIRA-05-TYPICAL": 14,
  };
  for (const unit of getAiraInventoryApartments()) {
    const original = inventory.units.find(value => value.unitNumber === unit.flatNumber)!;
    const spaces = getAiraRoomMeasurements(original.planVariantId);
    assert.equal(spaces.length, counts[original.planVariantId]);
    assert.equal(new Set(spaces.map(space => space.label)).size, spaces.length);
    assert.equal(spaces.filter(space => /^(Master bedroom|Bedroom [23])$/.test(space.label)).length, 3);
    assert(spaces.every(space => space.metres.length === 2 && space.metres.every(value => Number.isFinite(value) && value > 0)));
    assert.equal(unit.roomDimensions, getAiraRoomDimensions(original.planVariantId));
    assert(unit.roomDimensions.split(" | ").every(space => /\d+'-\d+" × \d+'-\d+"/.test(space)));
    assert.equal(original.roomDimensions, null);
    assert.equal(unit.areaSqft, original.saleableAreaSqft);
    assert.equal(unit.carpetAreaSqft, original.carpetAreaSqft);
    assert.equal(unit.balconyAreaSqft, original.balconyAreaSqft);
    assert.equal(unit.bathrooms, original.toilets);
    assert(!unit.roomDimensions.includes("Handwash:"));
    assert(!unit.roomDimensions.includes("Corner balcony/garden:"));
  }
  const unit401 = getAiraInventoryApartments().find(unit => unit.flatNumber === "401")!;
  assert(unit401.roomDimensions.startsWith('Master bedroom: 13\'-10" × 13\'-0"'));
});

test("first-floor balcony measurements never leak from typical-floor variants", () => {
  const balcony = (id: string) => getAiraRoomMeasurements(id).filter(room => /balcony/i.test(room.label));
  assert.deepEqual(balcony("AIRA-01-F1").map(room => room.metres), [[1.22, 1.88]]);
  assert.deepEqual(balcony("AIRA-01-TYPICAL").map(room => room.metres), [[1.22, 1.88], [3.25, 1.68]]);
  assert.deepEqual(balcony("AIRA-02-F1").map(room => room.metres), [[1.52, 3.56]]);
  assert.deepEqual(balcony("AIRA-02-TYPICAL").map(room => room.metres), [[1.83, 3.35], [1.22, 2.58]]);
  assert.deepEqual(balcony("AIRA-03-F1").map(room => room.metres), [[1.22, 2.90]]);
  assert.deepEqual(balcony("AIRA-03-TYPICAL").map(room => room.metres), [[1.22, 2.90], [1.22, 3.05]]);
  assert.deepEqual(balcony("AIRA-05-F1").map(room => room.metres), [[3.35, 1.62]]);
  assert.deepEqual(balcony("AIRA-05-TYPICAL").map(room => room.metres), [[3.35, 1.72], [2.67, 1.68]]);
  assert.deepEqual(balcony("AIRA-04-COMMON").map(room => room.metres), [[1.83, 3.35], [1.22, 2.54]]);
});

test("feet/inches conversion handles whole feet and unknown IDs without fallback guesses", () => {
  assert.equal(formatAiraMetresAsFeetAndInches(3.048), '10\'-0"');
  assert.equal(formatAiraMetresAsFeetAndInches(0.3048), '1\'-0"');
  assert.equal(formatAiraMetresAsFeetAndInches(4.22), '13\'-10"');
  for (const value of [0, -1, NaN, Infinity]) assert.throws(() => formatAiraMetresAsFeetAndInches(value));
  for (const id of ["unknown", "__proto__", "constructor", "toString", "TULA-01"]) assert.equal(getAiraRoomDimensions(id), "");
  const first = getAiraRoomMeasurements("AIRA-01-F1");
  first[0].metres[0] = 999;
  assert.equal(getAiraRoomMeasurements("AIRA-01-F1")[0].metres[0], 4.22);
});

test("every transcribed measurement occurs in the corresponding saved CAD family table", context => {
  if (!existsSync(rooms.source.audit)) { context.skip("Local archived audit is not checked into Git; structured source remains versioned"); return; }
  const bytes = readFileSync(rooms.source.audit);
  assert.equal(createHash("sha256").update(bytes).digest("hex"), rooms.source.auditSha256);
  const text = bytes.toString("utf8");
  for (const [id, variant] of Object.entries(rooms.variants)) {
    const section = text.split(`### ${variant.family} `)[1]?.split("### ")[0];
    assert(section, variant.family);
    const pairs = [...section.matchAll(/(\d+\.\d+)\s*×\s*(\d+\.\d+)/g)]
      .map(match => [Number(match[1]), Number(match[2])]);
    for (const room of getAiraRoomMeasurements(id))
      assert(pairs.some(pair => pair[0] === room.metres[0] && pair[1] === room.metres[1]), `${id}: ${room.label}`);
  }
});

test("the empty-state no longer renders a flex-growing blank room list", () => {
  const panel = readFileSync("components/SelectedFlatDetailsPanel.tsx", "utf8");
  assert.match(panel, /rooms\.length > 0 \? <ol/);
  assert.match(panel, /CAD reference/);
});
