import sharp from 'sharp';
import { readFile, mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const sources = JSON.parse(await readFile(path.join(root, 'data/poi-image-sources.json'), 'utf8'));
const destinations = [root, ...process.argv.slice(2).map(p => path.resolve(p))];
for (const destination of destinations) await mkdir(path.join(destination, 'public/images/poi'), { recursive: true });
for (const source of sources.filter(s => s.id >= 233 && s.id <= 247 && s.sourceImage)) {
  let converted;
  try {
    // Reuse validated local photos when syncing the showroom or resuming.
    converted = await readFile(path.join(root, 'public/images/poi', source.filename));
    await sharp(converted).metadata();
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
    const response = await fetch(source.sourceImage, { signal: AbortSignal.timeout(30000) });
    if (!response.ok) throw new Error(source.name + ': HTTP ' + response.status);
    const original = Buffer.from(await response.arrayBuffer());
    // Preserve the whole photo, including signage and any source watermark.
    converted = await sharp(original).rotate().resize({ width: 960, height: 640, fit: 'inside', withoutEnlargement: true }).avif({ quality: 52, effort: 6 }).toBuffer();
  }
  for (const destination of destinations) {
    await writeFile(path.join(destination, 'public/images/poi', source.filename), converted);
  }
  console.log(source.filename + ': ' + (converted.length / 1024).toFixed(1) + ' KiB');
}
