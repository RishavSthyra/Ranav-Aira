import { mkdir, readdir, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import sharp from "sharp";
import { applyUnitPlanUpdates } from "./unit-plan-updates";

// Folder and export index are authoritative: several supplied filenames have
// copied tower, flat or floor labels. Keep those corrections explicit here.
const exports: Array<[string, number, string, string]> = [
  ["A Even", 4, "01", "Ground+Even"],
  ["A odd", 0, "01", "First+Odd"],
  ["A Even", 2, "02", "Ground+Even"],
  ["A odd", 3, "02", "First+Odd"],
  ["A Even", 1, "03", "Ground+Even"],
  ["A odd", 2, "03", "First+Odd"],
  ["A Even", 3, "04", "Ground+Even"],
  ["A odd", 4, "04", "First+Odd"],
  ["A odd", 5, "05", "Ground"],
  ["A Even", 0, "05", "Second+Even"],
  ["A odd", 1, "05", "Third+Odd"],
  ["B Even", 1, "01", "Ground"],
  ["B Odd", 1, "01", "First"],
  ["B Even", 0, "01", "Second+Even"],
  ["B Odd", 0, "01", "Third+Odd"],
  ["B Even", 2, "02", "Ground+Even"],
  ["B Odd", 2, "02", "First+Odd"],
  ["B Even", 3, "03", "Ground+Even"],
  ["B Odd", 3, "03", "First+Odd"],
  ["B Even", 4, "04", "Ground+Even"],
  ["B Odd", 4, "04", "First+Odd"],
  ["B Even", 5, "05", "Ground+Even"],
  ["B Even", 6, "06", "Ground+Even"],
  ["B Odd", 5, "06", "First+Odd"],
  ["C Even", 4, "01", "Ground"],
  ["C Odd", 3, "01", "First"],
  ["C Even", 3, "01", "Second+Even"],
  ["C Odd", 4, "01", "Third+Odd"],
  ["C Even", 2, "02", "Ground+Even"],
  ["C Odd", 2, "02", "First+Odd"],
  ["C Even", 1, "03&04", "Ground+Even"],
  ["C Odd", 1, "03&04", "First+Odd"],
  ["C Even", 0, "05", "Ground+Even"],
  ["C Odd", 0, "05", "First+Odd"],
  ["D Even", 5, "01", "Ground+Even"],
  ["D Odd", 4, "01", "First+Odd"],
  ["D Even", 4, "02", "Ground+Even"],
  ["D Odd", 3, "02", "First+Odd"],
  ["D Even", 3, "03", "Ground+Even"],
  ["D Odd", 2, "03", "First+Odd"],
  ["D Even", 2, "04", "Ground+Even"],
  ["D Even", 1, "05", "Ground"],
  ["D Odd", 1, "05", "First"],
  ["D Even", 0, "05", "Second+Even"],
  ["D Odd", 0, "05", "Third+Odd"],
];

async function main() {
  const sourceRoot = path.resolve(process.argv[2] ?? "C:/Users/HP/Downloads/Floors/Floors");
  const publicRoot = path.resolve("public/unit-plans");
  const assets = [];
  const seenSources = new Set<string>();

  for (const [folder, exportIndex, flats, floorRange] of exports) {
    const files = await readdir(path.join(sourceRoot, folder));
    const matches = files.filter((file) => new RegExp(`^_\\d+s_${String(exportIndex).padStart(4, "0")}_.*\\.png$`, "i").test(file));
    if (matches.length !== 1) throw new Error(`Expected one source for ${folder}/${exportIndex}, found ${matches.length}`);
    const source = `${folder}/${matches[0]}`;
    if (seenSources.has(source)) throw new Error(`Duplicate source: ${source}`);
    seenSources.add(source);

    const tower = folder[0];
    const variant = floorRange.replaceAll("+", "-").toLowerCase();
    const key = `v2/block-${tower.toLowerCase()}/flat-${flats.replaceAll("&", "-")}/${variant}.avif`;
    const sourceFile = path.join(sourceRoot, source);
    const destination = path.join(publicRoot, key);
    await mkdir(path.dirname(destination), { recursive: true });
    const metadata = await sharp(sourceFile).metadata();
    // Full native resolution and alpha, with 4:4:4 to preserve fine text edges.
    await sharp(sourceFile).avif({ quality: 75, effort: 7, chromaSubsampling: "4:4:4" }).toFile(destination);
    const sourceBytes = (await stat(sourceFile)).size;
    const avifBytes = (await stat(destination)).size;
    assets.push({ tower, flats: flats.split("&"), floorRange, source, key,
      r2Key: `TULA/Images/unit-plans/${key}`, width: metadata.width!, height: metadata.height!,
      sourceBytes, avifBytes, hasAlpha: metadata.hasAlpha ?? false });
    console.log(`${key}: ${(avifBytes / 1024).toFixed(1)} KB`);
  }

  const supplied = (await readdir(sourceRoot, { recursive: true })).filter((file) => /\.png$/i.test(file));
  if (supplied.length !== seenSources.size) throw new Error(`${supplied.length - seenSources.size} supplied PNGs were not converted`);
  const manifest = { version: 2, encoding: { format: "avif", quality: 75, effort: 7, chromaSubsampling: "4:4:4", resize: false },
    assets,
    sharedVariants: [
      { tower: "A", flat: "05", floorRange: "First", uses: { tower: "A", flat: "05", floorRange: "Ground" },
        reason: "Original DWG ground INSERT 1E35D8 and first-floor INSERT B035D reference the same complete 2bhk+text-ta-c-d block with identical scale and rotation." },
      { tower: "B", flat: "05", floorRange: "First+Odd", uses: { tower: "A", flat: "04", floorRange: "First+Odd" },
        reason: "Original DWG A-04/B-05 room INSERTs B035F/B0360 and balcony INSERTs B03FE/B03FF reference identical blocks, scale, rotation and relative placement; only the tower translation differs." },
    ],
    retainedLegacyVariants: [],
  };
  await applyUnitPlanUpdates(manifest, path.resolve(process.argv[3] ?? path.join(sourceRoot, "../..")));
  await writeFile("data/unit-plan-assets.json", `${JSON.stringify(manifest, null, 2)}\n`);
  const input = assets.reduce((sum, asset) => sum + asset.sourceBytes, 0);
  const output = assets.reduce((sum, asset) => sum + asset.avifBytes, 0);
  console.log(`${assets.length} plans: ${(input / 1048576).toFixed(2)} MB -> ${(output / 1048576).toFixed(2)} MB (${(100 * (1 - output / input)).toFixed(1)}% smaller)`);
}

main().catch((error) => { console.error(error); process.exitCode = 1; });
