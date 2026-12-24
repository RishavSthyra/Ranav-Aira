import fs from "node:fs/promises";
import path from "node:path";
import crypto from "node:crypto";

// Rebuild room data from original DWG TEXT/MTEXT entities, never image OCR.
// First run audit-unit-plan-dwgs.mjs for the main and D-tower drawings.
const [auditRoot, sourceRoot] = process.argv.slice(2);
if (!auditRoot || !sourceRoot) throw new Error("Usage: node scripts/reconcile-unit-room-dimensions.mjs <DWG audit folder> <original CAD folder>");
const files = {
  tower: "3.SITE & TOWER TENDER 04-05-26 - Copy.dwg",
  d: "D_TowerFLoorPlans.dwg",
};
const databases = {
  tower: JSON.parse(await fs.readFile(path.join(auditRoot, "tower/database.json"), "utf8")),
  d: JSON.parse(await fs.readFile(path.join(auditRoot, "d-tower/database.json"), "utf8")),
};
const mappingPath = "data/floor_plan_mapping.json";
const mapping = JSON.parse(await fs.readFile(mappingPath, "utf8"));

function clean(text) {
  return text.replace(/\\P/g, "\n").replace(/\\p[^;]*;/g, "").replace(/\\[fF][^;]*;/g, "").replace(/\\[A-Za-z][^;\n{}]*;/g, "").replace(/\\[LlOoKk]/g, "").replace(/[{}]/g, "").replace(/\s*\n\s*/g, "\n").trim();
}
function block(file, name) {
  const result = databases[file].tables.BLOCK_RECORD.entries.find((entry) => entry.name === name);
  if (!result) throw new Error(`Missing ${file} CAD block: ${name}`);
  return result;
}

const roomBlocks = {
  a4: ["tower", "4bhk +text"],
  a3: ["tower", "AWET"],
  a3a: ["tower", "3bhk-ty1a-full"],
  study3: ["tower", "3.5bhk-ty1-full"],
  two: ["tower", "2bhk+text-ta-c-d"],
  b2: ["tower", "2BHK TB"],
  b3: ["tower", "asrwRR"],
  b6: ["tower", "AETwtwer"],
  cStudy3: ["tower", "TC-Flat no 3"],
  c4: ["tower", "4bhk TC"],
  upper3: ["tower", "3bhk-ty4-full-tabc"],
  dStudy3: ["d", "td-3.5bhk-full"],
  d3: ["d", "3bhk-ty1-td"],
  d4: ["d", "4bhk-td-text"],
  d2: ["d", "2BHK-TD"],
  dUpper3: ["d", "3BHK-TY4-TD"],
};

// Each nested array is ONE physical balcony. Multiple CAD width callouts on
// its connected outline are section widths, not extra balconies.
const balconyBlocks = {
  a4Even: ["tower", "text + bal even 4bhk", [["A6E84", "A6E86"], ["A6E88"], ["A6E8A"]]],
  a4Odd: ["tower", "text+bal-odd-4bhk", [["A6F45", "A6F47"], ["A6F49"], ["A6F53"]]],
  threeEven: ["tower", "3bhkty-1-bal-full-even", [["AFC9C", "AFC9F"], ["AFC9B"]]],
  threeOdd: ["tower", "3bhk-ty1-odd-bal-full", [["AFD51", "AFD53"], ["AFD55"]]],
  studyEven: ["tower", "3.5njk-full-bal-even", [["B04B3", "B04B5"], ["B04AD"]]],
  studyOdd: ["tower", "3.5bhk-bal-full-tabc", [["B03F0", "B03F1"], ["B03F2"]]],
  two: ["tower", "2bhk+text-ta-c-d", [["A7A42"], ["A7A44"]]],
  b2: ["tower", "2BHK TB", [["837E6"], ["837ED"]]],
  b3Even: ["tower", "wty", [["66C45", "66C47"], ["66C5A"]]],
  b3Odd: ["tower", "3bhkty2-bal-odd", [["970FD", "970FF"], ["97101"]]],
  b6Even: ["tower", "3bhkty3-bal-even", [["E71AB", "E71AD"], ["984E3"]]],
  b6Odd: ["tower", "wt", [["E71F4", "E71F6"], ["67231"]]],
  c4Even: ["tower", "dzg", [["67683", "865D1"], ["67685"], ["67686"]]],
  c4Odd: ["tower", "4bhkty2-odd-bal", [["99646", "99648"], ["9964B"], ["99679"]]],
  upperEven: ["tower", "3bhk-ty4-bal-tabc-even", [["B1883", "B1885"], ["B187E"]]],
  upperOdd: ["tower", "3bhk-ty4-bal-odd-tabc", [["B1920", "B1921"], ["B191D"]]],
  dStudyEven: ["d", "3.5bhk-bal-even-td", [["BA4", "BA6"], ["BA2"]]],
  dStudyOdd: ["d", "3.5bhk-bal-td-odd", [["264F", "2650"], ["2651"]]],
  d3Even: ["d", "td-3bhk-ty1-bal", [["B1D", "B20"], ["B1C"]]],
  d3Odd: ["d", "3bhk-bal-odd-td", [["263F", "2641"], ["2643"]]],
  d4Even: ["d", "4bhk-bal-even+text", [["9F9", "9FB"], ["9F5"], ["9FD"]]],
  d4Odd: ["d", "4bhk-td-bal-odd", [["2627", "2629"], ["262B"], ["2631"]]],
  d2: ["d", "2BHK-TD", [["A7E"], ["A7F"]]],
  dUpperEven: ["d", "3bhk-ty4-bal-td-even", [["4A92", "4A94"], ["4A90"]]],
  dUpperOdd: ["d", "3bhk-td-odd-bal", [["4AA2", "4AA3"], ["4AA0"]]],
};

