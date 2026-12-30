import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync, statSync } from "node:fs";
import { AIRA_EXTERIOR_POIS, AIRA_EXTERIOR_CAMERA_POINTS, AIRA_SITE_PLAN, projectAiraExteriorPosition } from "../../data/airaExteriorMinimap";
import { airaExteriorNodes, airaExteriorScenes } from "../../data/airaExteriorTour";

test("AIRA POIs have unique IDs, in-image anchors and real exterior destinations", () => {
  assert.equal(new Set(AIRA_EXTERIOR_POIS.map(p => p.id)).size, AIRA_EXTERIOR_POIS.length);
  for (const poi of AIRA_EXTERIOR_POIS) {
    assert(poi.point[0] > 0 && poi.point[0] < AIRA_SITE_PLAN.referenceWidth);
    assert(poi.point[1] > 0 && poi.point[1] < AIRA_SITE_PLAN.referenceHeight);
    assert(airaExteriorNodes.some(n => n.frame === poi.frame));
    assert(Number.isFinite(poi.yaw) && Number.isFinite(poi.pitch));
  }
});
test("pergola POI opens new frame 5 at its reviewed starting view", () => {
  const poi = AIRA_EXTERIOR_POIS.find(p => p.id === "pergola")!;
  assert.equal(poi.frame, 5);
  assert.equal(poi.yaw, -38.2052);
  assert.equal(poi.pitch, -6.4155);
  assert.equal(airaExteriorNodes.find(n => n.frame === poi.frame)?.id, "Exterior_PANO_Spline_F0005");
});

test("clubhouse and ramp POIs face the openings, not a nearby wall", () => {
  for (const [id, frame, yaw] of [['clubhouse', 2, 80], ['basement-entry', 20, -150], ['basement-exit', 22, -145]] as const) {
    const poi = AIRA_EXTERIOR_POIS.find(p => p.id === id)!;
    assert.equal(poi.frame, frame); assert.equal(poi.yaw, yaw);
  }
});
test("all 28 live exterior positions remain on the supplied site image", () => {
  assert.equal(AIRA_EXTERIOR_CAMERA_POINTS.length, airaExteriorNodes.length);
  for (const node of airaExteriorNodes) {
    const point = projectAiraExteriorPosition(node);
    assert(point.x > 0 && point.x < 1 && point.y > 0 && point.y < 1);
    assert.deepEqual(point, { x: AIRA_EXTERIOR_CAMERA_POINTS[node.frame!][0] / AIRA_SITE_PLAN.referenceWidth,
      y: AIRA_EXTERIOR_CAMERA_POINTS[node.frame!][1] / AIRA_SITE_PLAN.referenceHeight });
  }
});
test("return visits agree and camera locations are distinct from amenity centres", () => {
  for (const [a,b] of [[0,27]]) {
    assert.deepEqual(projectAiraExteriorPosition(airaExteriorNodes[a]), projectAiraExteriorPosition(airaExteriorNodes[b]));
  }
  const court = projectAiraExteriorPosition(airaExteriorNodes[8]);
  assert(court.x * 1600 < 1000, "court view must not drift into the garden east of the court");
  assert.notDeepEqual(AIRA_EXTERIOR_CAMERA_POINTS[2], AIRA_EXTERIOR_POIS.find(p=>p.id==='clubhouse')!.point);
});
test("every new exterior stop has current location copy", () => {
  assert.equal(airaExteriorScenes[10].name, "Clubhouse walkway");
  assert.equal(airaExteriorScenes[15].name, "Children’s play area");
  for(const scene of airaExteriorScenes) {
    assert(!/^Scene \d/.test(scene.name));
    assert(!scene.description.includes("garden villa landscape"));
  }
});
test("optimized artwork exists and clubhouse minimap stays disabled", () => {
  for (const url of [AIRA_SITE_PLAN.image, AIRA_SITE_PLAN.thumbnail]) assert(statSync(`public${url}`).size > 0);
  assert.match(readFileSync("app/clubhouse-walkthrough/page.tsx", "utf8"), /showMinimap=\{false\}/);
});
