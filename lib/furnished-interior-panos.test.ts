import assert from "node:assert/strict";
import test from "node:test";
import fs from "node:fs";
import path from "node:path";
import { getMappedApartments } from "./floor-plan-mapping";
import { resolveUnitInteriorTour } from "./unit-interior-tours";
import { buildUnitInteriorPanoData } from "./unit-interior-pano-data";
import { FURNISHED_INTERIOR_TOURS, getFurnishedNavigationPairs, getFurnishedNavigation, getFurnishedNodes, getFurnishedMinimap, withFurnishedInterior } from "./furnished-interior-panos";
import { buildExteriorTourGraph, getNodeHeading, preserveViewYawBetweenNodes } from "./exterior-tour/nodes";
import { FURNISHED_NAVIGATION_MAX_ANGLE, getConnectedNavigationCandidates, getNavigationPairKey, getViewRelativeNavigationTargets } from "./interior-navigation";
import calibration from "../data/interior-furnished-v1/minimap-points.json";
import { getInteriorMinimapLayout, toDisplayedMinimapPosition, toSourceMinimapPosition } from "./interior-minimap-layout";
import { buildInteriorTourGraph, withUnitBalconies } from "./unit-balcony-panos";

test("furnished arrows allow diagonal first-load routes without prior visits", () => {
  const nav = getFurnishedNavigation("4bhk");
  const graph = buildInteriorTourGraph(getFurnishedNodes("4bhk"));
  const blocked = new Set(nav.blocked.map(([a,b]) => getNavigationPairKey(a,b)));
  const entry = graph.nodes[0];
  const targets = (angle: number) => getViewRelativeNavigationTargets(graph, entry, Math.PI / 3, true, blocked, nav.pairs, nav.yawOverrides, angle);
  assert.equal(targets(45).forward.node, null, "Reproduce the old diagonal cutoff");
  assert(targets(FURNISHED_NAVIGATION_MAX_ANGLE).forward.node, "Forward works immediately without visiting the target");
});

for (const id of ["3-5bhk", "4bhk"] as const) {
  test(`${id}: widened arrows only choose connected destinations in the requested half-plane`, () => {
    const nav = getFurnishedNavigation(id);
    const graph = buildInteriorTourGraph(getFurnishedNodes(id));
    const blocked = new Set(nav.blocked.map(([a,b]) => getNavigationPairKey(a,b)));
    const offsets = { forward: 0, left: -Math.PI/2, right: Math.PI/2, backward: Math.PI };
    for (const node of graph.nodes) {
      const connected = getConnectedNavigationCandidates(graph, node, blocked, nav.pairs);
      const reached = new Set<string>();
      for (let degrees = 0; degrees < 360; degrees++) {
        const yaw = degrees * Math.PI / 180;
        const targets = getViewRelativeNavigationTargets(graph, node, yaw, true, blocked, nav.pairs, nav.yawOverrides, FURNISHED_NAVIGATION_MAX_ANGLE);
        assert(Object.values(targets).some(target => target.node), `${node.id}: no exit at ${degrees}`);
        for (const target of Object.values(targets)) {
          if (!target.node) continue;
          assert(connected.some(next => next.id === target.node!.id), "No through-wall shortcuts");
          const override = nav.yawOverrides.find(([a,b]) => a === node.id && b === target.node!.id);
          const bearing = override ? getNodeHeading(node) + override[2]*Math.PI/180 : Math.atan2(target.node.rawPosition.y-node.rawPosition.y, target.node.rawPosition.x-node.rawPosition.x);
          assert(Math.cos(bearing-getNodeHeading(node)-yaw-offsets[target.direction]) > 1e-8, "Never move perpendicular to or behind the requested direction");
          reached.add(target.node.id);
        }
      }
      for (const next of connected) assert(reached.has(next.id), `${node.id} -> ${next.id}: route hidden by another target`);
    }
  });
}

