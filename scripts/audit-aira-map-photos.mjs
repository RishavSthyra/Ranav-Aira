import assert from 'node:assert/strict';
import { readFile, mkdir, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const json = async name => JSON.parse(await readFile(path.join(root, 'data', name), 'utf8'));
let pois = process.argv.includes('--candidates')
  ? (await json('aira-extra-photo-sources.json')).filter(p => !p.reviewed).map(p => ({ ...p, image: `/images/poi/${p.filename}` }))
  : [...await json('poi.json'), ...await json('aira-osm-pois.json')].filter(p => p.image);
if (process.argv.includes('--available-only')) {
  const available = await Promise.all(pois.map(async p => { try { await stat(path.join(root, 'public', p.image)); return p; } catch { console.warn(`Not prepared yet: ${p.name}`); return null; } }));
  pois = available.filter(Boolean);
}
const out = path.join(root, 'output/aira-map/photo-audit');
await mkdir(out, { recursive: true });
const results = [];
for (let offset = 0; offset < pois.length; offset += 20) {
  const composites = [];
  for (const [index, poi] of pois.slice(offset, offset + 20).entries()) {
    const file = path.join(root, 'public', poi.image);
    const meta = await sharp(file).metadata();
    assert.equal(meta.compression, 'av1', poi.name);
    await sharp(file).raw().toBuffer();
    results.push({ id: poi.id, name: poi.name, width: meta.width, height: meta.height, bytes: (await stat(file)).size });
    const image = await sharp(file).resize(240, 160, { fit: 'contain', background: '#eee9df' }).jpeg().toBuffer();
    const label = `<svg width="240" height="40"><rect width="240" height="40" fill="#fff"/><text x="5" y="14" font-family="Arial" font-size="11">${poi.id}</text><text x="5" y="30" font-family="Arial" font-size="10">${poi.name.replaceAll('&', '&amp;').replaceAll('<', '&lt;').slice(0, 38)}</text></svg>`;
    composites.push({ input: image, left: index % 4 * 240, top: Math.floor(index / 4) * 200 });
    composites.push({ input: Buffer.from(label), left: index % 4 * 240, top: Math.floor(index / 4) * 200 + 160 });
  }
  await sharp({ create: { width: 960, height: Math.ceil(composites.length / 8) * 200, channels: 3, background: '#fff' } }).composite(composites).jpeg({ quality: 90 }).toFile(path.join(out, `sheet-${offset / 20 + 1}.jpg`));
}
await writeFile(path.join(out, 'images.json'), JSON.stringify(results, null, 2) + '\n');
console.log({ photos: pois.length, bytes: results.reduce((n, p) => n + p.bytes, 0), contactSheets: Math.ceil(pois.length / 20) });
