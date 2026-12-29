import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import sharp from "sharp";

const output = "public/aira-interior-panos-v2";
let bytes = 0, originals = 0, panoramas = 0, tiles = 0;
const groups = {};
sharp.concurrency(1);
for (const unit of ["4", "5"]) {
  const files = (await fs.readdir(`12k/${unit}`)).filter(file => /\.png$/i.test(file)).sort();
  assert.equal(files.length, 17);
  assert.deepEqual(await fs.readdir(`${output}/${unit}`).then(names => names.sort()), files.map(file => path.parse(file).name).sort());
  groups[unit] = files.length;
  for (const [index, file] of files.entries()) {
    assert.equal(file, `Ranav aira unit ${unit} panos.${String(index).padStart(5, "0")}.png`);
    const source = `12k/${unit}/${file}`;
    originals += (await fs.stat(source)).size;
    const sourceMeta = await sharp(source).metadata();
    assert.equal(sourceMeta.width, 12288); assert.equal(sourceMeta.height, 6144);
    const folder = `${output}/${unit}/${path.parse(file).name}`;
    assert.deepEqual((await fs.readdir(folder)).sort(), ["meta.json", "preview.jpg", "tiles"]);
    const meta = JSON.parse(await fs.readFile(`${folder}/meta.json`, "utf8"));
    assert.deepEqual(meta, { width: 12288, height: 6144, cols: 16, rows: 8, tileWidth: 768,
      tileHeight: 768, preview: "preview.jpg", tileFormat: "jpg", tileUrl: "tiles/tile_{col}_{row}.jpg" });
    bytes += (await fs.stat(`${folder}/meta.json`)).size;
    const tileFiles = await fs.readdir(`${folder}/tiles`);
    const expectedTiles = Array.from({ length: 128 }, (_, index) => `tile_${index % 16}_${Math.floor(index / 16)}.jpg`);
    assert.deepEqual(tileFiles.sort(), expectedTiles.sort());
    const images = [{ file: `${folder}/preview.jpg`, size: [2000, 1000], tile: false },
      ...expectedTiles.map(name => ({ file: `${folder}/tiles/${name}`, size: [768, 768], tile: true }))];
    for (let start = 0; start < images.length; start += 8) {
      await Promise.all(images.slice(start, start + 8).map(async item => {
        const image = sharp(item.file, { failOn: "warning" });
        const imageMeta = await image.metadata();
        assert.equal(imageMeta.format, "jpeg");
        assert.deepEqual([imageMeta.width, imageMeta.height], item.size, item.file);
        if (item.tile) assert.equal(imageMeta.chromaSubsampling, "4:4:4");
        await image.raw().toBuffer();
        const stat = await fs.stat(item.file);
        bytes += stat.size;
      }));
    }
    tiles += 128; panoramas++;
  }
  console.log(`Verified unit ${unit}: ${files.length} panoramas`);
}
const report = { groups, panoramas, tiles, previews: panoramas, metadata: panoramas, files: tiles + 2 * panoramas,
  sourceBytes: originals, outputBytes: bytes, resolution: [12288, 6144], tileSize: 768, allJpegsDecoded: true };
await fs.mkdir("output/aira-interior-v2", { recursive: true });
await fs.writeFile("output/aira-interior-v2/verification.json", JSON.stringify(report, null, 2) + "\n");
console.log(JSON.stringify(report, null, 2));
