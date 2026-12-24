import assert from "node:assert/strict";
import test from "node:test";
import fs from "node:fs";
import path from "node:path";
import manifest from "../data/interior-bareshell-48-plans-v2/manifest.json";
import { getMappedApartments } from "./floor-plan-mapping";
import { resolveUnitInteriorTour } from "./unit-interior-tours";
import { buildUnitInteriorPanoData, type UnitInteriorPlanData } from "./unit-interior-pano-data";
import { buildWalkthroughHref, getWalkthroughTour } from "./walkthrough";
import { buildExteriorTourGraph, imageFilenameToPanoId } from "./exterior-tour/nodes";
import { getConnectedNavigationCandidates, getViewRelativeNavigationTargets } from "./interior-navigation";

const originalUnits = ["C-G03", "C-203", "C-403", "C-603", "C-803", "C-1003", "C-1203",
  "C-G04", "C-204", "C-404", "C-604", "C-804", "C-1004", "C-1204"].sort();

// Independent expected tower/stack plan IDs, even then odd (not a BHK lookup).
const regularPlans: Record<string, [string, string]> = {
  "A:01": ["P01", "P02"], "A:02": ["P03", "P04"], "A:03": ["P05", "P06"], "A:04": ["P07", "P08"],
  "B:02": ["P17", "P18"], "B:03": ["P19", "P20"], "B:04": ["P21", "P22"],
  "B:05": ["P23", "P24"], "B:06": ["P25", "P26"], "C:02": ["P31", "P32"],
  "C:03": ["P33", "P34"], "C:04": ["P33", "P34"], "C:05": ["P35", "P36"],
  "D:01": ["P37", "P38"], "D:02": ["P39", "P40"], "D:03": ["P41", "P42"], "D:04": ["P43", "P44"],
};
const specialPlans: Record<string, [string, string, string, string]> = {
  "A:05": ["P09", "P10", "P11", "P12"], "B:01": ["P13", "P14", "P15", "P16"],
  "C:01": ["P27", "P28", "P29", "P30"], "D:05": ["P45", "P46", "P47", "P48"],
};

test("all 294 units resolve to their exact tower/flat/floor-variant tour", () => {
  const newPlans = new Set<string>();
  let newCount = 0;
  const apartments = getMappedApartments();
  assert.equal(apartments.length, 294);
  for (const apartment of apartments) {
    const tour = resolveUnitInteriorTour({ tower: apartment.tower, floor: apartment.floorLabel, flatNumber: apartment.flat });
    assert(tour, apartment.unitLabel);
    assert.equal(tour.apartment.unitKey, apartment.unitKey);
    {
      assert.equal(tour.kind, "unit-bare-shell", apartment.unitLabel);
      assert(tour.plan);
      if (originalUnits.includes(apartment.unitLabel)) assert.equal(tour.plan.planId, "P33", apartment.unitLabel);
      const stack = `${apartment.towerCode}:${apartment.flat}`;
      const odd = apartment.floor === 14 || apartment.floor % 2 === 1;
      const special = specialPlans[stack];
      const expected = special ? special[apartment.floor < 2 ? apartment.floor : odd ? 3 : 2]
        : regularPlans[stack][odd ? 1 : 0];
      assert.equal(tour.plan.planId, expected, apartment.unitLabel);
      assert.equal(tour.plan.floorVariant, apartment.floorRange);
      assert.equal(tour.plan.configuration.toUpperCase(), apartment.unitType.toUpperCase());
      newPlans.add(tour.plan.planId);
      newCount++;
    }
  }
  assert.equal(newCount, 294);
  assert.equal(newPlans.size, 48);
  assert(newPlans.has("P33"));
});

test("every inventory link retains its unit and defaults to furnished only when available", () => {
  for (const apartment of getMappedApartments()) {
    const input = { id: apartment.unitKey, flatNumber: apartment.flat, tower: apartment.tower,
      floorLabel: apartment.floorLabel, bhk: apartment.bhk };
    const href = buildWalkthroughHref({ apartment: input });
    const url = new URL(href, "http://localhost:3000");
    assert.equal(url.pathname, "/walkthrough");
    const tour = getWalkthroughTour(url.searchParams);
    assert(tour);
    assert.equal(tour.apartment.unitLabel, apartment.unitLabel);
    const hasFurnished = apartment.bhk === 3 || apartment.bhk === 3.5 || apartment.bhk === 4;
    assert.equal(url.searchParams.get("mode"), hasFurnished ? null : "bare-shell");
    const bareUrl = new URL(buildWalkthroughHref({ apartment: input, mode: "bare-shell" }), url.origin);
    assert.equal(bareUrl.searchParams.get("mode"), "bare-shell");
  }
});

test("invalid unit context never falls back to another flat's furnished tour", () => {
  for (const query of ["tower=Tower+A", "apartmentId=unknown", "tower=Tower+C&flatNumber=03&floorLabel=99",
    "tower=Tower+Z&flatNumber=03&floorLabel=6", "tower=Tower+A&flatNumber=01&floorLabel=6garbage"]) {
    assert.equal(getWalkthroughTour(new URLSearchParams(query)), null, query);
  }
  assert.equal(getWalkthroughTour(new URLSearchParams())?.apartment.unitLabel, "C-604");
  assert.equal(getWalkthroughTour(new URLSearchParams("mode=bare-shell"))?.plan?.planId, "P33");
  assert.equal(resolveUnitInteriorTour({ tower: "C", floor: 14, flatNumber: "04" })?.plan?.planId, "P34");
  assert.equal(resolveUnitInteriorTour({ tower: "C", floor: 13, flatNumber: "04" })?.plan?.planId, "P34");
});

