import assert from 'node:assert/strict';
import { readdir, readFile, mkdir, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import sharp from 'sharp';

const source = JSON.parse(await readFile('data/Whitefield_5km_Landscape_2026_03_VantageFixed_pano_walkthrough_data.json', 'utf8'));
const base = 'public/exterior-panos-v3';
const output = 'output/aira-exterior-v3';
await mkdir(output, { recursive: true });
assert.equal(source.length, 28);
assert.equal(new Set(source.map(n => n.id)).size, source.length);
const originals = (await readdir('12k')).filter(n => /\.png$/i.test(n)).sort();
assert.deepEqual(originals, source.map(n => `exterior panos.${String(n.frame).padStart(5, '0')}.png`));
let totalBytes = 0, tileCount = 0;
for (const [frame, node] of source.entries()) {
  assert.equal(node.frame, frame);
  assert.equal(node.id, `Exterior_PANO_Spline_F${String(frame).padStart(4, '0')}`);
  assert([node.x, node.y, node.z, node.yaw].every(Number.isFinite));
  assert.equal(node.z, 213);
  const folder = path.join(base, `exterior panos.${String(frame).padStart(5, '0')}`);
  const meta = JSON.parse(await readFile(path.join(folder, 'meta.json'), 'utf8'));
  assert.deepEqual([meta.width, meta.height, meta.cols, meta.rows, meta.tileWidth, meta.tileHeight], [12288, 6144, 16, 8, 768, 768]);
  const tiles = await readdir(path.join(folder, 'tiles'));
  assert.equal(tiles.length, 128);
  for (let row = 0; row < 8; row++) {
    await Promise.all(Array.from({ length: 16 }, async (_, col) => {
      const file = path.join(folder, 'tiles', `tile_${col}_${row}.jpg`);
      const { info } = await sharp(file, { failOn: 'warning' }).raw().toBuffer({ resolveWithObject: true });
      assert.equal(info.width, 768); assert.equal(info.height, 768);
      totalBytes += (await stat(file)).size; tileCount++;
    }));
  }
  const preview = await sharp(path.join(folder, 'preview.jpg')).metadata();
  assert.equal(preview.width, 2000); assert.equal(preview.height, 1000);
  console.log(`Verified frame ${frame}: 128 decoded tiles and preview`);
}
for (let start = 0; start < source.length; start += 7) {
  const composites = [];
  for (let i = start; i < Math.min(start + 7, source.length); i++) {
    const preview = await sharp(path.join(base, `exterior panos.${String(i).padStart(5, '0')}`, 'preview.jpg')).resize(1200, 600).toBuffer();
    const label = Buffer.from(`<svg width="1200" height="28"><rect width="1200" height="28" fill="#17221c"/><text x="12" y="20" font-family="sans-serif" font-size="18" fill="white">Frame ${i} | yaw ${source[i].yaw}</text></svg>`);
    composites.push({ input: label, left: 0, top: (i - start) * 628 }, { input: preview, left: 0, top: (i - start) * 628 + 28 });
  }
  await sharp({ create: { width: 1200, height: Math.min(7, source.length - start) * 628, channels: 3, background: '#17221c' } }).composite(composites).jpeg({ quality: 87 }).toFile(`${output}/previews-${start / 7 + 1}.jpg`);
}
await writeFile(`${output}/assets.json`, JSON.stringify({ panoramas: source.length, tileCount, tileBytes: totalBytes, decodedAllTiles: true }, null, 2));
console.log(JSON.stringify({ panoramas: source.length, tileCount, tileBytes: totalBytes }));