test("4 BHK living-room forward route connects directly without a foyer detour", () => {
  const nav = getFurnishedNavigation("4bhk");
  const graph = buildInteriorTourGraph(getFurnishedNodes("4bhk"));
  const blocked = new Set(nav.blocked.map(([a,b]) => getNavigationPairKey(a,b)));
  const corridor = graph.byId["Pano_Spline_05_F0016"];
  const living = graph.byId["Pano_Spline_01_F0001"];
  for (const degrees of [160, 170, 180, 190, 200]) {
    for (const [from, to] of [[corridor, living], [living, corridor]]) {
      const targets = getViewRelativeNavigationTargets(graph, from, degrees*Math.PI/180, true, blocked, nav.pairs, nav.yawOverrides, FURNISHED_NAVIGATION_MAX_ANGLE);
      assert.equal(targets.forward.node?.id, to.id, `${from.id}: visible living-room route at ${degrees}`);
    }
  }
  const arrivedYaw = preserveViewYawBetweenNodes(corridor, living, Math.PI);
  const onward = getViewRelativeNavigationTargets(graph, living, arrivedYaw, true, blocked, nav.pairs, nav.yawOverrides, FURNISHED_NAVIGATION_MAX_ANGLE);
  assert.equal(onward.forward.node?.id, "Pano_Spline_01_F0002", "Keep walking ahead to dining without turning or a minimap jump");
});

test("4 BHK kitchen and bedroom junction arrows follow the rendered doorway directions", () => {
  const nav = getFurnishedNavigation("4bhk");
  const graph = buildInteriorTourGraph(getFurnishedNodes("4bhk"));
  const blocked = new Set(nav.blocked.map(([a,b]) => getNavigationPairKey(a,b)));
  const targets = (id: string) => getViewRelativeNavigationTargets(graph, graph.byId[id], 0, true, blocked, nav.pairs, nav.yawOverrides, FURNISHED_NAVIGATION_MAX_ANGLE);
  assert.equal(targets("Pano_Spline_01_F0002").forward.node?.id, "Pano_Spline_03_F0010");
  const kitchenEntry = targets("Pano_Spline_03_F0010");
  assert.equal(kitchenEntry.forward.node?.id, "Pano_Spline_03_F0011", "Walk into visible kitchen, not sideways");
  assert.equal(kitchenEntry.left.node?.id, "Pano_Spline_01_F0002", "Return to dining");
  assert.equal(kitchenEntry.right.node?.id, "Pano_Spline_04_F0013", "Continue along open hallway");
  const kitchen = targets("Pano_Spline_03_F0011");
  assert.equal(kitchen.forward.node?.id, "Pano_Spline_03_F0012", "Continue to utility");
  assert.equal(kitchen.right.node?.id, "Pano_Spline_03_F0010", "Exit through visible doorway");
  assert.equal(targets("Pano_Spline_03_F0012").backward.node?.id, "Pano_Spline_03_F0011");
  const rearJunction = targets("Pano_Spline_04_F0013");
  assert.equal(rearJunction.forward.node?.id, "Pano_Spline_04_F0014");
  assert.equal(rearJunction.left.node?.id, "Pano_Spline_01_F0003");
  assert.equal(rearJunction.right.node?.id, "Pano_Spline_03_F0010");
  const frontJunction = targets("Pano_Spline_06_F0020");
  assert.equal(frontJunction.forward.node?.id, "Pano_Spline_06_F0021");
  assert.equal(frontJunction.left.node?.id, "Pano_Spline_05_F0017");
  assert.equal(frontJunction.right.node?.id, "Pano_Spline_05_F0018");
});

