import { buildSync } from "esbuild";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const project = dirname(dirname(fileURLToPath(import.meta.url)));
const testNames = ["aira-masterplan-config", "master-plan-picking", "master-plan-highlight-rendering"];
const compiledTests = testNames.map(name => join(project, `output/masterplan-tests/${name}.test.mjs`));
// Next normally resolves this marker in the server compiler. Only the test
// bundle aliases it to Next's empty server marker; production stays guarded.
buildSync({
  absWorkingDir: project,
  entryPoints: testNames.map(name => `lib/${name}.test.ts`),
  outdir: join(project, "output/masterplan-tests"),
  outExtension: { ".js": ".mjs" },
  bundle: true,
  platform: "node",
  // Match GLTFLoader's ESM Three instance; mixing require/import breaks instanceof Mesh.
  format: "esm",
  external: ["three"],
  alias: { "server-only": "./node_modules/next/dist/compiled/server-only/empty.js" },
});
const result = spawnSync(process.execPath, ["--test", ...compiledTests], { cwd: project, stdio: "inherit" });
if (result.error) throw result.error;
process.exitCode = result.status ?? 1;
