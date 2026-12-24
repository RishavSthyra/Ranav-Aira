import assert from "node:assert/strict";
import test from "node:test";
import fs from "node:fs";
import path from "node:path";
import manifest from "../data/interior-balcony-units-v1/manifest.json";
import { getMappedApartments } from "./floor-plan-mapping";
import { resolveUnitInteriorTour } from "./unit-interior-tours";
import { buildUnitInteriorPanoData } from "./unit-interior-pano-data";
import { withFurnishedInterior, getFurnishedMinimap, withOriginalFurnishedInterior } from "./furnished-interior-panos";
import originalNodes from "../data/Interior Kitchen and Foyer_Pano_pano_walkthrough_data.json";
import { withUnitBalconies, buildInteriorTourGraph, isUnitBalconyNode } from "./unit-balcony-panos";
import { buildExteriorTourGraph } from "./exterior-tour/nodes";
import { getConnectedNavigationCandidates } from "./interior-navigation";
import type { InteriorPanoMinimapConfig } from "../components/tour/InteriorPanoWalkthrough";
const entries = manifest.units as Record<string, Array<{ room: string; folder: string }>>;

test("all 294 units have exact, unique nested balcony media and registered plan positions", () => {
  let total = 0;
  const folders = new Set<string>();
  const units = getMappedApartments();
  assert.equal(units.length, 294);
  for (const unit of units) {
    const tour = resolveUnitInteriorTour({ tower: unit.tower, floor: unit.floor, flatNumber: unit.flat })!;
    assert(tour.plan);
    const bare = buildUnitInteriorPanoData(tour.plan, JSON.parse(fs.readFileSync(path.join(
      "data/interior-bareshell-48-plans-v2", tour.plan.manifest), "utf8")));
    const id = tour.furnishedTour === "3-5bhk" || tour.furnishedTour === "4bhk" ? tour.furnishedTour : null;
    const base = withFurnishedInterior(bare, id);
    const data = withUnitBalconies(base, unit.unitLabel, tour.plan.planId, id, id ? getFurnishedMinimap(id) : undefined);
    assert.equal(data.config.balconyPanoBasePath, "TULA/Panos/interior-balcony-units-v1/");
    assert.equal(data.config.bareShellBalconyNodes.length, entries[unit.unitLabel].length);
    for (const [furnished, nodes, map] of [
      [false, [...data.config.bareShellNodes, ...data.config.bareShellBalconyNodes], data.minimap],
      ...(id ? [[true, [...data.config.furnishedNodes, ...data.config.balconyNodes], data.furnishedMinimap!]] : []),
    ] as Array<[boolean, typeof data.config.bareShellNodes, InteriorPanoMinimapConfig]>) {
      const graph = buildInteriorTourGraph(nodes);
      const before = buildExteriorTourGraph(nodes.filter(n => !isUnitBalconyNode(n.id)));
      for (const node of before.nodes) assert.deepEqual(graph.byId[node.id].neighbors, node.neighbors);
      for (const node of nodes.filter(n => isUnitBalconyNode(n.id))) {
        const position = map.pointPositions![node.id];
        assert(position.left > 0 && position.left < 100 && position.top > 0 && position.top < 100, node.id);
        assert(map.visibleNodeIds!.includes(node.id));
        const targets = getConnectedNavigationCandidates(graph, graph.byId[node.id], new Set(), data.additionalNavigationPairs);
        assert.equal(targets.length, 1, "Exactly one door connection: " + node.id);
        assert(!isUnitBalconyNode(targets[0].id));
        assert(node.image_filename.startsWith(unit.unitLabel + "/"), "Never reuse a different unit's balcony");
        if (!furnished) {
          assert(!folders.has(node.image_filename));
          folders.add(node.image_filename);
          total++;
        }
      }
    }
  }
  assert.equal(total, 630);
  assert.deepEqual(units.map(u => u.unitLabel).sort(), Object.keys(entries).sort());
});

test("bad/missing balcony or artwork registrations fail instead of opening another flat", () => {
  const tour = resolveUnitInteriorTour({ tower: "Tower A", floor: "1", flatNumber: "01" })!;
  assert(tour.plan);
  const bare = buildUnitInteriorPanoData(tour.plan, JSON.parse(fs.readFileSync(path.join(
    "data/interior-bareshell-48-plans-v2", tour.plan.manifest), "utf8")));
  assert.throws(() => withUnitBalconies(bare, "A-9999", "P02", null), /Missing balcony/);
  assert.throws(() => withUnitBalconies(bare, "A-101", "P01", null), /registration mismatch/);
});

test("original furnished 3 BHK routes need no legacy bitmap or guessed furnished balcony registration", () => {
  let count = 0;
  for (const unit of getMappedApartments().filter(unit => unit.bhk === 3)) {
    const tour = resolveUnitInteriorTour({ tower: unit.tower, floor: unit.floor, flatNumber: unit.flat })!;
    assert(tour.plan);
    const bare = buildUnitInteriorPanoData(tour.plan, JSON.parse(fs.readFileSync(path.join(
      "data/interior-bareshell-48-plans-v2", tour.plan.manifest), "utf8")));
    const base = withOriginalFurnishedInterior(bare, {
      ...bare.config, furnishedNodes: originalNodes, balconyNodes: [],
      furnishedPanoBasePath: "TULA/Panos/interior-kitchen-foyer-v1/",
    });
    const data = withUnitBalconies(base, unit.unitLabel, tour.plan.planId, "3bhk");
    assert.equal(data.config.balconyPanoBasePath, "TULA/Panos/interior-balcony-units-v1/");
    assert.equal(data.furnishedMinimap, undefined);
    assert.deepEqual(data.config.balconyNodes, [], "No furnished balcony mapping without valid artwork registration");
    assert.equal(data.config.bareShellBalconyNodes.length, entries[unit.unitLabel].length);
    const graph = buildInteriorTourGraph([...data.config.bareShellNodes, ...data.config.bareShellBalconyNodes]);
    for (const node of data.config.bareShellBalconyNodes) {
      assert(node.image_filename.startsWith(unit.unitLabel + "/"));
      assert(data.minimap.visibleNodeIds!.includes(node.id));
      const targets = getConnectedNavigationCandidates(graph, graph.byId[node.id], new Set(), data.additionalNavigationPairs);
      assert.equal(targets.length, 1);
      assert(data.config.bareShellNodes.some(n => n.id === targets[0].id));
    }
    count++;
  }
  assert.equal(count, 176);
});
