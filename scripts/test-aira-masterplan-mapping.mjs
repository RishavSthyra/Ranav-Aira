import { buildSync } from "esbuild";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const project = dirname(dirname(fileURLToPath(import.meta.url)));
const compiledTest = join(project, "output/aira-masterplan-config.test.cjs");
// Next normally resolves this marker in the server compiler. Only the test
// bundle aliases it to Next's empty server marker; production stays guarded.
buildSync({
  absWorkingDir: project,
  entryPoints: ["lib/aira-masterplan-config.test.ts"],
  outfile: compiledTest,
  bundle: true,
  platform: "node",
  format: "cjs",
  external: ["three"],
  alias: { "server-only": "./node_modules/next/dist/compiled/server-only/empty.js" },
});
const result = spawnSync(process.execPath, ["--test", compiledTest], { cwd: project, stdio: "inherit" });
if (result.error) throw result.error;
process.exitCode = result.status ?? 1;
