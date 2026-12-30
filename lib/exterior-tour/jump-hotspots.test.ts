import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { airaExteriorNodes } from "../../data/airaExteriorTour";
import { buildExteriorTourGraph, getNodeHeading } from "./nodes";
import { EXTERIOR_JUMP_LIMITS, getExteriorJumpHotspots, isStraightExteriorJumpPath } from "./jump-hotspots";
import { wrapAngleRad } from "./math";
import type { ExteriorPanoNodeSource } from "./types";

function makeGraph(points: readonly (readonly [number, number])[]) {
  return buildExteriorTourGraph(points.map(([x, y], frame): ExteriorPanoNodeSource => ({
    id: `test-${frame}`, frame, x, y, z: 165, yaw: 0, pitch: 0, roll: 0,
    image_filename: `test-${frame}.png`, forward_vector: { x: 1, y: 0, z: 0 },
  })));
}

test("circle shortcuts skip multiple stops, with a bounded distance and at most two targets", () => {
  const graph = makeGraph(Array.from({ length: 14 }, (_, index) => [index * 440, 0] as const));
  const first = getExteriorJumpHotspots(graph, "test-0");
  assert.equal(first.length, 1);
  assert.equal(first[0].targetId, "test-6");
  assert.equal(first[0].steps, 6);
  assert.equal(first[0].distanceMetres, 26.4);
  assert.equal(first[0].position.yaw, 0);
  assert.equal(first[0].position.pitch, 2 * Math.PI / 180, "Float slightly above eye level, not near the ground");
  const middle = getExteriorJumpHotspots(graph, "test-7");
  assert.deepEqual(middle.map(point => point.targetId), ["test-1", "test-13"]);
  assert.equal(middle[0].position.yaw, Math.PI);
  assert.equal(getExteriorJumpHotspots(graph, "unknown").length, 0);
});

test("do not cut corners, double back, cross missing route nodes, or jump to an unrelated nearby camera", () => {
  const corner = makeGraph([[0, 0], [440, 0], [880, 0], [880, 440], [880, 880]]);
  assert.equal(isStraightExteriorJumpPath(corner.nodes.slice(1, 4)), false);
  assert.equal(getExteriorJumpHotspots(corner, "test-0")[0].targetId, "test-2");
  assert.equal(getExteriorJumpHotspots(corner, "test-2").find(point => point.targetId === "test-4")?.steps, 2);
  const hairpin = makeGraph([[0, 0], [440, 0], [880, 0], [880, 200], [440, 200], [0, 200]]);
  assert.equal(isStraightExteriorJumpPath(hairpin.nodes), false);
  assert.deepEqual(getExteriorJumpHotspots(hairpin, "test-0").map(point => point.targetId), ["test-2"]);
  delete hairpin.byId["test-1"];
  assert.deepEqual(getExteriorJumpHotspots(hairpin, "test-0"), []);
});

test("small smooth route offsets are allowed, but near-duplicates and invalid coordinates are not", () => {
  assert(isStraightExteriorJumpPath(makeGraph([[0, 0], [440, 40], [880, 0]]).nodes));
  assert(!isStraightExteriorJumpPath(makeGraph([[0, 0], [0, 0], [880, 0]]).nodes));
  const graph = makeGraph([[0, 0], [440, 0], [880, 0]]);
  graph.nodes[1].rawPosition.x = Number.NaN;
  assert(!isStraightExteriorJumpPath(graph.nodes));
  assert.deepEqual(getExteriorJumpHotspots(graph, "test-0"), []);
});

test("all AIRA circles point to real CDN-backed stops in the correct world bearing", () => {
  const graph = buildExteriorTourGraph(airaExteriorNodes);
  let scenesWithShortcuts = 0;
  let shortcutCount = 0;
  for (const source of graph.nodes) {
    const hotspots = getExteriorJumpHotspots(graph, source.id);
    assert(hotspots.length <= 2);
    if (hotspots.length) scenesWithShortcuts++;
    for (const hotspot of hotspots) {
      shortcutCount++;
      const target = graph.byId[hotspot.targetId];
      assert(target);
      assert.equal(hotspot.sourceId, source.id);
      assert.notEqual(source.id, target.id);
      assert(hotspot.steps >= EXTERIOR_JUMP_LIMITS.minSteps && hotspot.steps <= EXTERIOR_JUMP_LIMITS.maxSteps);
      assert(hotspot.distanceMetres >= 6 && hotspot.distanceMetres <= 28);
      const route = graph.nodes.slice(Math.min(source.order, target.order), Math.max(source.order, target.order) + 1);
      assert(isStraightExteriorJumpPath(source.order < target.order ? route : route.reverse()));
      const bearing = Math.atan2(target.rawPosition.y - source.rawPosition.y, target.rawPosition.x - source.rawPosition.x);
      assert(Math.abs(wrapAngleRad(hotspot.position.yaw + getNodeHeading(source) - bearing)) < 1e-10);
      assert.equal(hotspot.position.pitch, EXTERIOR_JUMP_LIMITS.eyeLevelPitchDegrees * Math.PI / 180);
    }
  }
  assert(scenesWithShortcuts >= 35, `Expected useful route coverage; got ${scenesWithShortcuts}/51`);
  assert(shortcutCount >= 50);
  assert.equal(getExteriorJumpHotspots(graph, graph.nodes[0].id)[0].targetId, graph.nodes[3].id);
  assert(getExteriorJumpHotspots(graph, graph.nodes[17].id).some(point => point.targetId === graph.nodes[22].id));
  assert(getExteriorJumpHotspots(graph, graph.nodes[34].id).some(point => point.targetId === graph.nodes[40].id));
});

