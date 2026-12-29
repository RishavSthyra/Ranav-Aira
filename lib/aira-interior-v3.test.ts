import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { buildAiraInteriorPanoData } from "./aira-interior-pano-data";
import { getAiraInventoryApartments } from "./aira-unit-inventory";
import { getAiraInteriorStack } from "./aira-interior-catalog";
import { AIRA_INTERIOR_PANO_BASE_PATH, isPublicAiraInteriorAsset } from "./aira-interior-assets";
import { getSignedAssetUrls } from "../src/lib/signed-assets";
import { PanoAssetStore } from "./exterior-tour/pano";
import type { ExteriorPanoNodeSource } from "./exterior-tour/types";

const apartments = getAiraInventoryApartments();
const expected = [
  { unit: 1, prefix: "AIRA UNIT 1 INTERIOR PANOS.", count: 15, start: 0 },
  { unit: 2, prefix: "AIRA INTERIOR UNIT 2  PANOS.", count: 16, start: 30 },
  { unit: 3, prefix: "AIRA INTERIOR UNIT 3 PANOS.", count: 15, start: 60 },
];
function build(unit: string) {
  const apartment = apartments.find(item => item.flatNumber === unit)!;
  const stack = getAiraInteriorStack(unit)!;
  const source: ExteriorPanoNodeSource[] = JSON.parse(readFileSync(
    `data/UNIT ${stack.sourceUnit}/typical floors 02-12_interior pano_pano_walkthrough_data.json`, "utf8"));
  return { stack, source, tour: buildAiraInteriorPanoData(apartment, source) };
}

test("all 36 type-01/02/03 routes use the exact replacement CDN names and original coordinates", () => {
  assert.equal(AIRA_INTERIOR_PANO_BASE_PATH, "https://cdn.sthyra.com/RANAV/AIRA/Panos/aira-interior-panos-v2");
  for (let floor = 1; floor <= 12; floor++) for (const group of expected) {
    const { stack, source, tour } = build(`${floor}0${group.unit}`);
    assert.equal(stack.folder, String(group.unit));
    assert.equal(stack.imagePrefix, group.prefix);
    assert.equal(stack.count, group.count);
    assert.equal(tour.config.furnishedPanoBasePath, `${AIRA_INTERIOR_PANO_BASE_PATH}/${group.unit}`);
    assert.equal(tour.config.furnishedNodes.length, group.count);
    assert.equal(tour.minimap.visibleNodeIds?.length, 13);
    for (const [frame, node] of tour.config.furnishedNodes.entries()) {
      const original = source.find(item => item.frame === group.start + frame)!;
      assert.deepEqual(node, { ...original, panoId: `${group.prefix}${String(frame).padStart(5, "0")}`,
        image_filename: `${group.prefix}${String(frame).padStart(5, "0")}.png` });
      assert.equal(tour.frameMapping[frame].sourceFrame, original.frame);
    }
  }
});

test("the additional type-02 entrance uses supplied frame 45, without invented coordinates or duplicate POIs", () => {
  const { source, tour } = build("402");
  const final = tour.config.furnishedNodes[15];
  assert.equal(tour.labels[final.id], "Entrance alternate view");
  assert.equal(tour.frameMapping[15].sourceId, source.find(item => item.frame === 45)!.id);
  assert.equal(final.frame, 45);
  assert.equal(tour.minimap.pointPositions?.[final.id], undefined);
  assert(tour.doorwayNavigation.links.some(link => link.fromId === final.id && link.toId === tour.config.furnishedNodes[1].id));
  assert.equal(new Set(tour.config.furnishedNodes.map(node => node.id)).size, 16);
});

test("every new pano preview and tile is public CDN-only and uses the real 8640px metadata", async context => {
  let requests = 0;
  context.mock.method(globalThis, "fetch", async (input: unknown) => {
    assert(String(input).startsWith(`${AIRA_INTERIOR_PANO_BASE_PATH}/`));
    assert(String(input).endsWith("/meta.json"));
    requests++;
    return Response.json({ width: 8640, height: 4320, cols: 16, rows: 8, tileWidth: 540,
      tileHeight: 540, preview: "preview.jpg", tileFormat: "jpg", tileUrl: "tiles/tile_{col}_{row}.jpg" });
  });
  for (const group of expected) {
    const { tour } = build(`40${group.unit}`);
    const base = tour.config.furnishedPanoBasePath;
    const store = new PanoAssetStore(base);
    for (const node of tour.config.furnishedNodes) {
      const root = `${base}/${node.panoId}`;
      assert(isPublicAiraInteriorAsset(`${root}/meta.json`));
      assert.deepEqual(await getSignedAssetUrls([`${root}/meta.json`]), { [`${root}/meta.json`]: `${root}/meta.json` });
      const pano = await store.getPanorama(node.panoId!, true);
      assert.equal(pano.meta.tileWidth, 540);
      assert.equal(pano.previewUrl, `${root}/preview.jpg`);
      const tiles = Object.values(await store.getSignedTileUrlMap(node.panoId!, pano.meta));
      assert.equal(tiles.length, 128);
      assert(tiles.every(url => url.startsWith(`${root}/tiles/`)));
    }
  }
  assert.equal(requests, 46);
});

test("missing type-01/02/03 CDN files fail without trying local files, old CDN names or other units", async context => {
  const requested: string[] = [];
  context.mock.method(globalThis, "fetch", async (input: unknown) => {
    requested.push(String(input));
    return new Response("Not found", { status: 404 });
  });
  for (const group of expected) {
    const { tour } = build(`40${group.unit}`);
    const store = new PanoAssetStore(tour.config.furnishedPanoBasePath);
    await assert.rejects(store.getPanorama(tour.config.furnishedNodes[0].panoId!), /Failed to load pano meta/);
  }
  assert.equal(requested.length, 3);
  requested.forEach((url, index) => assert(url.startsWith(`${AIRA_INTERIOR_PANO_BASE_PATH}/${index + 1}/`)));
  assert(!requested.some(url => /Interior%20Panos%2012k|aira-interior-panos-v3/.test(url)));
});
