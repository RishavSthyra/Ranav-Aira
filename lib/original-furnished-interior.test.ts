import assert from "node:assert/strict";
import test from "node:test";
import fs from "node:fs";
import path from "node:path";
import originalNodes from "@/data/Interior Kitchen and Foyer_Pano_pano_walkthrough_data.json";
import { getMappedApartments } from "./floor-plan-mapping";
import { resolveUnitInteriorTour } from "./unit-interior-tours";
import { buildUnitInteriorPanoData } from "./unit-interior-pano-data";
import { withOriginalFurnishedInterior, ORIGINAL_FURNISHED_ENTRANCE_NODE_ID } from "./furnished-interior-panos";
import type { InteriorDeveloperConfig } from "@/types/developer-config";

test("all 3 BHK units share original furnishing without changing any bare-shell plan", () => {
  const original: InteriorDeveloperConfig = {
    furnishedPanoBasePath: "TULA/Panos/interior-kitchen-foyer-v1/",
    bareShellPanoBasePath: "TULA/Panos/interior-kitchen-foyer-bare-shell-v1/",
    balconyPanoBasePath: "TULA/Panos/interior-balcony-v2/",
    furnishedNodes: originalNodes, bareShellNodes: [], balconyNodes: [],
    furnishedInitialNodeId: originalNodes[0].id,
  };
  const counts = { shared: 0, exactBareShell: 0, originalPair: 0, bareOnly: 0 };
  for(const apartment of getMappedApartments()) {
    const tour = resolveUnitInteriorTour({ tower: apartment.tower, floor: apartment.floor, flatNumber: apartment.flat })!;
    if(apartment.bhk === 2) { assert.equal(tour.furnishedTour,null); counts.bareOnly++; }
    if(apartment.bhk !== 3) continue;
    assert.equal(tour.furnishedTour,"3bhk",apartment.unitLabel);
    counts.shared++;
    if(tour.kind === "existing-furnished-and-bare-shell") { counts.originalPair++; continue; }
    const data = JSON.parse(fs.readFileSync(path.join("data/interior-bareshell-48-plans-v2",tour.plan.manifest),"utf8"));
    const bare = buildUnitInteriorPanoData(tour.plan,data);
    const combined = withOriginalFurnishedInterior(bare,original);
    assert.deepEqual(combined.config.furnishedNodes,original.furnishedNodes);
    assert.equal(combined.config.furnishedInitialNodeId, ORIGINAL_FURNISHED_ENTRANCE_NODE_ID);
    assert(original.furnishedNodes.some(node => node.id === ORIGINAL_FURNISHED_ENTRANCE_NODE_ID));
    assert.equal(combined.config.furnishedPanoBasePath,original.furnishedPanoBasePath);
    assert.deepEqual(combined.config.bareShellNodes,bare.config.bareShellNodes);
    assert.equal(combined.config.bareShellPanoBasePath,bare.config.bareShellPanoBasePath);
    assert.equal(combined.config.bareShellInitialNodeId,bare.config.bareShellInitialNodeId);
    assert.deepEqual(combined.minimap,bare.minimap);
    assert.deepEqual(combined.additionalNavigationPairs,bare.additionalNavigationPairs);
    counts.exactBareShell++;
  }
  assert.equal(counts.shared,176);
  assert.equal(counts.exactBareShell,176);
  assert.equal(counts.originalPair,0);
  assert.equal(counts.bareOnly,8);
  console.log("Original furnished mapping:",counts);
});