test("A-801 full runtime graph keeps every indoor and balcony link reachable in both directions", () => {
  const tour = resolveUnitInteriorTour({ tower: "Tower A", flatNumber: "01", floor: 8 })!;
  assert(tour.kind === "unit-bare-shell");
  const manifest = JSON.parse(fs.readFileSync(path.join("data/interior-bareshell-48-plans-v2", tour.plan.manifest), "utf8"));
  const bare = buildUnitInteriorPanoData(tour.plan, manifest);
  const unit = withUnitBalconies(withFurnishedInterior(bare, "4bhk"), "A-801", tour.plan.planId, "4bhk", getFurnishedMinimap("4bhk"));
  const graph = buildInteriorTourGraph([...unit.config.furnishedNodes, ...unit.config.balconyNodes!]);
  const nav = getFurnishedNavigation("4bhk");
  const blocked = new Set(unit.blockedNavigationPairs.map(([a,b]) => getNavigationPairKey(a,b)));
  const overrides = [...nav.yawOverrides, ...unit.balconyYawOverrides];
  for (const node of graph.nodes) {
    const expected = getConnectedNavigationCandidates(graph, node, blocked, unit.additionalNavigationPairs);
    const reached = new Set<string>();
    for (let degrees = 0; degrees < 360; degrees++) {
      const targets = getViewRelativeNavigationTargets(graph, node, degrees*Math.PI/180, true, blocked, unit.additionalNavigationPairs, overrides, FURNISHED_NAVIGATION_MAX_ANGLE);
      assert(Object.values(targets).some(t => t.node), `${node.id}: locked at ${degrees} degrees`);
      for (const target of Object.values(targets)) if (target.node) {
        assert(expected.some(n => n.id === target.node!.id), "Cannot navigate through a blocked wall");
        reached.add(target.node.id);
      }
    }
    for (const next of expected) assert(reached.has(next.id), `${node.id} -> ${next.id}: hidden behind another arrow target`);
  }
});

test("shared furnished tours apply only to canonical 3.5/4 BHK units and preserve every bare-shell plan", () => {
  const counts = { "3-5bhk": 0, "4bhk": 0 };
  for (const apartment of getMappedApartments()) {
    const tour = resolveUnitInteriorTour({ tower: apartment.tower, floor: apartment.floor, flatNumber: apartment.flat })!;
    const expected = apartment.bhk === 3 ? "3bhk" : apartment.bhk === 3.5 ? "3-5bhk" : apartment.bhk === 4 ? "4bhk" : null;
    assert.equal(tour.furnishedTour, expected, apartment.unitLabel);
    if (tour.kind !== "unit-bare-shell") continue;
    const data = JSON.parse(fs.readFileSync(path.join("data/interior-bareshell-48-plans-v2", tour.plan.manifest), "utf8"));
    const bare = buildUnitInteriorPanoData(tour.plan, data);
    if(expected === "3bhk") continue; // Original furnished composition is tested separately.
    const result = withFurnishedInterior(bare, expected);
    assert.deepEqual(result.config.bareShellNodes, bare.config.bareShellNodes);
    assert.equal(result.config.bareShellPanoBasePath, bare.config.bareShellPanoBasePath);
    assert.deepEqual(result.minimap, bare.minimap);
    if (expected) {
      counts[expected]++;
      assert.equal(result.config.furnishedPanoBasePath, FURNISHED_INTERIOR_TOURS[expected].assetBasePath);
      assert.equal(result.config.furnishedNodes.length, expected === "3-5bhk" ? 19 : 23);
    } else assert.equal(result, bare);
  }
  assert(counts["3-5bhk"] > 0 && counts["4bhk"] > 0);
  console.log("Shared furnished unit counts:", counts);
});