test("near and far shortcuts stay at the same slightly raised eye level without changing destinations", () => {
  const graph = makeGraph(Array.from({ length: 9 }, (_, index) => [index * 440, 0] as const));
  const hotspots = getExteriorJumpHotspots(graph, "test-2");
  assert.deepEqual(hotspots.map(point => point.targetId), ["test-0", "test-8"]);
  assert.deepEqual(hotspots.map(point => point.distanceMetres), [8.8, 26.4]);
  assert.equal(hotspots[0].position.pitch, hotspots[1].position.pitch);
  assert(hotspots.every(point => point.position.pitch > 0 && point.position.pitch < 5 * Math.PI / 180));
});

test("circles are additive, scoped to AIRA exterior, and use the existing locked panorama loader", () => {
  const component = readFileSync("components/tour/ExteriorPanoWalkthrough.tsx", "utf8");
  for (const label of ["Move forward", "Move left", "Move right", "Move back"]) {
    assert(component.includes(`label="${label}"`), "Keep every existing arrow");
  }
  assert.match(component, /const exteriorJumpHotspots = useMemo\(\(\) => isAiraExterior/);
  assert.match(component, /activeNodeIdRef\.current !== hotspot\.sourceId/);
  assert.match(component, /return jumpToNode\(hotspot\.targetId, \{ primeNeighbors: true \}\)/);
  const hook = readFileSync("components/tour/useExteriorJumpHotspots.ts", "utf8");
  assert.match(hook, /"before-render", update/);
  assert.match(hook, /viewer\.removeEventListener\("before-render", update\)/);
  assert.match(hook, /event\.stopPropagation\(\)/);
  assert.match(hook, /event\.detail > 0 && dragged/);
  assert.match(hook, /if \(disposed \|\| busy/);
  assert.doesNotMatch(hook, /requestAnimationFrame|needsContinuousUpdate|setInterval|setState/, "Do not add a permanent renderer or React camera loop");
  const css = readFileSync("components/tour/ExteriorJumpHotspots.module.css", "utf8");
  assert.match(css, /width:56px; height:56px/);
  assert.match(css, /prefers-reduced-motion:reduce/);
});

test("shortcut buttons are plain glass circles without icons, centre dots or vertical hover movement", () => {
  const css = readFileSync("components/tour/ExteriorJumpHotspots.module.css", "utf8");
  assert.doesNotMatch(css, /\.chevrons|width:5px; height:5px/, "Keep the centre empty");
  assert.match(css, /border:1px solid #f6ead8a6/);
  assert.match(css, /border:1px solid #f6ead8a6; border-radius:50%/);
  assert.doesNotMatch(css, /translateY|translate\(|rotate\(|scale\(/, "No lift, rotation or scaling in the visual styles");
  assert.match(css, /background:linear-gradient\(145deg/);
  assert.match(css, /-webkit-backdrop-filter:blur\(5px\) saturate\(1\.12\)/);
  assert.match(css, /backdrop-filter:blur\(5px\) saturate\(1\.12\)/);
  assert.match(css, /width:56px; height:56px/);
  assert.match(css, /prefers-reduced-transparency:reduce/);
  const hook = readFileSync("components/tour/useExteriorJumpHotspots.ts", "utf8");
  assert.match(hook, /beacon\.className = styles\.beacon/);
  assert.doesNotMatch(hook, /chevrons/);
});

test("shortcut points have no hover tooltips but retain accessible destination names", () => {
  const hook = readFileSync("components/tour/useExteriorJumpHotspots.ts", "utf8");
  const css = readFileSync("components/tour/ExteriorJumpHotspots.module.css", "utf8");
  assert.match(hook, /button\.setAttribute\("aria-label", `Go to \$\{hotspot\.label\}/);
  assert.doesNotMatch(hook, /button\.title|setAttribute\("title"|styles\.label|role.*tooltip/);
  assert.doesNotMatch(css, /\.label\b|tooltip/);
  assert.match(hook, /button\.appendChild\(beacon\)/);
});