// Block assignments were checked against FLAT-NN labels and the actual model
// INSERT references in the DWG, including nested ground-floor references.
const links = [];
function pair(tower, flat, rooms, even, odd) {
  links.push([tower, flat, "Ground+Even", rooms, even], [tower, flat, "First+Odd", rooms, odd]);
}
function special(tower, flat, lowerRooms, lowerBalcony, upperRooms, upperEven, upperOdd) {
  links.push([tower, flat, "Ground", lowerRooms, lowerBalcony], [tower, flat, "First", lowerRooms, lowerBalcony],
    [tower, flat, "Second+Even", upperRooms, upperEven], [tower, flat, "Third+Odd", upperRooms, upperOdd]);
}
pair("A", "01", "a4", "a4Even", "a4Odd");
pair("A", "02", "a3", "threeEven", "threeOdd");
pair("A", "03", "a3a", "threeEven", "threeOdd");
pair("A", "04", "study3", "studyEven", "studyOdd");
special("A", "05", "two", "two", "upper3", "upperEven", "upperOdd");
special("B", "01", "b2", "b2", "cStudy3", "studyEven", "studyOdd");
pair("B", "02", "b3", "b3Even", "b3Odd");
pair("B", "03", "a3", "threeEven", "threeOdd");
pair("B", "04", "b3", "b3Even", "b3Odd");
pair("B", "05", "study3", "studyEven", "studyOdd");
pair("B", "06", "b6", "b6Even", "b6Odd");
special("C", "01", "two", "two", "upper3", "upperEven", "upperOdd");
pair("C", "02", "cStudy3", "studyEven", "studyOdd");
pair("C", "03", "a3", "threeEven", "threeOdd");
pair("C", "04", "a3", "threeEven", "threeOdd");
pair("C", "05", "c4", "c4Even", "c4Odd");
pair("D", "01", "dStudy3", "dStudyEven", "dStudyOdd");
pair("D", "02", "d3", "d3Even", "d3Odd");
pair("D", "03", "d3", "d3Even", "d3Odd");
pair("D", "04", "d4", "d4Even", "d4Odd");
special("D", "05", "d2", "d2", "dUpper3", "dUpperEven", "dUpperOdd");

