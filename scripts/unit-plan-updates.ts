import { createHash } from "node:crypto";
import { mkdir, readFile, stat } from "node:fs/promises";
import path from "node:path";
import sharp from "sharp";

type UnitPlanAsset = {
  tower: string; flats: string[]; floorRange: string; source: string;
  key: string; r2Key: string; width: number; height: number;
  sourceBytes: number; avifBytes: number; hasAlpha: boolean;
  sourceSha256?: string;
};
export type UnitPlanManifest = {
  assets: UnitPlanAsset[];
  retainedLegacyVariants: Array<{ tower: string; flat: string; floorRange: string; reason: string }>;
};

// Explicit user-supplied revisions. Copied export labels are not authoritative:
// the D image is the odd-floor replacement; the older file labelled B belongs to
// C-01. The newly supplied 3.5BHK Type 2 image explicitly replaces B-01 upper odd.
const updates = [
  { tower: "D", flat: "04", floorRange: "First+Odd", filename: "_0006s_0002_TOWER--D-4BHK-4T-TYPE-1-FLAT-NO.-04--GROUND-+EVEN-FLOOR.png" },
  { tower: "C", flat: "01", floorRange: "Third+Odd", filename: "_0005s_0004_TOWER---B-3BHK-3T-TYPE-4-FLAT-NO.-01--THIRD-+-ODD-FLOORS.png" },
  { tower: "B", flat: "01", floorRange: "Third+Odd", filename: "TOWER - B 3.5BHK  3T TYPE 2 FLAT NO. 01- THIRD + ODD FLOORS.png" },
];

export async function applyUnitPlanUpdates(manifest: UnitPlanManifest, updateRoot: string, options: { tower?: string; outputRoot?: string } = {}) {
  const selected = options.tower ? updates.filter(update => update.tower === options.tower) : updates;
  if (!selected.length) throw new Error(`No unit plan revisions for tower ${options.tower}`);
  // Read every input first, so a missing replacement cannot partially update
  // the manifest or silently reinstate superseded source images.
  const inputs = await Promise.all(selected.map(async (update) => ({
    ...update, bytes: await readFile(path.join(updateRoot, update.filename)),
  })));
  for (const update of inputs) {
    const sourceSha256 = createHash("sha256").update(update.bytes).digest("hex");
    const variant = update.floorRange.replaceAll("+", "-").toLowerCase();
    const key = `v2/block-${update.tower.toLowerCase()}/flat-${update.flat}/${variant}-${sourceSha256.slice(0, 12)}.avif`;
    const destination = path.resolve(options.outputRoot ?? "public/unit-plans", key);
    await mkdir(path.dirname(destination), { recursive: true });
    const metadata = await sharp(update.bytes).metadata();
    await sharp(update.bytes).avif({ quality: 75, effort: 7, chromaSubsampling: "4:4:4" }).toFile(destination);
    const asset: UnitPlanAsset = {
      tower: update.tower, flats: [update.flat], floorRange: update.floorRange,
      source: `Updates/2026-11-24/${update.filename}`, sourceSha256,
      key, r2Key: `TULA/Images/unit-plans/${key}`,
      width: metadata.width!, height: metadata.height!, hasAlpha: metadata.hasAlpha ?? false,
      sourceBytes: update.bytes.length, avifBytes: (await stat(destination)).size,
    };
    const existing = manifest.assets.findIndex((item) => item.tower === update.tower && item.flats.includes(update.flat) && item.floorRange === update.floorRange);
    if (existing >= 0) manifest.assets[existing] = asset;
    else manifest.assets.push(asset);
    manifest.retainedLegacyVariants = manifest.retainedLegacyVariants.filter((item) => !(item.tower === update.tower && item.flat === update.flat && item.floorRange === update.floorRange));
    console.log(`${update.tower}-${update.flat} ${update.floorRange}: ${asset.width}x${asset.height}, ${(asset.avifBytes / 1024).toFixed(1)} KB -> ${asset.r2Key}`);
  }
}
