import assert from "node:assert/strict";
import catalog from "../data/aira-interior-tours.json";
import { getAiraInteriorPanoBasePath } from "../lib/aira-interior-assets";

const origin = process.argv[2] ?? "http://localhost:3000";
const headers = { Origin: origin };
let metadata = 0, previews = 0, sampledTiles = 0;
const cloudStacks = catalog.stacks.filter(stack => !stack.assetRoot);
const queue = cloudStacks.flatMap(stack => Array.from({ length: stack.count }, (_, frame) => ({
  base: `${getAiraInteriorPanoBasePath(stack.folder)}/${encodeURIComponent(`${stack.imagePrefix}${String(frame).padStart(5, "0")}`)}`,
})));

async function request(url: string, method = "GET") {
  const response = await fetch(url, { method, headers, signal: AbortSignal.timeout(30_000) });
  assert.equal(response.status, 200, url);
  assert([origin, "*"].includes(response.headers.get("access-control-allow-origin") ?? ""), `CORS: ${url}`);
  return response;
}

async function checkPano(base: string) {
  const response = await request(`${base}/meta.json`);
  assert(response.headers.get("content-type")?.includes("application/json"));
  const meta = await response.json();
  assert.deepEqual(meta, {
    width: 12288, height: 6144, cols: 16, rows: 8, tileWidth: 768,
    tileHeight: 768, preview: "preview.jpg", tileFormat: "jpg", tileUrl: "tiles/tile_{col}_{row}.jpg",
  }, base);
  metadata++;
  for (const file of [meta.preview, "tiles/tile_0_0.jpg", "tiles/tile_15_7.jpg"]) {
    const image = await request(`${base}/${file}`, "HEAD");
    assert(image.headers.get("content-type")?.includes("image/jpeg"));
    assert(Number(image.headers.get("content-length")) > 0);
    if (file === meta.preview) previews++; else sampledTiles++;
  }
}

async function main() {
  let index = 0;
  await Promise.all(Array.from({ length: 6 }, async () => {
    while (index < queue.length) await checkPano(queue[index++].base);
  }));
  assert.equal(metadata, cloudStacks.reduce((sum, stack) => sum + stack.count, 0));
  const units = cloudStacks.map(stack => `4${stack.stack}`);
  for (const [index, unit] of units.entries()) {
    const response = await fetch(new URL(`/walkthrough?project=aira&unit=${unit}`, origin), {
      signal: AbortSignal.timeout(45_000),
    });
    assert.equal(response.status, 200, unit);
    const html = await response.text();
    assert(html.includes(getAiraInteriorPanoBasePath(cloudStacks[index].folder)), `Cloud config missing for ${unit}`);
    assert(html.includes('crossorigin="anonymous"'), `Cross-origin preview preload missing for ${unit}`);
    assert(!html.includes('href="/Interior%20Panos%2012k/'), `Local pano preload for ${unit}`);
  }
  console.log(JSON.stringify({ metadata, previews, sampledTiles, cors: true, cloudRoutes: units,
    note: "The original CDN-backed indoor stacks are checked here. Updated CDN unit 04/05 media and routes are checked by verify-aira-interior-v2-routes.ts; balconies retain their separate CDN configuration." }, null, 2));
}

void main().catch(error => { console.error(error); process.exitCode = 1; });
