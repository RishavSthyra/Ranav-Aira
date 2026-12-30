// Read-only website research: cache source HTML and image candidates outside the app.
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const out = path.join(root, 'output/aira-map/research');
await mkdir(out, { recursive: true });
if (process.argv.includes('--images')) {
  const urls = process.argv.slice(process.argv.indexOf('--images') + 1);
  const composites = [];
  for (const [i, url] of urls.entries()) {
    const response = await fetch(url, { signal: AbortSignal.timeout(20000) });
    if (!response.ok) throw new Error(`Sample ${i}: HTTP ${response.status}`);
    const sample = await sharp(Buffer.from(await response.arrayBuffer())).resize(300, 200, { fit: 'contain', background: '#eee' }).jpeg().toBuffer();
    composites.push({ input: sample, left: (i % 3) * 300, top: Math.floor(i / 3) * 225 });
    composites.push({ input: Buffer.from(`<svg width="300" height="25"><rect width="300" height="25" fill="white"/><text x="5" y="18" font-size="14">Sample ${i}</text></svg>`), left: i % 3 * 300, top: Math.floor(i / 3) * 225 + 200 });
    console.log(`${i}: ${url}`);
  }
  await sharp({ create: { width: 900, height: Math.ceil(urls.length / 3) * 225, channels: 3, background: '#fff' } }).composite(composites).jpeg({ quality: 90 }).toFile(path.join(out, 'photo-samples.jpg'));
  process.exit(0);
}
const decode = text => text.replaceAll('&amp;', '&').replaceAll('&#038;', '&');
await Promise.all(process.argv.slice(2).map(async input => {
  try {
    const response = await fetch(input, { signal: AbortSignal.timeout(25000), headers: { 'User-Agent': 'Mozilla/5.0 (compatible; AiraVenuePhotoResearch/1.0)' } });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const html = await response.text();
    const images = [...html.matchAll(/<img\b[^>]*>|<meta\b[^>]*(?:og:image|twitter:image)[^>]*>|url\([^)]*\)/gi)].map(match => {
      const tag = match[0];
      const attrs = Object.fromEntries([...tag.matchAll(/([\w:-]+)\s*=\s*["']([^"']*)["']/g)].map(m => [m[1], decode(m[2])]));
      const source = attrs['data-src'] || attrs.src || attrs.content || tag.match(/^url\(["']?([^"')]+)/)?.[1];
      if (!source || /^(data:|#)/.test(source)) return null;
      try { return { url: new URL(source, response.url).href, alt: attrs.alt || '' }; } catch { return null; }
    }).filter(Boolean).filter((item, i, all) => all.findIndex(other => other.url === item.url) === i);
    const key = new URL(input).hostname + new URL(input).pathname.replaceAll(/[^a-z0-9]/gi, '-');
    await writeFile(path.join(out, `${key}.html`), html);
    await writeFile(path.join(out, `${key}.json`), JSON.stringify({ input, resolved: response.url, images }, null, 2));
    console.log(JSON.stringify({ source: input, title: html.match(/<title[^>]*>([^<]+)/i)?.[1], images: images.filter(i => !/logo|icon|avatar|flag|whatsapp|loader|social|pixel|badge/i.test(i.url)).slice(0, 25) }));
  } catch (error) { console.error(`${input}: ${error.message}`); }
}));
