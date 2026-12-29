import assert from "node:assert/strict";
import catalog from "../data/aira-interior-tours.json";
import { getAiraInteriorPanoBasePath } from "../lib/aira-interior-assets";

const origin = process.argv[2] ?? "http://localhost:3000";
const v2Stacks = catalog.stacks;
async function requestMedia(url: string, method = "GET", corsOrigin = new URL(origin).origin) {
  const response = await fetch(url, { method, headers: { Origin: corsOrigin }, signal: AbortSignal.timeout(30_000) });
  assert.equal(response.status, 200, url);
  assert([corsOrigin, "*"].includes(response.headers.get("access-control-allow-origin") ?? ""), `CORS: ${url}`);
  return response;
}
async function main() {
  let metadata = 0, previews = 0, tiles = 0, routes = 0;
  const media = v2Stacks.flatMap(stack => Array.from({ length: stack.count }, (_, frame) => ({
    base: `${getAiraInteriorPanoBasePath(stack.folder, stack.assetRoot)}/${encodeURIComponent(`${stack.imagePrefix}${String(frame).padStart(5, "0")}`)}`,
    width: ["01", "02", "03"].includes(stack.stack) ? 8640 : 12288,
  })));
  for (let start = 0; start < media.length; start += 6) {
    await Promise.all(media.slice(start, start + 6).map(async ({ base, width }) => {
      const response = await requestMedia(`${base}/meta.json`);
      assert(response.headers.get("content-type")?.includes("application/json"));
      const meta = await response.json();
      assert.equal(meta.width, width); assert.equal(meta.height, width / 2);
      assert.equal(meta.cols, 16); assert.equal(meta.rows, 8);
      assert.equal(meta.tileWidth, width / 16); assert.equal(meta.tileHeight, width / 16); metadata++;
      await Promise.all(["preview.jpg", "tiles/tile_0_0.jpg", "tiles/tile_15_7.jpg"].map(async file => {
        const image = await requestMedia(`${base}/${file}`, "HEAD");
        assert(image.headers.get("content-type")?.includes("image/jpeg"));
        if (file === "preview.jpg") previews++; else tiles++;
      }));
    }));
  }
  for (const stack of v2Stacks) {
    const base = `${getAiraInteriorPanoBasePath(stack.folder, stack.assetRoot)}/${encodeURIComponent(`${stack.imagePrefix}00000`)}`;
    await requestMedia(`${base}/preview.jpg`, "HEAD", "https://ranav-aira.vercel.app");
  }
  for (let floor = 1; floor <= 12; floor++) for (const stack of catalog.stacks) {
    const unit = `${floor}${stack.stack}`;
    const response = await fetch(`${origin}/walkthrough?project=aira&unit=${unit}`, { signal: AbortSignal.timeout(120_000) });
    assert.equal(response.status, 200, unit);
    const html = await response.text();
    assert(html.includes(`data-aira-interior-unit="${unit}"`));
    const serialized = html.replaceAll('\\"', '"');
    const base = getAiraInteriorPanoBasePath(stack.folder, stack.assetRoot);
    assert(base.startsWith("https://cdn.sthyra.com/"));
    assert(serialized.includes(`"furnishedPanoBasePath":"${base}"`), `Wrong indoor root for ${unit}`);
    assert(!serialized.includes("Interior%20Panos%2012k"), `Old indoor media for ${unit}`);
    assert(serialized.includes('"balconyPanoBasePath":"https://cdn.sthyra.com/RANAV/AIRA/Panos/aira-balcony-panos-v1"'));
    assert(html.includes(`${base}/${encodeURIComponent(`${stack.imagePrefix}00000`)}/preview.jpg`), `Preview preload for ${unit}`);
    if (stack.assetRoot) assert(!serialized.includes("Ranav%20Aira%20unit-4%20Panos") && !serialized.includes("Ranav%20Aira%20unit-5%20Panos"));
    assert(!serialized.includes('"furnishedPanoBasePath":"/'));
    routes++;
  }
  console.log(JSON.stringify({ cdnMetadata: metadata, cdnPreviews: previews, sampledCdnTiles: tiles,
    unitRoutes: routes, v2Stacks: v2Stacks.map(stack => stack.stack), cors: true, balconyCdnUnchanged: true }));
}
void main().catch(error => { console.error(error); process.exitCode = 1; });
