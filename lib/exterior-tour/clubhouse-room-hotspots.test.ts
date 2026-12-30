import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { airaClubhouseNodes } from "../../data/airaClubhouseTour";
import { airaClubhouseGroundRings } from "../../data/airaClubhouseGroundRings";
import { getClubhouseRoomHotspots, CLUBHOUSE_RING_EYE_HEIGHT_METRES } from "./clubhouse-room-hotspots";
import { buildExteriorTourGraph } from "./nodes";
import { createExteriorGroundRing } from "./ground-ring";

const graph = buildExteriorTourGraph(airaClubhouseNodes);
const id = (frame: number) => `CLUBHOUSE_PANO_01_F${String(frame).padStart(4, "0")}`;

test("every available clubhouse panorama has authored room/floor navigation", () => {
  assert.equal(Object.keys(airaClubhouseGroundRings).length, 14);
  for (const node of graph.nodes) {
    const hotspots = getClubhouseRoomHotspots(graph, node.id);
    assert(hotspots.length >= 1 && hotspots.length <= 4);
    assert.equal(new Set(hotspots.map(h => h.targetId)).size, hotspots.length);
    for (const hotspot of hotspots) {
      assert(graph.byId[hotspot.targetId]);
      assert.notEqual(hotspot.targetId, node.id);
      assert.equal(hotspot.sourceId, node.id);
      assert(hotspot.calibrated);
      assert.equal(hotspot.ariaLabel, `Go to ${hotspot.label}`);
      assert(!hotspot.label.startsWith("Scene"));
      assert(hotspot.position.pitch < 0);
      assert(hotspot.distanceMetres > 0.8 && hotspot.distanceMetres < 6);
      assert.equal(hotspot.groundPosition.y, -CLUBHOUSE_RING_EYE_HEIGHT_METRES);
      assert(Math.abs(Math.atan2(hotspot.groundPosition.y,
        Math.hypot(hotspot.groundPosition.x, hotspot.groundPosition.z)) - hotspot.position.pitch) < 1e-10);
      const ring = createExteriorGroundRing(hotspot);
      assert.equal(ring.group.children.length, 3);
      assert.equal(ring.perimeter.length, 16);
      assert(Math.abs(ring.group.position.y + CLUBHOUSE_RING_EYE_HEIGHT_METRES) < .02);
      assert(ring.perimeter.every(p => p.y === ring.group.position.y));
      ring.dispose();
    }
  }
});

test("arrival offers separate billiards, reception, hall and kids' room entrances", () => {
  assert.deepEqual(getClubhouseRoomHotspots(graph, id(1)).map(h => h.label), [
    "Billiards Lounge", "Reception", "Clubhouse Corridor", "Kids' Playroom",
  ]);
});

test("every room is reachable from the lobby and has a ring-only return route", () => {
  const reachable = (start: string) => {
    const visited = new Set([start]);
    const queue = [start];
    while (queue.length) {
      for (const h of getClubhouseRoomHotspots(graph, queue.shift()!)) {
        if (!visited.has(h.targetId)) { visited.add(h.targetId); queue.push(h.targetId); }
      }
    }
    return visited;
  };
  assert.equal(reachable(id(1)).size, 14);
  for (const node of graph.nodes) assert(reachable(node.id).has(id(1)), `Return from ${node.id}`);
  // Enclosed spaces deliberately lead back through their photographed doorway.
  for (const [room, exit] of [[2, 1], [5, 4], [8, 7], [9, 10]]) {
    assert.deepEqual(getClubhouseRoomHotspots(graph, id(room)).map(h => h.targetId), [id(exit)]);
  }
});

test("missing, old and unrelated nodes never create blind wall/invalid destinations", () => {
  assert.deepEqual(getClubhouseRoomHotspots(graph, "unknown"), []);
  for (const frame of [0, 15, 16]) assert.deepEqual(getClubhouseRoomHotspots(graph, id(frame)), []);
  const partial = { ...graph, byId: { ...graph.byId } };
  delete partial.byId[id(5)];
  assert(!getClubhouseRoomHotspots(partial, id(1)).some(h => h.targetId === id(5)));
  assert.deepEqual(getClubhouseRoomHotspots(partial, id(5)), []);
});

test("rings reuse the loaded-pano gate and transition while existing arrows/exit remain", () => {
  const component = readFileSync("components/tour/ExteriorPanoWalkthrough.tsx", "utf8");
  assert.match(component, /isAiraClubhouse \? getClubhouseRoomHotspots/);
  assert.match(component, /\(isAiraExterior \|\| isAiraClubhouse\) && hasCompletedInitialPano/);
  assert.match(component, /return jumpToNode\(hotspot.targetId, \{ primeNeighbors: true \}\)/);
  assert.match(component, /useExteriorGroundPointer\(/);
  assert.match(component, /<ArrowButton/);
  const hook = readFileSync("components/tour/useExteriorJumpHotspots.ts", "utf8");
  assert(!/\.title\s*=|setAttribute\("title"/.test(hook));
  assert.match(hook, /hotspot.ariaLabel \?\?/);
});
