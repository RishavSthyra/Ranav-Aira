import assert from "node:assert/strict";
import test from "node:test";
import fs from "node:fs";
import path from "node:path";
import sharp from "sharp";
import { createHash } from "node:crypto";
import manifest from "../data/unit-plan-assets.json";
import mapping from "../data/floor_plan_mapping.json";
import { getMappedApartments, resolveMappedApartment } from "./floor-plan-mapping";

const assetFor = (tower: string, flat: string, floorRange: string) => {
  const asset = manifest.assets.find(item => item.tower === tower && item.flats.includes(flat) && item.floorRange === floorRange);
  assert(asset, `${tower}/${flat}/${floorRange}`);
  return asset;
};
const imageUrl = (key: string) => `https://cdn.sthyra.com/TULA/Images/unit-plans/${key.split("/").map(encodeURIComponent).join("/")}`;

test("all 48 corrected plans use the original descriptive names, small 2048px AVIFs and transparency", () => {
  assert.equal(manifest.version, 3);
  assert.equal(manifest.assetBaseUrl, "https://cdn.sthyra.com/TULA/Images/unit-plans");
  assert.equal(manifest.assets.length, 48);
  assert.equal(new Set(manifest.assets.map((asset) => asset.source)).size, 48);
  assert.equal(new Set(manifest.assets.map((asset) => asset.key)).size, 48);
  assert.equal(manifest.encoding.quality, 80);
  assert.equal(manifest.encoding.chromaSubsampling, "4:4:4");
  assert.equal(manifest.encoding.maxDimension, 2048);
  for (const asset of manifest.assets) {
    assert.equal(Math.max(asset.width, asset.height), 2048);
    assert(asset.width > 600 && asset.height > 600);
    assert(asset.hasAlpha);
    assert(asset.source.startsWith("Whispers of Trees - Corrected Transparent Unit Plans/"));
    assert.match(asset.sourceSha256, /^[a-f0-9]{64}$/);
    assert.equal(asset.key, `v3-corrected/${path.basename(asset.source, ".png")}.avif`);
    assert.equal(asset.r2Key, `TULA/Images/unit-plans/${asset.key}`);
    assert(asset.avifBytes < 900 * 1024, `Excessive runtime image size: ${asset.key}`);
    assert(asset.avifBytes < asset.sourceBytes / 4, asset.key);
  }
});

test("available regeneration copies match the uploaded AVIF dimensions, transparency and checksums", async (context) => {
  const available = manifest.assets.filter(asset => fs.existsSync(path.join("public/unit-plans", asset.key)));
  if (!available.length) { context.skip("Runtime is CDN-only; local regeneration copies are optional."); return; }
  for (const asset of available) {
    const file = path.join("public/unit-plans", asset.key);
    assert(fs.existsSync(file), `Missing local runtime plan: ${file}`);
    const metadata = await sharp(file).metadata();
    assert.equal(metadata.compression, "av1");
    assert.equal(metadata.width, asset.width);
    assert.equal(metadata.height, asset.height);
    assert.equal(metadata.hasAlpha, asset.hasAlpha);
    assert.equal(fs.statSync(file).size, asset.avifBytes);
    assert.equal(createHash("sha256").update(fs.readFileSync(file)).digest("hex"), asset.avifSha256);
    assert(asset.avifBytes < asset.sourceBytes / 4, asset.key);
    const source = path.join("public", asset.source);
    // The large PNG originals are optional on deployment, but never modified locally.
    if (fs.existsSync(source)) {
      const original = await sharp(source).metadata();
      assert.equal(original.width, asset.sourceWidth);
      assert.equal(original.height, asset.sourceHeight);
      assert(Math.abs(metadata.width! - original.width! * metadata.height! / original.height!) <= 1);
      assert.equal(createHash("sha256").update(fs.readFileSync(source)).digest("hex"), asset.sourceSha256);
    }
  }
});

test("all 50 schedule variants and 294 flats resolve only to their matching uploaded corrected AVIFs", () => {
  const apartments = getMappedApartments();
  assert.equal(apartments.length, 294);
  assert.equal(new Set(apartments.map((apartment) => apartment.unitKey)).size, 294);
  for (const variant of mapping.unit_mappings) {
    const asset = manifest.assets.find((asset) => asset.tower === variant.tower && asset.flats.includes(variant.flat) && asset.floorRange === variant.floor_range);
    assert(asset, `Missing latest plan for ${variant.tower}/${variant.flat}/${variant.floor_range}`);
    assert.equal(asset.configuration.toUpperCase(), variant.type.toUpperCase());
    assert.equal(asset.facing.toUpperCase(), variant.facing.toUpperCase());
    for (const floor of variant.floors) {
      const apartment = resolveMappedApartment({ tower: variant.tower, floor, flatNumber: variant.flat });
      assert(apartment, `${variant.tower}/${floor}/${variant.flat}`);
      assert.equal(apartment.floorPlanImage, imageUrl(asset.key));
      assert.equal(apartment.floorPlanR2Key, asset.r2Key);
      assert.equal(apartment.floorPlanSourcePath, asset.source);
      assert.equal(decodeURIComponent(new URL(apartment.floorPlanImage).pathname.slice(1)), asset.r2Key);
    }
  }
  assert.equal(mapping.unit_mappings.length, 50);
  assert(apartments.every((apartment) => apartment.floorPlanImage.startsWith("https://cdn.sthyra.com/TULA/Images/unit-plans/v3-corrected/")));
  assert.equal(manifest.sharedVariants.length, 0);
  assert.equal(manifest.retainedLegacyVariants.length, 0);
});

