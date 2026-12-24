import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { shouldShowExteriorPanoDevTool } from "./developer-tools";

test("pano calibration tools stay disabled in every environment", () => {
  assert.equal(shouldShowExteriorPanoDevTool(), false);
  const source = readFileSync("lib/exterior-tour/developer-tools.ts", "utf8");
  assert.doesNotMatch(source, /process\.env|localStorage|URLSearchParams/);
});

test("the exterior component gates both debug overlays and live updates behind the disabled policy", () => {
  const source = readFileSync("components/tour/ExteriorPanoWalkthrough.tsx", "utf8");
  assert.match(source, /shouldShowExteriorPanoDevTool\(\)/);
  assert.doesNotMatch(source, /NEXT_PUBLIC_EXTERIOR_PANO_DEV_TOOL|EXTERIOR_PANO_DEV_TOOL_ENABLED/);
  assert.equal(source.match(/\{exteriorPanoDevToolEnabled \? \(/g)?.length, 2, "Both debug overlays use the same disabled gate");
  assert.match(source, /if \(!exteriorPanoDevToolEnabled \|\| debugViewTimer !== null\) return;/);
  assert.match(source, /if \(!exteriorPanoDevToolEnabled \|\| !activeNode\)/);
  assert.match(source, /tourVariant = "exterior"/);
  assert.match(readFileSync("app/clubhouse-walkthrough/page.tsx", "utf8"), /tourVariant="clubhouse"/);
});
