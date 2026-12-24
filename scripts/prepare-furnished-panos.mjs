import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { spawn } from "node:child_process";
import sharp from "sharp";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const sets = [
  {
    id: "3-5bhk", bhk: 3.5, width: 12288, height: 6144, count: 19,
    images: "TULA 3 BHK/Tula_interiors/3bhk_12k",
    coordinates: "TULA 3 BHK/co_ordinates/co_ordinates/A201_4BHK_VRay08 V3_pano_walkthrough_data.json",
  },
  {
    id: "4bhk", bhk: 4, width: 8640, height: 4320, count: 23,
    images: "TULA 4 BHK/Tula 4BHK Renders/8K RENDERS",
    coordinates: "TULA 4 BHK/Tula 4BHK Interior Coordinates/Coordinates/A201_4BHK_VRay08_pano_walkthrough_data.json",
  },
];

for (const set of sets) {
  const input = path.join(root, "TULA_3bhk_4bhk", set.images);
  const coordinatePath = path.join(root, "TULA_3bhk_4bhk", set.coordinates);
  const sourceText = await fs.readFile(coordinatePath, "utf8");
  const coordinates = JSON.parse(sourceText.replace(/^\uFEFF/, ""));
  const files = (await fs.readdir(input)).filter(name => /\.(png|jpe?g)$/i.test(name)).sort();
  if (files.length !== set.count) throw new Error(`${set.id}: expected ${set.count} renders`);
  const groups = new Map();
  for (const node of coordinates) {
    const match = /spline_(\d+)_F\d+$/i.exec(node.id);
    if (!match || ![node.x, node.y, node.z, node.yaw, node.pitch, node.roll, node.frame].every(Number.isFinite)) {
      throw new Error(`Invalid coordinate: ${node.id}`);
    }
    const camera = Number(match[1]);
    if (!groups.has(camera)) groups.set(camera, []);
    groups.get(camera).push(node);
  }
  for (const group of groups.values()) group.sort((a, b) => a.frame - b.frame);
  const used = new Set();
  const panos = [];
  for (const name of files) {
    const match = /^pano_?(\d+)\.(\d+)\.(?:png|jpe?g)$/i.exec(name);
    if (!match) throw new Error(`Unrecognized render name: ${name}`);
    const camera = Number(match[1]);
    const localFrame = Number(match[2]);
    const node = groups.get(camera)?.[localFrame];
    if (!node || used.has(node.id)) throw new Error(`Missing/duplicate coordinates: ${name}`);
    const meta = await sharp(path.join(input, name)).metadata();
    if (meta.width !== set.width || meta.height !== set.height) throw new Error(`Unexpected resolution: ${name}`);
    used.add(node.id);
    panos.push({ ...node, image_filename: name, sourceImageFilename: node.image_filename,
      camera, localFrame, panoFolder: path.parse(name).name });
  }
  // Exports run through frame 100, beyond the rendered timeline. Only ignore
  // unused stationary endpoints, never silently drop a distinct camera position.
  const unused = coordinates.filter(node => !used.has(node.id));
  for (const node of unused) {
    const camera = Number(/spline_(\d+)_/i.exec(node.id)[1]);
    if (!panos.some(pano => pano.camera === camera &&
      ["x", "y", "z", "yaw", "pitch", "roll"].every(key => pano[key] === node[key]))) {
      throw new Error(`Unmapped non-stationary coordinate: ${node.id}`);
    }
  }
  const folderName = `interior-furnished-${set.id}-v1`;
  const assetBasePath = `TULA/Panos/${folderName}`;
  const output = path.join(root, "public", folderName);
  const dataDir = path.join(root, "data/interior-furnished-v1", set.id);
  await fs.mkdir(dataDir, { recursive: true });
  await fs.writeFile(path.join(dataDir, "coordinates.original.json"), sourceText);
  await fs.writeFile(path.join(dataDir, "tour.json"), JSON.stringify({
    id: set.id, bhk: set.bhk, representative: true, assetBasePath,
    width: set.width, height: set.height, panoramaCount: panos.length,
    mapping: "Camera group plus zero-based local render frame; retain export frame and original filename separately.",
    ignoredStationaryCoordinateIds: unused.map(node => node.id), panos,
  }, null, 2) + "\n");
  console.log(`${set.id}: ${panos.length} renders mapped, ${unused.length} stationary export records excluded`);
  if (!process.argv.includes("--metadata-only")) {
    await new Promise((resolve, reject) => {
      const child = spawn(process.execPath, ["--import", "tsx", "scripts/generate-panos.ts"], {
        cwd: root, stdio: "inherit", env: { ...process.env, PANO_INPUT: input, PANO_OUTPUT: output },
      });
      child.on("error", reject);
      child.on("exit", code => code === 0 ? resolve() : reject(new Error(`Generator exited ${code}`)));
    });
    for (const pano of panos) {
      const folder = path.join(output, pano.panoFolder);
      const meta = JSON.parse(await fs.readFile(path.join(folder, "meta.json"), "utf8"));
      if (meta.width !== set.width || meta.height !== set.height) throw new Error(`Bad output: ${folder}`);
      for (let row = 0; row < 8; row++) for (let col = 0; col < 16; col++) {
        const stat = await fs.stat(path.join(folder, "tiles", `tile_${col}_${row}.jpg`));
        if (!stat.size) throw new Error(`Empty tile: ${folder}/${col}/${row}`);
      }
      await fs.access(path.join(folder, "preview.jpg"));
    }
    console.log(`${set.id}: verified all ${panos.length * 128} tiles, previews and metadata`);
  }
}