function roomName(label) {
  const normalized = label.replaceAll("\n", " ").replace(/\s+/g, " ").trim();
  if (/^MASTER BEDROOM$/.test(normalized)) return "Master Bedroom";
  if (/^BEDROOM$/.test(normalized)) return "Bedroom";
  if (/^TOILET$/.test(normalized)) return "Toilet";
  if (/^W\.I\.W$/.test(normalized)) return "Walk-in Wardrobe";
  if (/^LIVING\s*\/\s*DINING$/.test(normalized)) return "Living/Dining";
  if (/^KITCHEN\s*\/\s*DINING$/.test(normalized)) return "Kitchen/Dining";
  if (/STUDY|HOME OFFICE|LOUNGE/.test(normalized)) return "Study/Home Office/Puja";
  return normalized[0] + normalized.slice(1).toLowerCase();
}
const layouts = {};
for (const [id, [file, name]] of Object.entries(roomBlocks)) {
  const rooms = block(file, name).entities.filter((entity) => ["TEXT", "MTEXT"].includes(entity.type)).flatMap((entity) => {
    const text = clean(entity.text);
    const match = text.match(/^([A-Z][A-Z\s./-]*?)\s*\n\s*(\d+(?:\.\d+)?)\s*[Xx]\s*(\d+(?:\.\d+)?)\s*$/);
    if (!match || !/BEDROOM|LIVING|KITCHEN|UTILITY|FOYER|TOILET|W\.I\.W|STUDY|HOME OFFICE/.test(match[1])) return [];
    return [{ name: roomName(match[1]), metres: [match[2], match[3]], cadHandle: entity.handle, sourceLabel: text }];
  });
  if (rooms.length < 8) throw new Error(`Too few parsed rooms in ${name}: ${rooms.length}`);
  const priority = ["Master Bedroom", "Bedroom", "Living/Dining", "Living", "Kitchen/Dining", "Kitchen", "Utility", "Foyer", "Study/Home Office/Puja", "Walk-in Wardrobe", "Toilet"];
  rooms.sort((a, b) => priority.indexOf(a.name) - priority.indexOf(b.name));
  const totals = new Map();
  for (const room of rooms) totals.set(room.name, (totals.get(room.name) ?? 0) + 1);
  const nextNumber = new Map();
  for (const room of rooms) {
    const original = room.name;
    const number = (nextNumber.get(original) ?? 0) + 1;
    nextNumber.set(original, number);
    if (totals.get(original) > 1) room.name += ` ${number}`;
  }
  layouts[id] = { sourceFile: files[file], cadBlock: name, rooms };
}

const balconies = {};
for (const [id, [file, name, groups]] of Object.entries(balconyBlocks)) {
  const sourceBlock = block(file, name);
  const seen = new Set();
  const entries = groups.map((handles, index) => ({
    name: `Balcony ${index + 1}`,
    sections: handles.map((handle) => {
      if (seen.has(handle)) throw new Error(`Duplicate balcony width callout: ${name}/${handle}`);
      seen.add(handle);
      const entity = sourceBlock.entities.find((entity) => entity.handle === handle);
      if (!entity) throw new Error(`Missing balcony annotation: ${name}/${handle}`);
      const text = clean(entity.text);
      const match = text.match(/^BALCONY\s*\n\s*(\d+(?:\.\d+)?)\s*M\s+WIDE$/);
      if (!match) throw new Error(`Invalid balcony width: ${text}`);
      return { widthMetres: match[1], cadHandle: handle, sourceLabel: text };
    }),
  }));
  const suppliedWidths = sourceBlock.entities.filter((entity) => entity.text && /^BALCONY\s*\n.*WIDE$/.test(clean(entity.text)));
  if (seen.size !== suppliedWidths.length) throw new Error(`Unaccounted balcony callouts: ${name}`);
  balconies[id] = { sourceFile: files[file], cadBlock: name, balconies: entries };
}

const variants = links.map(([tower, flat, floorRange, roomLayout, balconyLayout]) => ({ tower, flat, floorRange, roomLayout, balconyLayout }));
if (variants.length !== mapping.unit_mappings.length) throw new Error("Variant count differs from inventory schedule");
const key = (variant) => `${variant.tower}:${variant.flat}:${variant.floorRange ?? variant.floor_range}`;
const byKey = new Map(variants.map((variant) => [key(variant), variant]));
if (byKey.size !== variants.length) throw new Error("Duplicate CAD variant");
function feetAndInches(metres) {
  const totalInches = Math.round(Number(metres) / 0.0254);
  if (!Number.isFinite(totalInches) || totalInches <= 0) throw new Error(`Invalid CAD dimension: ${metres}`);
  return `${Math.floor(totalInches / 12)}'-${totalInches % 12}"`;
}
function spacesFor(variant) {
  const rooms = layouts[variant.roomLayout];
  const balcony = balconies[variant.balconyLayout];
  return [
    ...rooms.rooms.map((room) => ({ name: room.name, imperial: room.metres.map(feetAndInches).join(" × "), cadSource: { file: rooms.sourceFile, block: rooms.cadBlock, handles: [room.cadHandle] } })),
    ...balcony.balconies.map((item) => ({ name: item.name, imperial: `${item.sections.map((section) => feetAndInches(section.widthMetres)).join(" / ")} wide${item.sections.length > 1 ? " (sections)" : ""}`, cadSource: { file: balcony.sourceFile, block: balcony.cadBlock, handles: item.sections.map((section) => section.cadHandle) } })),
  ];
}

