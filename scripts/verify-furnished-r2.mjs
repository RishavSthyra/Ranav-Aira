import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";

// Read-only audit: never upload, modify or remove local/remote objects.
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
for (const id of ["3-5bhk", "4bhk"]) {
  const prefix = `TULA/Panos/interior-furnished-${id}-v1/`;
  const result = spawnSync("aws", ["s3api", "list-objects-v2", "--bucket", "sthyra-assets",
    "--prefix", prefix, "--endpoint-url", "https://2fe8b97f277d6ada48a33be5db19daa7.r2.cloudflarestorage.com",
    "--region", "auto", "--output", "json", "--no-cli-pager"], { encoding: "utf8", maxBuffer: 20_000_000 });
  if (result.error) throw result.error;
  if (result.status !== 0) throw new Error(result.stderr || `AWS exited ${result.status}`);
  const objects = JSON.parse(result.stdout).Contents ?? [];
  const remote = new Map(objects.map(object => [object.Key, object]));
  const base = path.join(root, "public", `interior-furnished-${id}-v1`);
  let files = 0, bytes = 0;
  const problems = [];
  function walk(dir) {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const file = path.join(dir, entry.name);
      if (entry.isDirectory()) { walk(file); continue; }
      const key = prefix + path.relative(base, file).split(path.sep).join("/");
      const data = fs.readFileSync(file);
      files++; bytes += data.length;
      const object = remote.get(key);
      const etag = object?.ETag?.replaceAll('"', "");
      if (!object || object.Size !== data.length || etag !== createHash("md5").update(data).digest("hex")) {
        problems.push(key);
      }
    }
  }
  walk(base);
  console.log(JSON.stringify({ id, localFiles: files, remoteFiles: objects.length, bytes,
    missingOrDifferent: problems.length, examples: problems.slice(0, 5) }));
  if (problems.length) process.exitCode = 1;
}
