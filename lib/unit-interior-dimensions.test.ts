import assert from "node:assert/strict";
import test from "node:test";
import fs from "node:fs";
import path from "node:path";
import manifest from "../data/interior-bareshell-48-plans-v2/manifest.json";
import placements from "../data/interior-dimensions/placements.json";
import measurements from "../data/interior-dimensions/measurements.json";
import minimaps from "../data/unit-interior-minimaps.json";
import { getUnitInteriorDimensions } from "./unit-interior-dimensions";
import { buildUnitInteriorPanoData, type UnitInteriorPlanData } from "./unit-interior-pano-data";
import { getMappedApartments } from "./floor-plan-mapping";
import { resolveUnitInteriorTour } from "./unit-interior-tours";

const sources: Record<string, string> = placements.sourceImages;
const sets: Record<string, Record<string, string>> = measurements.sets;
const layoutFor = (id: string) => placements.layouts.find(layout => layout.plans.includes(id))!;
const load = (id: string) => {
  const record = manifest.plans.find(plan => plan.planId === id)!;
  const data = JSON.parse(fs.readFileSync(path.join(process.cwd(), "data/interior-bareshell-48-plans-v2", record.manifest), "utf8")) as UnitInteriorPlanData;
  return { record, data, result: buildUnitInteriorPanoData(record, data) };
};

test("all 48 plan packages have unique, corrected-image-sourced dimensions", () => {
  const ids = placements.layouts.flatMap(layout => layout.plans);
  assert.equal(ids.length, 48);
  assert.equal(new Set(ids).size, 48);
  assert.deepEqual([...ids].sort(), manifest.plans.map(plan => plan.planId).sort());
  let total = 0;
  for (const { planId } of manifest.plans) {
    const { data, result } = load(planId);
    const layout = layoutFor(planId);
    assert.equal(sources[planId], (minimaps.plans as Record<string, { imageR2Key: string }>)[planId].imageR2Key);
    const rooms = new Set(Object.values(layout.nodes).map(node => node.room));
    for (const room of ["foyer", "living", "kitchen", "master", "bed1"]) assert(rooms.has(room), `${planId} ${room}`);
    if (sets[layout.roomSet].bed2) assert(rooms.has("bed2"), planId);
    if (sets[layout.roomSet].bed3) assert(rooms.has("bed3"), planId);
    if (sets[layout.roomSet].study) assert(rooms.has("study"), planId);
    assert.equal(Object.keys(result.dimensionMarkers).length, Object.keys(layout.nodes).length);
    for (const [point, placement] of Object.entries(layout.nodes)) {
      const node = data.panos[Number(point) - 1];
      const [marker] = result.dimensionMarkers[node.id];
      assert.equal(marker.dimensions, sets[layout.roomSet][placement.room]);
      assert.equal(marker.tone, "ink");
      assert(marker.dimensions.includes("×"));
      assert(!marker.dimensions.includes("â"), "UTF-8 dimensions must not be corrupted");
      assert(Math.abs(marker.yaw - (placement.u - .5) * 2 * Math.PI) < 1e-12);
      assert.equal(marker.pitch, (.5 - placement.v) * Math.PI);
      assert(Number.isFinite(marker.rotation?.yaw));
      assert(Math.abs(marker.rotation!.yaw!) <= 45.001);
      total++;
    }
    // Unlabelled doorways never inherit another plan's labels by PANO filename.
    for (const [index, node] of data.panos.entries()) {
      if (!(String(index + 1) in layout.nodes)) assert.equal(result.dimensionMarkers[node.id], undefined);
    }
  }
  assert.equal(total, 627);
});

test("odd/even exports retain their independently inspected room order", () => {
  const room = (plan: string, point: number) => {
    const nodes: Partial<Record<string, { room: string }>> = layoutFor(plan).nodes;
    return nodes[point]?.room;
  };
  assert.equal(room("P03", 15), "utility");
  assert.equal(room("P04", 15), "kitchen");
  assert.equal(room("P07", 10), "study");
  assert.equal(room("P08", 11), "study");
  assert.equal(room("P15", 12), "study");
  assert.equal(room("P16", 11), "study");
  assert.equal(room("P35", 13), "kitchen");
  assert.equal(room("P36", 13), "utility");
  assert.equal(layoutFor("P29").roomSet, "upper3");
  assert.equal(layoutFor("P30").roomSet, "bStudy3");
});

test("all 294 units get their matching v2 plan markers, including formerly legacy bare-shell units", () => {
  const cached = new Map(manifest.plans.map(record => [record.planId, load(record.planId)]));
  let bare = 0, legacy = 0;
  for (const apartment of getMappedApartments()) {
    const tour = resolveUnitInteriorTour({tower: apartment.tower, floor: apartment.floorLabel, flatNumber: apartment.flat})!;
    if (tour.kind === "existing-furnished-and-bare-shell") { legacy++; continue; }
    const { record, result } = cached.get(tour.plan.planId)!;
    assert(record.planId === tour.plan.planId);
    assert(Object.keys(result.dimensionMarkers).length > 0);
    for (const id of Object.keys(result.dimensionMarkers)) assert(result.config.bareShellNodes.some(node => node.id === id));
    bare++;
  }
  assert.equal(bare, 294);
  assert.equal(legacy, 0);
});

test("invalid/short camera lists cannot silently shift dimensions to other rooms", () => {
  const { record, data } = load("P04");
  assert.throws(() => getUnitInteriorDimensions(record, data.panos.slice(0, 5)), /Invalid dimension placement/);
  const invalid = data.panos.map(node => ({...node, yaw: NaN}));
  assert.throws(() => getUnitInteriorDimensions(record, invalid), /Invalid dimension placement/);
  assert.deepEqual(getUnitInteriorDimensions({...record, planId: "unknown"}, data.panos), {});
});
