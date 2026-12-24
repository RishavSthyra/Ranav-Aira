import fs from "node:fs/promises";
import path from "node:path";
import { pathToFileURL } from "node:url";

// Inspect the original DWG database without modifying any source drawing.
// Install @mlightcad/libredwg-web in a separate temporary runtime first.
const [runtime, input, output] = process.argv.slice(2);
if (!runtime || !input || !output) throw new Error("Usage: node scripts/audit-unit-plan-dwgs.mjs <temporary runtime> <DWG> <output folder>");
const packageRoot = path.join(runtime, "node_modules/@mlightcad/libredwg-web");
const { LibreDwg, Dwg_File_Type } = await import(pathToFileURL(path.join(packageRoot, "dist/libredwg-web.js")).href);
const reader = await LibreDwg.create(path.join(packageRoot, "wasm/").replaceAll("\\", "/"));
const bytes = await fs.readFile(input);
const pointer = reader.dwg_read_data(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength), Dwg_File_Type.DWG);
if (!pointer) throw new Error(`Cannot decode DWG: ${input}`);
const { database, stats } = reader.convertEx(pointer);
reader.dwg_free(pointer);
await fs.mkdir(output, { recursive: true });
await fs.writeFile(path.join(output, "database.json"), JSON.stringify(database));
await fs.writeFile(path.join(output, "conversion-stats.json"), JSON.stringify(stats, null, 2));
const counts = {};
for (const entity of database.entities) counts[entity.type] = (counts[entity.type] ?? 0) + 1;
console.log(JSON.stringify({ source: input, modelSpaceEntities: database.entities.length, types: counts, stats }, null, 2));
console.log(JSON.stringify(database.entities.filter((entity) => /TEXT|DIMENSION|INSERT|ATTRIB/.test(entity.type)).slice(0, 8), null, 2));
