import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { applyUnitPlanUpdates, type UnitPlanManifest } from "./unit-plan-updates";

async function main() {
  const manifestPath = "data/unit-plan-assets.json";
  const manifest = JSON.parse(await readFile(manifestPath, "utf8")) as UnitPlanManifest;
  await applyUnitPlanUpdates(manifest, path.resolve(process.argv[2] ?? "C:/Users/HP/Downloads"));
  await writeFile(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`);
}
main().catch((error) => { console.error(error); process.exitCode = 1; });
