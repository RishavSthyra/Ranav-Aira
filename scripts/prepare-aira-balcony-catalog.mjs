import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";

// Read the index as data only. Preserve identifiers (including zero-padded cameras).
function readCsv(text) {
  const rows = []; let row = [], field = "", quoted = false;
  for (let index = 0; index < text.length; index++) {
    const char = text[index];
    if (char === '"') {
      if (quoted && text[index + 1] === '"') { field += '"'; index++; }
      else quoted = !quoted;
    } else if (!quoted && (char === "," || char === "\n")) {
      row.push(field.replace(/\r$/, "")); field = "";
      if (char === "\n") { if (row.some(Boolean)) rows.push(row); row = []; }
    } else field += char;
  }
  assert(!quoted, "Unclosed quoted CSV field");
  if (field || row.length) { row.push(field.replace(/\r$/, "")); rows.push(row); }
  const headers = rows.shift().map(value => value.replace(/^\uFEFF/, ""));
  return rows.map(values => {
    assert.equal(values.length, headers.length, "Inconsistent CSV columns");
    return Object.fromEntries(headers.map((header, index) => [header, values[index]]));
  });
}

const sourcePath = process.argv[2] ?? "data/aira-balcony-camera-index.csv";
const source = await fs.readFile(sourcePath);
const rows = readCsv(source.toString("utf8"));
const names = new Set();
const panoramas = [];
for (const row of rows) {
  assert(/^(?:[1-9]|1[0-2])0[1-5]$/.test(row.unit), `Invalid unit ${row.unit}`);
  const match = /^AIRA_F(\d{2})_UNIT(\d+)_(LEFT-ENTRY|LEFT|RIGHT|BACK|ENTRY)_CAM(\d{3})_360\.png$/.exec(row.unit_filename);
  assert(match, `Unexpected source name ${row.unit_filename}`);
  const floor = Number(row.floor), camera = row.camera;
  assert.equal(match[2], row.unit); assert.equal(Number(match[1]), floor);
  assert.equal(Math.floor(Number(row.unit) / 100), floor);
  assert.equal(match[3], row.direction); assert.equal(match[4], camera);
  const slot = (Number(camera) - floor) / 12;
  assert(Number.isInteger(slot) && slot >= 0 && slot < 16, `Invalid camera slot ${camera}`);
  assert(!names.has(row.unit_filename), `Duplicate panorama ${row.unit_filename}`);
  names.add(row.unit_filename);
  await fs.access(path.join("final-189-panoramas", row.unit_filename));
  panoramas.push({ unit: row.unit, floor, direction: row.direction, camera, slot,
    file: row.unit_filename, panoId: path.parse(row.unit_filename).name,
    finalFilename: row.final, originalFilename: row.original });
}
const supplied = (await fs.readdir("final-189-panoramas")).filter(file => /\.png$/i.test(file));
assert.equal(rows.length, 189); assert.equal(new Set(rows.map(row => row.unit)).size, 60);
assert.deepEqual([...names].sort(), supplied.sort(), "Every supplied panorama must appear once in the index");
const manifest = { version: 1,
  source: { file: "aira-balcony-camera-index.csv", sha256: createHash("sha256").update(source).digest("hex"),
    mapping: "Exact user camera-index unit assignments; manual plan registration is separate from camera identity. Multiple indexed camera views can share one balcony. No missing camera is reconstructed." },
  panoramas };
await fs.writeFile("data/aira-balcony-panos.json", JSON.stringify(manifest, null, 2) + "\n");
if (path.resolve(sourcePath) !== path.resolve("data/aira-balcony-camera-index.csv"))
  await fs.copyFile(sourcePath, "data/aira-balcony-camera-index.csv");
console.log(JSON.stringify({ views: panoramas.length, units: 60, csvSha256: manifest.source.sha256 }));