test("all 48 v2 exports retain new source coordinates and use explicit Cloudflare tile folders, not timeline frames", () => {
  assert.equal(manifest.plans.length, 48);
  let count = 0;
  for (const record of manifest.plans) {
    const root = path.join(process.cwd(), "data/interior-bareshell-48-plans-v2");
    const data = JSON.parse(fs.readFileSync(path.join(root, record.manifest), "utf8")) as UnitInteriorPlanData;
    const original = JSON.parse(fs.readFileSync(path.join(root, record.coordinates), "utf8"));
    const result = buildUnitInteriorPanoData(record, data);
    assert.equal(result.config.bareShellNodes.length, 20);
    assert.deepEqual(result.config.furnishedNodes, []);
    assert.deepEqual(result.config.balconyNodes, []);
    assert.equal(result.config.bareShellPanoBasePath, "TULA/Panos" + record.assetKeyPrefix);
    assert(record.assetKeyPrefix.startsWith("/interior-bareshell-48-plans-v2/"));
    assert.equal(result.config.bareShellInitialNodeId, original[0].id);
    for (const [index, node] of result.config.bareShellNodes.entries()) {
      const source = original.find((item: {id: string}) => item.id === node.id);
      assert(source);
      for (const key of ["id", "x", "y", "z", "yaw", "pitch", "roll", "frame", "facing_axis", "forward_vector", "right_vector", "left_vector"] as const) {
        // JSON serialization canonicalizes the exports' occasional -0 to 0.
        assert.deepEqual(JSON.parse(JSON.stringify(node[key] ?? null)), JSON.parse(JSON.stringify(source[key] ?? null)), `${record.planId}/${node.id}/${key}`);
      }
      assert.equal(imageFilenameToPanoId(node.image_filename), data.panos[index].panoFolder);
      assert.equal(result.labels[node.id], `Point ${String(index + 1).padStart(2, "0")}`);
      count++;
    }
    assert.equal(result.blockedNavigationPairs.length, 0);
    for (const [first, second] of result.additionalNavigationPairs) {
      const a = data.panos.find(node => node.id === first)!;
      const b = data.panos.find(node => node.id === second)!;
      assert(Math.hypot(a.x - b.x, a.y - b.y) <= 350);
    }
    assert.throws(() => buildUnitInteriorPanoData(record, { ...data, planId: "WRONG" }));
  }
  assert.equal(count, 960);
});

test("all new plans retain spatial junctions and every position is reachable", () => {
  for (const record of manifest.plans) {
    const data = JSON.parse(fs.readFileSync(path.join("data/interior-bareshell-48-plans-v2", record.manifest), "utf8")) as UnitInteriorPlanData;
    const result = buildUnitInteriorPanoData(record, data);
    const graph = buildExteriorTourGraph(result.config.bareShellNodes);
    const visited = new Set<string>();
    const pending = [graph.nodes[0]];
    while (pending.length) {
      const node = pending.pop()!;
      if (visited.has(node.id)) continue;
      visited.add(node.id);
      pending.push(...getConnectedNavigationCandidates(graph, node, new Set(), result.additionalNavigationPairs));
    }
    assert.equal(visited.size, 20, `${record.planId}: disconnected navigation`);
    for (const node of graph.nodes) {
      const directions = getViewRelativeNavigationTargets(graph, node, 0, true, new Set(), result.additionalNavigationPairs);
      assert(Object.values(directions).some(target => target.node), `${record.planId}/${node.id}: no direction available`);
    }
    if (record.planId === "P16") {
      const node = graph.nodes.find(node => node.id.endsWith("F0007"))!;
      const targets = getViewRelativeNavigationTargets(graph, node, 0, true, new Set(), result.additionalNavigationPairs);
      assert(targets.forward.node?.id.endsWith("F0002"), "B-1101 point 08 must go straight to point 03, not be disabled by export ordering");
      const reverse = getViewRelativeNavigationTargets(graph, node, Math.PI, true, new Set(), result.additionalNavigationPairs);
      assert(reverse.forward.node?.id.endsWith("F0003"), "Turning around must update the forward target");
    }
  }
});

test("all 48 minimaps use the same corrected unit plans as flat details and keep every POI within its image", () => {
  for (const record of manifest.plans) {
    const data = JSON.parse(fs.readFileSync(path.join("data/interior-bareshell-48-plans-v2", record.manifest), "utf8")) as UnitInteriorPlanData;
    const { minimap } = buildUnitInteriorPanoData(record, data);
    const representative = /^([A-D])-(G|\d+)(\d{2})$/.exec(record.representativeUnit)!;
    const tour = resolveUnitInteriorTour({ tower: representative[1], floor: representative[2], flatNumber: representative[3] });
    assert(tour);
    assert.equal(minimap.image.src, tour.apartment.floorPlanImage, record.planId);
    assert("signed" in minimap.image && minimap.image.signed);
    assert.equal(minimap.visibleNodeIds?.length, 20);
    assert(minimap.coordinateProjection);
    for (const pano of data.panos) {
      const projection = minimap.coordinateProjection;
      const left = projection.left.x * pano.x + projection.left.y * pano.y + projection.left.offset;
      const top = projection.top.x * pano.x + projection.top.y * pano.y + projection.top.offset;
      assert(left > 0 && left < 100 && top > 0 && top < 100, `${record.planId}/${pano.id}: POI outside plan`);
    }
  }
});