let updatedUnits = 0;
for (const record of mapping.unit_mappings) {
  const variant = byKey.get(key(record));
  if (!variant) throw new Error(`No CAD dimensions for ${key(record)}`);
  const spaces = spacesFor(variant);
  const expectedBedrooms = Math.floor(parseFloat(record.type));
  const bedroomCount = spaces.filter((space) => /^(Master )?Bedroom/.test(space.name)).length;
  if (bedroomCount !== expectedBedrooms) throw new Error(`${key(record)}: expected ${expectedBedrooms} bedrooms, extracted ${bedroomCount}`);
  record.room_dimensions = spaces.map((space) => `${space.name}: ${space.imperial}`).join(" | ");
  record.room_dimensions_source = "DWG room annotation entities converted to feet and inches (nearest inch); balcony callouts grouped by connected physical balcony";
  updatedUnits += record.floors.length;
}
for (const plan of mapping.floor_plans) {
  const record = mapping.unit_mappings.find((record) => record.plan_id === plan.id);
  if (!record) throw new Error(`No unit record for ${plan.id}`);
  const variant = byKey.get(key(record));
  plan.room_dimensions = { _source: "dwg_text_entities", _panel_string: record.room_dimensions, rooms: spacesFor(variant) };
}
mapping.metadata.room_dimensions_source = "Original room TEXT/MTEXT entities in 3.SITE & TOWER TENDER 04-05-26 - Copy.dwg and D_TowerFLoorPlans.dwg";
mapping.metadata.room_dimensions_method = "Convert native metric CAD annotations to feet and inches, rounded to the nearest inch. Preserve original metric precision only in the source audit. Group multiple width callouts on one connected balcony as one space with multiple section widths. Exclude ducts, planter boxes, door/window tags and duplicated OCR rows.";
mapping.metadata.extraction_notes = mapping.metadata.extraction_notes.filter((note) => !/Room dimensions were (?:transcribed|rebuilt)/.test(note));
mapping.metadata.extraction_notes.push("Room dimensions were rebuilt from original DWG block text entities. Multiple widths on a connected balcony do not represent multiple balconies. The CAD annotations are the authoritative measurements; newer render image labels can differ.");
const sources = [];
for (const [id, filename] of Object.entries(files)) {
  const bytes = await fs.readFile(path.join(sourceRoot, filename));
  sources.push({ id, filename, sha256: crypto.createHash("sha256").update(bytes).digest("hex"), format: bytes.subarray(0, 6).toString("ascii"), reader: "@mlightcad/libredwg-web@0.9.3", unknownEntityCount: 0 });
}
const audit = { sources, units: "metres", displayUnits: "feet-and-inches", displayRounding: "nearest inch", method: "Read original DWG room text entities and preserve native metric precision in this audit only; convert displayed dimensions to feet and inches; group balcony section width labels by connected physical balcony.",
  annotationConflicts: [
    "Render images and CAD annotations are different revisions. CAD metric annotation values are used, as requested; no image label is silently treated as a CAD measurement.",
    "AETwtwer (B flat 06) has conflicting imperial and metric toilet annotations. The metric values, with entity handles, are retained rather than pairing unrelated imperial labels.",
  ], roomLayouts: layouts, balconyLayouts: balconies, unitVariants: variants };
await fs.writeFile("data/unit-room-dimensions.audit.json", `${JSON.stringify(audit, null, 2)}\n`);
await fs.writeFile(mappingPath, `${JSON.stringify(mapping, null, 2)}\n`);
console.log(`Reconciled ${variants.length} variants / ${updatedUnits} flats from ${Object.keys(layouts).length} CAD room blocks and ${Object.keys(balconies).length} balcony blocks.`);
for (const variant of variants.filter((variant) => variant.tower === "B" && variant.flat === "06")) console.log(key(variant), spacesFor(variant));
