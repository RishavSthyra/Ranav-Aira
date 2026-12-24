import assert from "node:assert/strict";
import test from "node:test";
import source from "../data/Interior Kitchen and Foyer_Pano_pano_walkthrough_data.json";
import { buildExteriorTourGraph } from "./exterior-tour/nodes";
import { getNavigationPairKey, getNavigationYawOverride, getViewRelativeNavigationTargets } from "./interior-navigation";
import { getInteriorNavigationYawOverrides } from "./legacy-interior-navigation";

test("legacy bare-shell kitchen utility can be entered and exited by doorway-facing arrows", async () => {
  const config = await import("../components/tour/interior-pano-config");
  const graph = buildExteriorTourGraph(source.filter(node => node.id !== "spline_pano_02_F0015"));
  const blocked = new Set(config.KITCHEN_FOYER_BLOCKED_NAVIGATION_PAIRS.map(([a, b]) => getNavigationPairKey(a, b)));
  const original = config.KITCHEN_FOYER_NAVIGATION_YAW_OVERRIDES;
  const fixed = getInteriorNavigationYawOverrides(true, original);
  const kitchen = "spline_pano_05_F0024", utility = "spline_pano_04_F0023";
  const targets = (id: string, yaw: number, overrides = fixed) => getViewRelativeNavigationTargets(
    graph, graph.byId[id], yaw, true, blocked, config.KITCHEN_FOYER_ADDITIONAL_NAVIGATION_PAIRS, overrides,
  );
  for (let degrees = 0; degrees < 360; degrees++) {
    assert(!Object.values(targets(kitchen, degrees * Math.PI / 180, original)).some(choice => choice.node?.id === utility),
      "Regression fixture must reproduce the formerly unreachable utility");
  }
  assert.equal(targets(kitchen, 0).right.node?.id, utility);
  assert.equal(targets(utility, 0).forward.node?.id, kitchen);
});

test("furnished overrides are unchanged and explicit caller bearings retain priority", () => {
  const configured = [["spline_pano_05_F0024", "spline_pano_04_F0023", 45]] as const;
  assert.equal(getInteriorNavigationYawOverrides(false, configured), configured);
  assert.equal(getNavigationYawOverride(getInteriorNavigationYawOverrides(true, configured), configured[0][0], configured[0][1]), Math.PI / 4);
  const fixed = getInteriorNavigationYawOverrides(true, []);
  assert.equal(fixed.length, 2);
  assert.equal(getNavigationYawOverride(fixed, "unit-pano-1", "unit-pano-2"), undefined);
});
