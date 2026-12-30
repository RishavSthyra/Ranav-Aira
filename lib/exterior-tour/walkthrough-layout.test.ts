import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { isAiraPanoWalkthroughPath } from "../site-navigation";

test("clubhouse and exterior share top navigation instead of an overlapping side rail", () => {
  for (const route of ["/exterior-walkthrough", "/exterior-tour", "/exterios-walkthrough", "/clubhouse-walkthrough"]) {
    assert(isAiraPanoWalkthroughPath(route));
  }
  for (const route of ["/", "/project-overview", "/master-plan", "/area-map", "/walkthrough"]) {
    assert(!isAiraPanoWalkthroughPath(route), `${route} retains its own existing navigation`);
  }
  const chrome = readFileSync("components/RouteChrome.tsx", "utf8");
  assert.match(chrome, /const useTopNavigation = isAiraPanoWalkthroughPath\(pathname\)/);
  assert.match(chrome, /!useTopNavigation \? <SiteNavigation/);
  assert.match(chrome, /mergeRouteLinks=\{useTopNavigation\}/);
});

test("clubhouse uses the same horizontal bottom arrows and excludes the old trail player", () => {
  const component = readFileSync("components/tour/ExteriorPanoWalkthrough.tsx", "utf8");
  assert.match(component, /const useExteriorLayout = isAiraExterior \|\| tourVariant === "clubhouse"/);
  assert.match(component, /useExteriorLayout \? "lg:bottom-\[max\(1rem,env\(safe-area-inset-bottom\)\)\] lg:left-1\/2/);
  assert.match(component, /useExteriorLayout \? "lg:flex-row"/);
  assert.match(component, /!useExteriorLayout \? <div className="pointer-events-none absolute inset-x-0 bottom-\[92px\]/);
  assert.match(component, /if \(\s*useExteriorLayout \|\|\s*!isTrailPlaying/, "No hidden autoplay loop on the simplified tours");
  for (const label of ["Move forward", "Move left", "Move right", "Move back"]) {
    assert(component.includes(`label="${label}"`));
  }
});

test("the clubhouse retains its own panoramas, exits and navigation rather than exterior-only shortcuts", () => {
  const page = readFileSync("app/clubhouse-walkthrough/page.tsx", "utf8");
  assert.match(page, /nodes=\{airaClubhouseNodes\} cdnBaseUrl=\{AIRA_CLUBHOUSE_PANO_BASE_PATH\}/);
  assert.match(page, /showMinimap=\{false\}.*tourVariant="clubhouse"/);
  const component = readFileSync("components/tour/ExteriorPanoWalkthrough.tsx", "utf8");
  assert.match(component, /const exteriorJumpHotspots = useMemo\(\(\) => isAiraExterior/);
  assert.match(component, /useExteriorGroundPointer\(viewerRef, activeNodeId/);
  assert.match(component, /tourVariant === "clubhouse" \? "\/clubhouse-walkthrough" : "\/exterior-walkthrough"/);
});
