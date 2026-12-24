import "server-only";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { cache } from "react";
import manifest from "@/data/interior-bareshell-48-plans-v2/manifest.json";
import { buildUnitInteriorPanoData, type UnitInteriorPlanData } from "@/lib/unit-interior-pano-data";

// Only the selected plan's 20 nodes are sent to the browser. Its v2 media
// resolves to versioned local-public tiles; furnished CDN media is unchanged.
export const loadUnitInteriorPanos = cache(async (planId: string) => {
  const record = manifest.plans.find((plan) => plan.planId === planId);
  if (!record) throw new Error(`Unknown interior plan: ${planId}`);
  const file = path.join(process.cwd(), "data/interior-bareshell-48-plans-v2", record.manifest);
  const data = JSON.parse(await readFile(file, "utf8")) as UnitInteriorPlanData;
  return buildUnitInteriorPanoData(record, data);
});