for (const [id, tour] of Object.entries(FURNISHED_INTERIOR_TOURS)) {
  test(`${id}: render-to-coordinate mapping is explicit and navigation is connected`, () => {
    assert.equal(tour.assetBasePath, `TULA/Panos/interior-furnished-${id}-v1`, "Furnished media must use R2, not local public URLs");
    const original = JSON.parse(fs.readFileSync(`data/interior-furnished-v1/${id}/coordinates.original.json`, "utf8"));
    const ids = new Set();
    const pairs = getFurnishedNavigationPairs(id as keyof typeof FURNISHED_INTERIOR_TOURS);
    for (const pano of tour.panos) {
      assert(!ids.has(pano.id)); ids.add(pano.id);
      const source = original.find((item: { id: string }) => item.id === pano.id);
      for (const key of ["x", "y", "z", "yaw", "pitch", "roll", "frame", "forward_vector", "right_vector"] as const) {
        assert.deepEqual(JSON.parse(JSON.stringify(pano[key])), JSON.parse(JSON.stringify(source[key])));
      }
      assert.equal(pano.sourceImageFilename, source.image_filename);
      assert.equal(path.parse(pano.image_filename).name, pano.panoFolder);
      const localIndex = Number(/\.(\d+)\./.exec(pano.image_filename)![1]);
      assert.equal(pano.localFrame, localIndex);
      const group = original.filter((item: {id: string}) => Number(/spline_(\d+)_/i.exec(item.id)![1]) === pano.camera);
      assert.equal(group.sort((a: {frame: number}, b: {frame: number}) => a.frame - b.frame)[localIndex].id, pano.id);
    }
    const runtime = getFurnishedNavigation(id as keyof typeof FURNISHED_INTERIOR_TOURS);
    const blocked = new Set(runtime.blocked.map(([a,b]) => getNavigationPairKey(a,b)));
    const graph = buildExteriorTourGraph(getFurnishedNodes(id as keyof typeof FURNISHED_INTERIOR_TOURS));
    const visited = new Set();
    const pending = [graph.nodes[0]];
    while (pending.length) {
      const node = pending.pop()!;
      if (visited.has(node.id)) continue;
      visited.add(node.id);
      pending.push(...getConnectedNavigationCandidates(graph, node, blocked, pairs));
    }
    assert.equal(visited.size, tour.panoramaCount);
    for (const node of graph.nodes) {
      const targets = getViewRelativeNavigationTargets(graph, node, 0, true, blocked, pairs, runtime.yawOverrides, FURNISHED_NAVIGATION_MAX_ANGLE);
      assert(Object.values(targets).some(target => target.node), `${node.id} has no navigation`);
      const connected = getConnectedNavigationCandidates(graph, node, blocked, pairs);
      assert(connected.every(n => pairs.some(([a,b]) => getNavigationPairKey(a,b) === getNavigationPairKey(node.id,n.id))), "No automatic through-wall links");
      for (const next of connected) for (const yaw of [0,.7,2.1,5.8]) {
        const arrivedYaw = preserveViewYawBetweenNodes(node,next,yaw);
        const error = getNodeHeading(node)+yaw-getNodeHeading(next)-arrivedYaw;
        assert(Math.abs(Math.sin(error)) < 1e-8 && Math.cos(error) > .999, "World viewing direction must survive every move");
      }
    }
    const map = getFurnishedMinimap(id as keyof typeof FURNISHED_INTERIOR_TOURS);
    assert.equal(Object.keys(map.pointPositions!).length, tour.panoramaCount);
    for (const p of Object.values(map.pointPositions!)) assert(p.left > 0 && p.left < 100 && p.top > 0 && p.top < 100);
    const points = Object.values(map.pointPositions!);
    assert.equal(map.densePoints, true);
    // Match the actual compact/desktop hit boxes, not artificial point spacing.
    // Each centre must remain reachable without moving calibrated locations.
    for (const [width, diameter] of [[171, 6], [280, 8]]) {
      const scale = width / Math.max(map.image.width, map.image.height);
      for (let a=0; a<points.length; a++) for (let b=a+1; b<points.length; b++) {
        const dx = Math.abs(points[a].left-points[b].left)*map.image.width/100*scale;
        const dy = Math.abs(points[a].top-points[b].top)*map.image.height/100*scale;
        assert(dx > diameter/2 || dy > diameter/2,
          `POI centre covered at ${width}px: ${a+1}, ${b+1}`);
      }
    }
  });
}