test("special floors, C-03/04 and renamed floor 14 keep their intended corrected variants", () => {
  const get = (tower: string, floor: number, flatNumber: string) => resolveMappedApartment({ tower, floor, flatNumber })!;
  assert.equal(get("B", 1, "01").floorPlanImage, imageUrl(assetFor("B", "01", "First").key));
  assert.equal(get("A", 2, "05").floorPlanImage, imageUrl(assetFor("A", "05", "Second+Even").key));
  assert.equal(get("D", 14, "05").floorPlanImage, imageUrl(assetFor("D", "05", "Third+Odd").key));
  assert.equal(get("D", 13, "05").floorPlanImage, get("D", 14, "05").floorPlanImage);
  assert.equal(get("C", 14, "03").floorPlanImage, get("C", 14, "04").floorPlanImage);
  assert.equal(get("C", 14, "03").floorPlanImage, imageUrl(assetFor("C", "03", "First+Odd").key));
  assert.notEqual(get("D", 0, "04").floorPlanImage, get("D", 1, "04").floorPlanImage);
});

test("new A-105 and B-05 odd images replace the former shared-image aliases", () => {
  const get = (tower: string, floor: number, flatNumber: string) => resolveMappedApartment({ tower, floor, flatNumber })!;
  assert.equal(manifest.sharedVariants.length, 0);
  assert.notEqual(get("A", 1, "05").floorPlanImage, get("A", 0, "05").floorPlanImage);
  assert(get("A", 1, "05").floorPlanSourcePath.endsWith("Tower A - Flat 05 - 2BHK 2T Type 1 - First Floor - North.png"));
  for (const floor of [1, 3, 5, 7, 9, 11, 14]) {
    assert.notEqual(get("B", floor, "05").floorPlanImage, get("A", floor, "04").floorPlanImage);
    assert.notEqual(get("B", floor, "05").floorPlanR2Key, get("A", floor, "04").floorPlanR2Key);
    assert.notEqual(get("B", floor, "05").floorPlanImage, get("B", 0, "05").floorPlanImage);
    assert.equal(get("D", floor, "04").floorPlanImage, imageUrl(assetFor("D", "04", "First+Odd").key));
  }
});

test("D-04 and C-01 use the corrected collection with cache-safe URLs for each floor variant", () => {
  const get = (tower: string, floor: number, flatNumber: string) => resolveMappedApartment({ tower, floor, flatNumber })!;
  for (const floor of [1, 3, 5, 7, 9, 11, 14]) {
    assert.equal(get("D", floor, "04").floorPlanImage, imageUrl(assetFor("D", "04", "First+Odd").key));
    assert(get("D", floor, "04").floorPlanSourcePath.endsWith("Tower D - Flat 04 - 4BHK 4T Type 1 - First + Odd Floors - North.png"));
  }
  for (const floor of [3, 5, 7, 9, 11, 14]) {
    assert.equal(get("C", floor, "01").floorPlanImage, imageUrl(assetFor("C", "01", "Third+Odd").key));
  }
  for (const floor of [0, 2, 4, 6, 8, 10, 12]) {
    assert.equal(get("D", floor, "04").floorPlanImage, imageUrl(assetFor("D", "04", "Ground+Even").key));
  }
  assert.equal(get("C", 1, "01").floorPlanImage, imageUrl(assetFor("C", "01", "First").key));
  assert.equal(get("C", 2, "01").floorPlanImage, imageUrl(assetFor("C", "01", "Second+Even").key));
  assert.equal(get("D", 13, "04").floorPlanImage, get("D", 14, "04").floorPlanImage);
});

test("B-01 Type 2 gets the matching corrected plan on every floor category", () => {
  const get = (floor: number) => resolveMappedApartment({ tower: "B", floor, flatNumber: "01" })!;
  const asset = manifest.assets.find(item => item.tower === "B" && item.flats.includes("01") && item.floorRange === "Third+Odd")!;
  assert.equal(asset.sourceWidth, 5830);
  assert.equal(asset.sourceHeight, 3638);
  assert.equal(asset.width, 2048);
  assert.equal(asset.hasAlpha, true);
  for (const floor of [3, 5, 7, 9, 11, 14]) {
    assert.equal(get(floor).floorPlanImage, imageUrl(asset.key));
  }
  assert.equal(get(13).floorPlanImage, get(14).floorPlanImage);
  assert.equal(get(0).floorPlanImage, imageUrl(assetFor("B", "01", "Ground").key));
  assert.equal(get(1).floorPlanImage, imageUrl(assetFor("B", "01", "First").key));
  for (const floor of [2, 4, 6, 8, 10, 12]) {
    assert.equal(get(floor).floorPlanImage, imageUrl(assetFor("B", "01", "Second+Even").key));
  }
});
