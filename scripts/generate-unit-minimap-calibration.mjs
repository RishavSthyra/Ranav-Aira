import fs from "node:fs/promises";
import path from "node:path";
import sharp from "sharp";

// Registration inspection helper: never edits originals or writes to NAS/R2.
const directory = process.argv[2];
if (!directory) throw new Error("Supply the local minimap inspection directory.");
const ocr = JSON.parse(await fs.readFile(path.join(directory, "ocr.json"), "utf8"));
const manifest = JSON.parse(await fs.readFile("data/interior-bareshell-48-plans-v2/manifest.json", "utf8"));
const manualWords = {
  P17: { foyer: [795, 686, 50, 12], flat: [923, 813, 60, 12] },
  P18: { foyer: [795, 686, 50, 12], flat: [923, 813, 60, 12] },
  P35: { foyer: [170, 877, 46, 12], flat: [3, 900, 30, 8] },
  P37: { flat: [1060, 860, 30, 12] }, P38: { flat: [965, 861, 30, 12] },
  P41: { flat: [4, 839, 41, 9] }, P42: { flat: [4, 867, 49, 10] },
  P48: { flat: [950, 725, 43, 9] },
};
const toWord = ([x, y, width, height]) => ({ x, y, width, height });
const output = { version: 1, method: "Unit-specific foyer/entrance registration, scale from labelled foyer width; visual review required.", plans: {} };
for (const record of manifest.plans) {
  const plan = JSON.parse(await fs.readFile(path.join("data/interior-bareshell-48-plans-v2", record.manifest), "utf8"));
  const words = ocr.find(plan => plan.planId === record.planId).lines.flatMap(line => line.words);
  const foyer = manualWords[record.planId]?.foyer ? toWord(manualWords[record.planId].foyer) : words.find(word => /foyer/i.test(word.text));
  const flat = manualWords[record.planId]?.flat ? toWord(manualWords[record.planId].flat) : words.find(word => /flat/i.test(word.text));
  if (!foyer || !flat) throw new Error(`Missing entry landmarks ${record.planId}`);
  const { data, info } = await sharp(path.join(directory, `${record.planId}.png`)).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  const width = info.width, height = info.height;
  const rotation = record.representativeUnit.startsWith("D") ? -13 * Math.PI / 180 : 0;
  const cosine = Math.cos(rotation), sine = Math.sin(rotation);
  const angle = plan.panos[0].yaw * Math.PI / 180 + rotation;
  const vertical = Math.abs(Math.sin(angle)) > 0.7;
  const center = [foyer.x + foyer.width / 2, foyer.y + foyer.height / 2];
  const perpendicular = vertical ? 0 : 1, parallel = 1 - perpendicular;
  const size = [width, height];
  const dark = (x, y) => {
    x = Math.round(x); y = Math.round(y);
    if (x < 0 || y < 0 || x >= width || y >= height) return false;
    const i = (y * width + x) * 3;
    return data[i] < 105 && data[i + 1] < 110 && data[i + 2] < 105 && Math.abs(data[i] - data[i + 1]) < 28;
  };
  const wall = (coordinate, along = center[parallel]) => {
    let hits = 0;
    for (let step = -25; step <= 25; step++) {
      if (vertical ? dark(coordinate, along + step) : dark(along + step, coordinate)) hits++;
    }
    return hits >= 25;
  };
  const search = sign => {
    const extent = perpendicular === 0 ? foyer.width : foyer.height;
    for (let coordinate = Math.round(center[perpendicular] + sign * (extent / 2 + 6)); coordinate > 1 && coordinate < size[perpendicular] - 1; coordinate += sign) {
      if (wall(coordinate)) return coordinate;
    }
    throw new Error(`Foyer wall not found: ${record.planId}/${sign}`);
  };
  // Brown wardrobe beside the C-101 foyer must not be mistaken for its wall.
  const low = record.planId === "P28" ? 1301 : search(-1), high = search(1);
  const physicalWidth = /^4BHK 4T TYPE 1$/i.test(record.configuration) ? 170.18
    : /^2BHK 2T TYPE 2$/i.test(record.configuration) ? 172.72
    : /^3BHK 3T TYPE (?:1a?|2|3)$/i.test(record.configuration) ? 152.4 : 157.48;
  const scale = (high - low) / physicalWidth;
  const flatCenter = [flat.x + flat.width / 2, flat.y + flat.height / 2];
  const entry = [...center];
  let inward;
  if (flatCenter[perpendicular] < low || flatCenter[perpendicular] > high) {
    const side = flatCenter[perpendicular] < low ? -1 : 1;
    entry[perpendicular] = side < 0 ? low : high;
    entry[parallel] = flatCenter[parallel];
    inward = [0, 0]; inward[perpendicular] = -side;
  } else {
    const side = flatCenter[parallel] < center[parallel] ? -1 : 1;
    entry[perpendicular] = (low + high) / 2;
    let boundary = null;
    const start = side < 0 ? 0 : size[parallel] - 1;
    for (let along = start; side < 0 ? along < center[parallel] : along > center[parallel]; along -= side) {
      let hits = 0;
      for (let offset = -3; offset <= 3; offset++) {
        if (vertical ? dark(low + offset, along) : dark(along, low + offset)) hits++;
        if (vertical ? dark(high + offset, along) : dark(along, high + offset)) hits++;
      }
      if (hits >= 7) { boundary = along; break; }
    }
    if (boundary === null) throw new Error(`Entry boundary not found: ${record.planId}`);
    entry[parallel] = boundary;
    inward = [0, 0]; inward[parallel] = -side;
  }
  const start = plan.panos[0];
  const startImage = entry.map((value, index) => value + inward[index] * scale * 75);
  const projection = {
    left: { x: scale * cosine / width * 100, y: -scale * sine / width * 100,
      offset: (startImage[0] - scale * (start.x * cosine - start.y * sine)) / width * 100 },
    top: { x: scale * sine / height * 100, y: scale * cosine / height * 100,
      offset: (startImage[1] - scale * (start.x * sine + start.y * cosine)) / height * 100 },
  };
  output.plans[record.planId] = { coordinateProjection: projection, inspection: { width, height, low, high, scale, entry, startImage, vertical } };
  const circles = plan.panos.map((pano, index) => {
    const x = (projection.left.x * pano.x + projection.left.y * pano.y + projection.left.offset) / 100 * width;
    const y = (projection.top.x * pano.x + projection.top.y * pano.y + projection.top.offset) / 100 * height;
    return `<circle cx="${x}" cy="${y}" r="11" fill="#f8ca44" stroke="#143c2c" stroke-width="2"/><text x="${x}" y="${y + 4}" text-anchor="middle" font-size="11" font-family="sans-serif" fill="#102c20">${index + 1}</text>`;
  }).join("");
  const svg = `<svg width="${width}" height="${height}" xmlns="http://www.w3.org/2000/svg">${circles}</svg>`;
  const annotated = await sharp(path.join(directory, `${record.planId}.png`)).composite([{ input: Buffer.from(svg) }]).png().toBuffer();
  await sharp(annotated).resize({ width: 500, height: 530, fit: "inside" }).extend({ top: 30, bottom: 0, left: 0, right: 0, background: "white" }).png().toFile(path.join(directory, `${record.planId}-dots.png`));
  console.log(`${record.planId} scale=${scale.toFixed(3)} entry=${entry.map(Math.round)} walls=${low},${high}`);
}
await fs.writeFile(path.join(directory, "registration.json"), JSON.stringify(output, null, 2));
for (let page = 0; page < 8; page++) {
  const composite = [];
  for (let slot = 0; slot < 6; slot++) {
    const id = manifest.plans[page * 6 + slot].planId;
    const input = await sharp(path.join(directory, `${id}-dots.png`)).resize(500, 560, { fit: "contain", background: "white" }).composite([{ input: Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="500" height="30"><text x="15" y="23" font-size="20" font-family="sans-serif">${id}</text></svg>`), top: 0, left: 0 }]).png().toBuffer();
    composite.push({ input, left: slot % 3 * 500, top: Math.floor(slot / 3) * 560 });
  }
  await sharp({ create: { width: 1500, height: 1120, channels: 3, background: "white" } }).composite(composite).png().toFile(path.join(directory, `sheet-${page + 1}.png`));
}
