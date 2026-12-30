import test from "node:test";
import assert from "node:assert/strict";
import { BoxGeometry } from "three";
import { createGroundPointer, getClubhouseEntrance, getGroundPointerMotion, getWalkthroughDoorway } from "./ground-pointer";
import { AIRA_CLUBHOUSE_PANO_BASE_PATH } from "./clubhouse-assets";
import { AIRA_EXTERIOR_PANO_BASE_PATH } from "./aira-assets";

test("clubhouse markers are restricted to the four supplied AIRA panoramas", () => {
  for (let frame = 0; frame < 51; frame++) {
    const node = `Exterior_PANO_Spline_F${String(frame).padStart(4, "0")}`;
    assert.equal(Boolean(getClubhouseEntrance(node, AIRA_EXTERIOR_PANO_BASE_PATH)), [3, 4, 47, 48].includes(frame));
    assert.equal(getClubhouseEntrance(node, "/exterior-panos-v1"), undefined);
    assert.equal(getClubhouseEntrance(node, "/exterior-panos-v2"), undefined);
    assert.equal(getClubhouseEntrance(node, "/other-tour"), undefined);
  }
});

test("the replacement lobby exit links outside without reusing V1 bearings in other rooms", () => {
  for (let frame = 0; frame < 51; frame++) {
    const node = `CLUBHOUSE_PANO_01_F${String(frame).padStart(4, "0")}`;
    const doorway = getWalkthroughDoorway(node, AIRA_CLUBHOUSE_PANO_BASE_PATH);
    assert.equal(Boolean(doorway), frame === 1);
    if (doorway) assert.equal(doorway.href, "/exterior-walkthrough");
    assert.equal(getWalkthroughDoorway(node, AIRA_EXTERIOR_PANO_BASE_PATH), undefined);
    assert.equal(getWalkthroughDoorway(node, "/clubhouse-panos-v1"), undefined);
    assert.equal(getWalkthroughDoorway(node, "/clubhouse-panos-v2"), undefined);
    assert.equal(getWalkthroughDoorway(node, "https://cdn.sthyra.com/RANAV/AIRA/Panos/clubhouse-panos-v1"), undefined);
  }
  assert.equal(getWalkthroughDoorway("Exterior_PANO_Spline_F0047", AIRA_EXTERIOR_PANO_BASE_PATH)?.href, "/clubhouse-walkthrough");
});

test("ground pointer rotates, bounces gently, and remains still for reduced motion", () => {
  const source = new BoxGeometry(1, 2, 1);
  const pointer = createGroundPointer(source, getClubhouseEntrance("Exterior_PANO_Spline_F0047", AIRA_EXTERIOR_PANO_BASE_PATH)!);
  const arrow = pointer.group.getObjectByName("rotating-clubhouse-arrow")!;
  pointer.update(0.9);
  assert(Math.abs(arrow.position.y - 0.15) < 0.0001);
  assert(arrow.rotation.y > 0);
  pointer.update(3, true);
  assert.equal(arrow.rotation.y, 0);
  assert.equal(arrow.position.y, 0.08);
  assert.deepEqual(getGroundPointerMotion(1, true), getGroundPointerMotion(8, true));
  assert(pointer.group.position.y < 0);
  pointer.dispose();
  source.computeBoundingBox();
  assert.equal(source.boundingBox!.max.y, 1, "Shared model geometry was not modified");
  source.dispose();
});
