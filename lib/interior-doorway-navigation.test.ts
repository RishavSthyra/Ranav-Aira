import assert from "node:assert/strict";
import test from "node:test";
import { degToRad, wrapAngleRad } from "./exterior-tour/math";
import { getDoorwayForwardHalfWidthDegrees, getDoorwayForwardLink, getDoorwayArrivalView,
  type InteriorDoorwayLink, type InteriorDoorwayNavigation } from "./interior-doorway-navigation";

const link = (toId: string, yawDegrees: number, halfWidthDegrees = 8): InteriorDoorwayLink => ({
  fromId: "room", toId, yawDegrees, halfWidthDegrees, arrivalYawDegrees: 80,
});
const navigation = (...links: InteriorDoorwayLink[]): InteriorDoorwayNavigation => ({
  links, defaultViews: {}, maxPitchDegrees: 45, turnStepDegrees: 15,
});
const at = (nav: InteriorDoorwayNavigation, yaw: number, pitch = 0) =>
  getDoorwayForwardLink(nav, "room", { yaw: degToRad(yaw), pitch: degToRad(pitch) });

test("a narrow opening accepts a natural forward sector rather than a single precise angle", () => {
  const nav = navigation(link("kitchen", -13));
  assert.equal(getDoorwayForwardHalfWidthDegrees(nav.links[0]), 28);
  for (const yaw of [-41, -40, -28, -13, 0, 14, 15]) assert.equal(at(nav, yaw)?.toId, "kitchen");
  assert.equal(at(nav, 15.1), null);
  assert.equal(at(nav, -41.1), null);
  for (const yaw of [60, 90, 180, -90]) assert.equal(at(nav, yaw), null);
  assert.equal(getDoorwayForwardHalfWidthDegrees(link("open-aisle", 0, 18)), 34);
  assert.equal(getDoorwayForwardHalfWidthDegrees(link("wide-exit", 0, 20)), 36);
  assert.equal(getDoorwayForwardHalfWidthDegrees(link("badly-wide", 0, 180)), 36);
});

test("nearby kitchen/bedroom and bathroom/bedroom openings select the closest intended doorway", () => {
  const nav = navigation(link("kitchen", -13), link("master-bedroom", 43), link("dining", 87, 16));
  for (const yaw of [-40, -13, 0, 14]) assert.equal(at(nav, yaw)?.toId, "kitchen");
  for (const yaw of [16, 30, 43, 60]) assert.equal(at(nav, yaw)?.toId, "master-bedroom");
  for (const yaw of [70, 87, 110]) assert.equal(at(nav, yaw)?.toId, "dining");
  const corridor = navigation(link("bathroom", -24, 10), link("bedroom-3", 3));
  assert.equal(at(corridor, -40)?.toId, "bathroom");
  assert.equal(at(corridor, -12)?.toId, "bathroom");
  assert.equal(at(corridor, -9)?.toId, "bedroom-3");
  assert.equal(at(corridor, 20)?.toId, "bedroom-3");
  assert.equal(at(corridor, 90), null);
});

test("a wider, farther doorway cannot steal a click just outside the nearer doorway's window", () => {
  const nav = navigation(link("near", 0, 8), link("far", 60, 20));
  assert.equal(at(nav, 29), null, "Do not fall back to the farther but wider door at 60 degrees");
  const tie = navigation(link("a", -20), link("b", 20));
  assert.equal(at(tie, 0)?.toId, at({ ...tie, links: [...tie.links].reverse() }, 0)?.toId,
    "Equivalent view directions must not depend on link order");
});

test("normal head tilt is allowed, but floor/ceiling, missing rooms and invalid inputs fail closed", () => {
  const nav = navigation(link("next", 0));
  for (const pitch of [-45, -40, 0, 40, 45]) assert.equal(at(nav, 0, pitch)?.toId, "next");
  for (const pitch of [-90, -60, -45.1, 45.1, 60, 90, NaN, Infinity]) assert.equal(at(nav, 0, pitch), null);
  for (const yaw of [NaN, Infinity, -Infinity]) assert.equal(at(nav, yaw), null);
  assert.equal(getDoorwayForwardLink(nav, "other-room", { yaw: 0, pitch: 0 }), null);
  assert.equal(at(navigation(), 0), null);
});

test("equivalent headings across the panorama seam keep the same target and arrival view", () => {
  const nav = navigation(link("next", 179));
  for (const yaw of [179, -181, 539, -179, 181]) assert.equal(at(nav, yaw)?.toId, "next");
  assert.equal(at(nav, -90), null);
  const view = { yaw: degToRad(-161), pitch: degToRad(-12) };
  const arrived = getDoorwayArrivalView(nav, "room", "next", view);
  assert(Math.abs(wrapAngleRad(arrived.yaw - degToRad(100))) < 1e-8);
  assert.equal(arrived.pitch, view.pitch);
});
