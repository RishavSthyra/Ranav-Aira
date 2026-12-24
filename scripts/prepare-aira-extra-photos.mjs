import { readFile, stat, mkdir } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const sources = JSON.parse(await readFile(path.join(root, 'data/aira-extra-photo-sources.json'), 'utf8'));
const output = path.join(root, 'public/images/poi');
const refreshIds = new Set(process.argv.slice(2).map(Number));
await mkdir(output, { recursive: true });
for (const item of sources) {
  if (refreshIds.size && !refreshIds.has(item.id)) continue;
  if (!item.reviewed && !refreshIds.has(item.id)) continue;
  const file = path.join(output, item.filename);
  if (!refreshIds.has(item.id)) {
    try { await stat(file); continue; } catch {}
  }
  try {
    const response = await fetch(item.sourceImage, { signal: AbortSignal.timeout(20000) });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    await sharp(Buffer.from(await response.arrayBuffer())).rotate()
      .resize({ width: 960, height: 640, fit: 'inside', withoutEnlargement: true })
      .avif({ quality: 52, effort: 5 }).toFile(file);
    console.log(`Converted ${item.id}`);
  } catch (error) { console.error(`FAILED ${item.id}: ${error.message}`); process.exitCode = 1; }
}