for (const id of ["3-5bhk", "4bhk"] as const) {
  test(`${id}: fixed POIs survive reordering, resize and portrait display rotation`, () => {
    const original = [...FURNISHED_INTERIOR_TOURS[id].panos];
    const before = getFurnishedMinimap(id);
    assert.deepEqual(Object.keys(calibration[id].points).sort(), original.map(p => p.id).sort());
    try {
      FURNISHED_INTERIOR_TOURS[id].panos.reverse();
      assert.deepEqual(getFurnishedMinimap(id).pointPositions, before.pointPositions);
    } finally {
      FURNISHED_INTERIOR_TOURS[id].panos.splice(0, original.length, ...original);
    }
    const { rotateClockwise, aspectRatio } = getInteriorMinimapLayout(before.image.width, before.image.height);
    for (const [nodeId, point] of Object.entries(before.pointPositions!)) {
      assert.deepEqual(point, {
        left: (calibration[id].points as Record<string, {left: number; top: number}>)[nodeId].left,
        top: (calibration[id].points as Record<string, {left: number; top: number}>)[nodeId].top,
      });
      const displayed = toDisplayedMinimapPosition(point, rotateClockwise);
      const source = toSourceMinimapPosition(displayed, rotateClockwise);
      assert(Math.abs(source.left - point.left) < 1e-10 && Math.abs(source.top - point.top) < 1e-10);
      for (const width of [171, 280, 480, 960]) {
        const height = width / aspectRatio;
        assert(displayed.left * width / 100 > 0 && displayed.left * width / 100 < width);
        assert(displayed.top * height / 100 > 0 && displayed.top * height / 100 < height);
      }
    }
    // Distinct rendered endpoints must not collapse onto the repeated export
    // coordinates, nor get their location from the active panorama's yaw.
    for (const [i, pano] of original.entries()) {
      const next = original[i + 1];
      if (next && pano.x === next.x && pano.y === next.y) {
        assert.notDeepEqual(before.pointPositions![pano.id], before.pointPositions![next.id]);
      }
    }
  });
}

test("render headings correct the four export mismatches without modifying source data", () => {
  const expected = { "3-5bhk": { "pano_3.00000.jpeg": 180, "pano_3.00001.jpeg": 90 },
    "4bhk": { "Pano03.00000.png": 0, "Pano06.00001.png": 180 } };
  for (const id of ["3-5bhk", "4bhk"] as const) {
    const nodes = getFurnishedNodes(id);
    for (const [filename,yaw] of Object.entries(expected[id])) {
      const node = nodes.find(n => n.image_filename === filename)!;
      assert.equal(node.yaw,yaw);
      assert(Math.abs(node.forward_vector!.x-Math.cos(yaw*Math.PI/180)) < 1e-8);
      assert.notEqual(FURNISHED_INTERIOR_TOURS[id].panos.find(n => n.image_filename === filename)!.yaw,yaw);
    }
    const nav = getFurnishedNavigation(id), graph = buildExteriorTourGraph(nodes);
    const blocked = new Set(nav.blocked.map(([a,b]) => getNavigationPairKey(a,b)));
    for (const node of graph.nodes) for (let degrees=0; degrees<360; degrees+=15) {
      const yaw=degrees*Math.PI/180;
      const forward=getViewRelativeNavigationTargets(graph,node,yaw,true,blocked,nav.pairs,nav.yawOverrides,45).forward.node;
      if (!forward) continue;
      const override=nav.yawOverrides.find(([a,b]) => a===node.id && b===forward.id);
      const angle=override ? getNodeHeading(node)+override[2]*Math.PI/180 : Math.atan2(forward.rawPosition.y-node.rawPosition.y,forward.rawPosition.x-node.rawPosition.x);
      assert(Math.cos(angle-getNodeHeading(node)-yaw) >= Math.SQRT1_2-1e-8, "Forward cannot choose a sideways or backward destination");
    }
  }
});

test("known rendered camera turns preserve the view instead of facing back", () => {
  for (const [id, fromFile, toFile, expectedDegrees] of [
    ["3-5bhk", "pano_3.00000.jpeg", "pano_3.00001.jpeg", 90],
    ["3-5bhk", "pano_3.00001.jpeg", "pano_3.00002.jpeg", -90],
    ["4bhk", "Pano03.00000.png", "Pano03.00001.png", -90],
    ["4bhk", "Pano06.00000.png", "Pano06.00001.png", 0],
    ["4bhk", "Pano06.00001.png", "Pano06.00002.png", -90],
  ] as const) {
    const graph = buildExteriorTourGraph(getFurnishedNodes(id));
    const from = graph.nodes.find(n => n.imageFilename === fromFile)!;
    const to = graph.nodes.find(n => n.imageFilename === toFile)!;
    const result = preserveViewYawBetweenNodes(from, to, 0);
    assert(Math.cos(result-expectedDegrees*Math.PI/180) > .999999, `${fromFile} -> ${toFile}`);
  }
});
