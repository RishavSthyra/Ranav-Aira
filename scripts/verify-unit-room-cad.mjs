import fs from "node:fs/promises";
import path from "node:path";
import assert from "node:assert/strict";
import crypto from "node:crypto";

const [auditRoot, sourceRoot] = process.argv.slice(2);
if (!auditRoot || !sourceRoot) throw new Error("Usage: node scripts/verify-unit-room-cad.mjs <DWG audit folder> <original CAD folder>");
const audit = JSON.parse(await fs.readFile("data/unit-room-dimensions.audit.json", "utf8"));
let checked = 0;
for (const source of audit.sources) {
  const bytes = await fs.readFile(path.join(sourceRoot, source.filename));
  assert.equal(crypto.createHash("sha256").update(bytes).digest("hex"), source.sha256);
  const file = source.id === "tower" ? "tower" : "d-tower";
  const database = JSON.parse(await fs.readFile(path.join(auditRoot, file, "database.json"), "utf8"));
  for (const layout of Object.values(audit.roomLayouts).filter((layout) => layout.sourceFile === source.filename)) {
    const block = database.tables.BLOCK_RECORD.entries.find((block) => block.name === layout.cadBlock);
    assert(block);
    for (const room of layout.rooms) {
      const entity = block.entities.find((entity) => entity.handle === room.cadHandle);
      assert(entity, `${layout.cadBlock}/${room.cadHandle}`);
      const numericAnnotation = entity.text.replace(/\\[fF][^;]*;/g, "").replace(/[{}]/g, "");
      const matches = [...numericAnnotation.matchAll(/(\d+(?:\.\d+)?)\s*[Xx]\s*(\d+(?:\.\d+)?)/g)];
      assert(matches.some((match) => match[1] === room.metres[0] && match[2] === room.metres[1]), `Measurement mismatch ${layout.cadBlock}/${room.cadHandle}`);
      checked++;
    }
  }
  for (const layout of Object.values(audit.balconyLayouts).filter((layout) => layout.sourceFile === source.filename)) {
    const block = database.tables.BLOCK_RECORD.entries.find((block) => block.name === layout.cadBlock);
    assert(block);
    for (const balcony of layout.balconies) for (const section of balcony.sections) {
      const entity = block.entities.find((entity) => entity.handle === section.cadHandle);
      assert(entity);
      assert(new RegExp(`(?:^|[^0-9.])${section.widthMetres.replaceAll(".", "\\.")}\\s*M\\s+WIDE`).test(entity.text));
      checked++;
    }
  }
}
console.log(`Verified ${checked} room/width annotations against original DWG entities and source file hashes.`);

// Image reuse must match actual geometry references and orientation, not just
// equal room labels or dimensions. These are the source INSERTs in the DWG.
const tower = JSON.parse(await fs.readFile(path.join(auditRoot, "tower/database.json"), "utf8"));
const blocks = tower.tables.BLOCK_RECORD.entries;
function insert(handle) {
  const entry = blocks.flatMap((block) => block.entities).find((entity) => entity.handle === handle);
  assert(entry?.type === "INSERT", `Missing CAD INSERT ${handle}`);
  return entry;
}
function samePlacementShape(source, target) {
  assert.equal(source.name, target.name, "Shared layouts must reference the same complete geometry block");
  for (const property of ["rotation", "xScale", "yScale", "zScale"]) assert.equal(source[property], target[property]);
  return { x: target.insertionPoint.x - source.insertionPoint.x, y: target.insertionPoint.y - source.insertionPoint.y };
}
samePlacementShape(insert("1E35D8"), insert("B035D"));
const roomOffset = samePlacementShape(insert("B035F"), insert("B0360"));
const balconyOffset = samePlacementShape(insert("B03FE"), insert("B03FF"));
assert(Math.abs(roomOffset.x - balconyOffset.x) < 0.001);
assert(Math.abs(roomOffset.y - balconyOffset.y) < 0.001);
const manifest = JSON.parse(await fs.readFile("data/unit-plan-assets.json", "utf8"));
assert.deepEqual(manifest.sharedVariants.map(({ tower, flat, floorRange, uses }) => ({ tower, flat, floorRange, uses })), [
  { tower: "A", flat: "05", floorRange: "First", uses: { tower: "A", flat: "05", floorRange: "Ground" } },
  { tower: "B", flat: "05", floorRange: "First+Odd", uses: { tower: "A", flat: "04", floorRange: "First+Odd" } },
]);
console.log("Verified shared image geometry/orientation: A-105 -> A-G05; B-05 odd -> A-04 odd.");
