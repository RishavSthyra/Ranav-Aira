import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { buildSync } from "esbuild";
import source from "../data/Interior Kitchen and Foyer_Pano_pano_walkthrough_data.json";
import { INTERIOR_PANO_CONFIG } from "./legacy-interior-config";

test("legacy navigation defaults import without image loaders and preserve exported camera data", () => {
  assert.deepEqual(INTERIOR_PANO_CONFIG.furnishedNodes, source.filter(node => node.id !== "spline_pano_02_F0015"));
  assert.equal(INTERIOR_PANO_CONFIG.furnishedInitialNodeId, "spline_pano_03_F0018");
  assert.equal(INTERIOR_PANO_CONFIG.bareShellNodes.length, INTERIOR_PANO_CONFIG.furnishedNodes.length);
});

test("shared server configuration bundles without importing interior viewer modules or local assets", () => {
  const result = buildSync({
    entryPoints: ["lib/developer-config.ts"],
    bundle: true,
    write: false,
    metafile: true,
    packages: "external",
    platform: "node",
    format: "cjs",
  });
  const dependencies = Object.keys(result.metafile!.inputs);
  assert(dependencies.includes("lib/legacy-interior-config.ts"));
  assert(!dependencies.some(file => file.startsWith("components/tour/")), "Server defaults stay independent of tour UI");
  assert(!dependencies.some(file => file.startsWith("assets/")), "No local artwork is needed to compile server defaults");
});

test("interior viewers only render explicitly supplied minimaps, without the retired bitmap fallback", () => {
  const viewer = readFileSync("components/tour/InteriorPanoWalkthrough.tsx", "utf8");
  const route = readFileSync("components/tour/UnitInteriorWalkthroughPage.tsx", "utf8");
  assert.doesNotMatch(viewer + route, /KITCHEN_FOYER_MINIMAP|tula-interior-minimap/);
  assert.match(viewer, /if \(!minimap\) return \[\];/);
  assert.equal(viewer.match(/showFloorPlan && minimap && minimapImage/g)?.length, 2);
  assert.match(route, /minimap=\{unitPanos\.minimap\}/, "Registered unit floor plans are preserved");
  assert.match(route, /furnishedMinimap=\{useOriginalFurnished \? null : unitPanos\.furnishedMinimap\}/,
    "Never show a bare-shell plan as a replacement for the retired furnished artwork");
});
