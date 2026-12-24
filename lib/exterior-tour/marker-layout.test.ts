import test from "node:test";
import assert from "node:assert/strict";
import { exteriorAmenities } from "../../data/exteriorAmenities";
import { EXTERIOR_MINIMAP_LOCATIONS as locations } from "../../data/exteriorMinimap";
import { exteriorMinimapLocationPoint } from "./minimap-projection";
import nodes from "../../data/TULA Landscape 2026-10-15_pano_walkthrough_data.json";
import { getExteriorTrailStop } from "../../data/exteriorTrail";
import { buildExteriorTourGraph } from "./nodes";
import { layoutMapMarkers, nearestMapMarker } from "./marker-layout";

const requested = { pavilion: 142, "waterbody-and-bridge": 99, "skating-ring": 50, "feature-wall": 170, "fruit-orchards": 192, "sensory-garden": 163 };
test("all six destinations match the visible Exterior Trail counter, not the filename number", () => {
  const graph = buildExteriorTourGraph(nodes);
  assert.equal(graph.order.length, 251);
  assert.equal(new Set(locations.map(p => p.id)).size, locations.length);
  for (const [id, number] of Object.entries(requested)) {
    const location = locations.find(p => p.id === id)!;
    const amenity = exteriorAmenities.find(p => p.id === id)!;
    const stop = getExteriorTrailStop(number);
    assert.equal(location.trailNumber, number);
    assert.equal(graph.order.indexOf(amenity.primaryNodeId) + 1, number);
    assert.equal(location.startingPanoFrame, number - 1);
    assert.deepEqual(location.panoFrames, [number - 1]);
    assert.equal(amenity.startingPano.nodeId, stop.node.id);
    assert.deepEqual(location.coordinate, stop.coordinate);
    assert.deepEqual(amenity.coordinate, {x:stop.node.x,y:stop.node.y,z:stop.node.z});
    assert.equal(amenity.startingPano.viewYaw, stop.node.yaw);
  }
  assert.throws(() => getExteriorTrailStop(0));
  assert.throws(() => getExteriorTrailStop(252));
});

for (const width of [400, 800, 1200, 1920]) {
  test("map dots never move when new amenities are added, width " + width, () => {
    const points = locations.map(p => ({
      id: p.id,
      ...exteriorMinimapLocationPoint(p),
    }));
    const height = width * 9 / 16;
    const laidOut = layoutMapMarkers(points, width, height);
    const oldOnly = layoutMapMarkers(points.filter(p => !(p.id in requested)), width, height);
    for (const p of laidOut) {
      assert.equal(p.left, p.x * width);
      assert.equal(p.top, p.y * height);
      assert.equal(nearestMapMarker(points, p.left, p.top, width, height)?.id, p.id);
    }
    for (const old of oldOnly) assert.deepEqual(laidOut.find(p=>p.id===old.id),old);
  });
}

test("overlapping tap areas select the nearest anchor, independent of DOM order", () => {
  const points = [{id:"one",x:.5,y:.5},{id:"two",x:.501,y:.501}];
  for (const order of [points,[...points].reverse()]) {
    assert.equal(nearestMapMarker(order, 500, 500, 1000, 1000)?.id,"one");
    assert.equal(nearestMapMarker(order, 501, 501, 1000, 1000)?.id,"two");
  }
});
