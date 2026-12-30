import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { airaExteriorNodes } from "../../data/airaExteriorTour";
import { buildExteriorTourGraph, getNodeHeading } from "./nodes";
import { EXTERIOR_JUMP_LIMITS, getExteriorJumpHotspots, isStraightExteriorJumpPath } from "./jump-hotspots";
import { wrapAngleRad } from "./math";
import type { ExteriorPanoNodeSource } from "./types";
import { createExteriorGroundRing, EXTERIOR_GROUND_RING_RADIUS } from "./ground-ring";
import { Mesh, Vector3 } from "three";
import { airaExteriorGroundRingPlacements } from "../../data/airaExteriorGroundRings";

function makeGraph(points: readonly (readonly [number, number])[]) {
  return buildExteriorTourGraph(points.map(([x, y], frame): ExteriorPanoNodeSource => ({
    id: `test-${frame}`, frame, x, y, z: 165, yaw: 0, pitch: 0, roll: 0,
    image_filename: `test-${frame}.png`, forward_vector: { x: 1, y: 0, z: 0 },
  })));
}

test("ground rings skip multiple stops while their visible anchors remain nearby", () => {
  const graph = makeGraph(Array.from({ length: 14 }, (_, index) => [index * 440, 0] as const));
  const first = getExteriorJumpHotspots(graph, "test-0");
  assert.equal(first.length, 1);
  assert.equal(first[0].targetId, "test-6");
  assert.equal(first[0].steps, 6);
  assert.equal(first[0].distanceMetres, 26.4);
  assert.equal(first[0].position.yaw, 0);
  assert.equal(first[0].anchorId, "test-1");
  assert.equal(first[0].groundPosition.y, -1.65);
  assert.equal(first[0].position.pitch, Math.atan2(-1.65, 4.4));
  const middle = getExteriorJumpHotspots(graph, "test-7");
  assert.deepEqual(middle.map(point => point.targetId), ["test-1", "test-13"]);
  assert(Math.abs(Math.abs(middle[0].position.yaw) - Math.PI) < 1e-10);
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

test("every AIRA pano has ground rings on its available route directions, never off-route interpolation", () => {
  const graph = buildExteriorTourGraph(airaExteriorNodes);
  let scenesWithShortcuts = 0;
  let shortcutCount = 0;
  for (const source of graph.nodes) {
    const hotspots = getExteriorJumpHotspots(graph, source.id);
    assert.equal(hotspots.length, source.order === 0 || source.order === graph.nodes.length - 1 ? 1 : 2);
    if (hotspots.length) scenesWithShortcuts++;
    for (const hotspot of hotspots) {
      shortcutCount++;
      const target = graph.byId[hotspot.targetId];
      assert(target);
      assert.equal(hotspot.sourceId, source.id);
      assert.notEqual(source.id, target.id);
      assert(hotspot.steps >= 1 && hotspot.steps <= EXTERIOR_JUMP_LIMITS.maxSteps);
      assert(hotspot.distanceMetres > 0 && hotspot.distanceMetres <= 28);
      const route = graph.nodes.slice(Math.min(source.order, target.order), Math.max(source.order, target.order) + 1);
      if (hotspot.steps >= 2) assert(isStraightExteriorJumpPath(source.order < target.order ? route : route.reverse()));
      const anchor = graph.byId[hotspot.anchorId];
      assert(route.some(node => node.id === anchor.id));
      const bearing = Math.atan2(anchor.rawPosition.y - source.rawPosition.y, anchor.rawPosition.x - source.rawPosition.x);
      const placement = airaExteriorGroundRingPlacements[source.id]?.[target.order > source.order ? "forward" : "backward"];
      if (placement?.yawDegrees === undefined) assert(Math.abs(wrapAngleRad(hotspot.position.yaw + getNodeHeading(source) - bearing)) < 1e-10);
      else assert(Math.abs(wrapAngleRad(hotspot.position.yaw - placement.yawDegrees * Math.PI / 180)) < 1e-10);
      assert.equal(hotspot.calibrated, Boolean(placement));
      assert(hotspot.position.pitch < 0, 'Rings are below the horizon, not eye-level badges');
      assert.equal(hotspot.groundPosition.y, -2.13, 'The new cameras sit 213 cm above road elevation zero');
      assert(Math.hypot(hotspot.groundPosition.x, hotspot.groundPosition.z) <= EXTERIOR_JUMP_LIMITS.maxAnchorDistanceMetres + 1e-10);
    }
  }
  assert.equal(scenesWithShortcuts, 28);
  assert.equal(shortcutCount, 54);
  assert.equal(getExteriorJumpHotspots(graph, graph.nodes[0].id)[0].targetId, graph.nodes[2].id);
  assert(graph.nodes.some(node => getExteriorJumpHotspots(graph, node.id).some(point => point.steps >= 2)), 'Long straight driveways retain multi-stop shortcuts');
});

test("reviewed gate/fence exceptions and stepping-stone sizes are not replaced with generic route bearings", () => {
  const graph = buildExteriorTourGraph(airaExteriorNodes);
  for (const [id, directions] of Object.entries(airaExteriorGroundRingPlacements)) {
    for (const [direction, placement] of Object.entries(directions)) {
      const source = graph.byId[id];
      const ring = getExteriorJumpHotspots(graph, id).find(p => direction === "forward" ? graph.byId[p.targetId].order > source.order : graph.byId[p.targetId].order < source.order);
      assert(ring?.calibrated);
      assert.equal(ring.radiusMetres, placement.radiusMetres);
      if (placement.distanceMetres) assert(Math.abs(Math.hypot(ring.groundPosition.x, ring.groundPosition.z) - placement.distanceMetres) < 1e-10);
      assert((ring.radiusMetres ?? 0.55) <= 0.55);
    }
  }
});

test("near and far jumps use a nearby road cue, not a tiny distant horizon circle", () => {
  const graph = makeGraph(Array.from({ length: 9 }, (_, index) => [index * 440, 0] as const));
  const hotspots = getExteriorJumpHotspots(graph, "test-2");
  assert.deepEqual(hotspots.map(point => point.targetId), ["test-0", "test-8"]);
  assert.deepEqual(hotspots.map(point => point.distanceMetres), [8.8, 26.4]);
  assert.equal(hotspots[0].position.pitch, hotspots[1].position.pitch);
  assert(hotspots.every(point => point.position.pitch < -10 * Math.PI / 180));
});

test("exterior circles remain additive and use the existing locked panorama loader", () => {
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
  assert.match(css, /min-width:48px; min-height:48px/);
  assert.match(hook, /ring\.dispose\(\)/);
  assert.match(hook, /viewer\.renderer\.removeObject\(ring\.group\)/);
});

test("rings are horizontal ground meshes with translucent centres and no icons or vertical hover movement", () => {
  const css = readFileSync("components/tour/ExteriorJumpHotspots.module.css", "utf8");
  assert.doesNotMatch(css, /\.beacon|backdrop-filter|translateY|animation/, 'No screen-facing or bobbing badge');
  const graph = makeGraph([[0, 0], [440, 0], [880, 0]]);
  const hotspot = getExteriorJumpHotspots(graph, "test-0")[0];
  const ring = createExteriorGroundRing(hotspot);
  assert.equal(ring.group.children.length, 3);
  assert.equal(EXTERIOR_GROUND_RING_RADIUS, 0.55);
  assert(Math.abs(ring.group.position.y - (-1.65 + 0.008)) < 1e-10);
  for (const child of ring.group.children) {
    assert(child instanceof Mesh);
    assert.equal(child.rotation.x, -Math.PI / 2);
    assert(child.material.transparent && !child.material.depthWrite && !child.material.depthTest);
    const normal = new Vector3(0, 0, 1).applyEuler(child.rotation);
    assert(Math.abs(normal.y - 1) < 1e-10, 'Ring faces up, not toward the camera');
  }
  const position = ring.group.position.clone();
  ring.setHighlighted(true); ring.setHighlighted(false);
  assert.deepEqual(ring.group.position, position, 'Hover cannot lift the ring off the road');
  assert(ring.perimeter.every(point => point.y === ring.group.position.y));
  ring.dispose();
});

test("shortcut points have no hover tooltips but retain accessible destination names", () => {
  const hook = readFileSync("components/tour/useExteriorJumpHotspots.ts", "utf8");
  const css = readFileSync("components/tour/ExteriorJumpHotspots.module.css", "utf8");
  assert.match(hook, /button\.setAttribute\("aria-label", hotspot\.ariaLabel \?\? `Go to \$\{hotspot\.label\}/);
  assert.doesNotMatch(hook, /button\.title|setAttribute\("title"|styles\.label|role.*tooltip/);
  assert.doesNotMatch(css, /\.label\b|tooltip/);
  assert.match(hook, /createExteriorGroundRing\(hotspot\)/);
});
