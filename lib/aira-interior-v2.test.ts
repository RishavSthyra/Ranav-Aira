import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { buildAiraInteriorPanoData } from "./aira-interior-pano-data";
import { getAiraInventoryApartments } from "./aira-unit-inventory";
import { getAiraInteriorStack } from "./aira-interior-catalog";
import { getCachedSignedAssetUrl, getSignedAssetUrl, getSignedAssetUrls } from "../src/lib/signed-assets";
import { AIRA_INTERIOR_V2_PANO_BASE_PATH, isPublicAiraInteriorAsset } from "./aira-interior-assets";
import { PanoAssetStore } from "./exterior-tour/pano";
import { getDoorwayForwardLink } from "./interior-doorway-navigation";
import { degToRad } from "./exterior-tour/math";
import type { ExteriorPanoNodeSource } from "./exterior-tour/types";

const units = getAiraInventoryApartments();
function build(unit: string) {
  const apartment = units.find(item => item.flatNumber === unit)!;
  const stack = getAiraInteriorStack(unit)!;
  const source: ExteriorPanoNodeSource[] = JSON.parse(readFileSync(
    `data/UNIT ${stack.sourceUnit}/typical floors 02-12_interior pano_pano_walkthrough_data.json`, "utf8"));
  return { source, stack, tour: buildAiraInteriorPanoData(apartment, source) };
}

test("all 24 unit-04/05 routes use exact CDN v2 basenames, counts and their existing own coordinates", () => {
  for (let floor = 1; floor <= 12; floor++) for (const number of [4, 5]) {
    const { source, stack, tour } = build(`${floor}0${number}`);
    assert.equal(stack.count, 17);
    assert.equal(tour.config.furnishedPanoBasePath, `${AIRA_INTERIOR_V2_PANO_BASE_PATH}/${number}`);
    assert.equal(tour.interiorPending, false);
    assert.equal(tour.config.furnishedNodes.length, stack.count);
    assert.equal(tour.minimap.visibleNodeIds?.length, 13);
    for (const [frame, node] of tour.config.furnishedNodes.entries()) {
      const original = source.find(item => item.frame === (stack.coordinateFrameOverrides?.[frame] ?? (number === 4 ? 44 : 15) + frame))!;
      assert.deepEqual(node, { ...original, id: number === 5 && frame === 16 ? `${original.id}_render00016` : original.id,
        panoId: `Ranav aira unit ${number} panos.${String(frame).padStart(5, "0")}`,
        image_filename: `Ranav aira unit ${number} panos.${String(frame).padStart(5, "0")}.png` });
    }
  }
  for (const unit of ["101", "202", "1203"]) {
    assert(build(unit).tour.config.furnishedPanoBasePath.startsWith("https://cdn.sthyra.com/"));
  }
});

test("CDN v2 metadata, preview and every tile bypass signing and never request local/old indoor media", async context => {
  const requested: string[] = [];
  context.mock.method(globalThis, "fetch", async (input: unknown) => {
    const url = String(input); requested.push(url);
    assert(url.startsWith(`${AIRA_INTERIOR_V2_PANO_BASE_PATH}/`));
    assert(url.endsWith("/meta.json"));
    return Response.json({ width: 12288, height: 6144, cols: 16, rows: 8, tileWidth: 768,
      tileHeight: 768, preview: "preview.jpg", tileFormat: "jpg", tileUrl: "tiles/tile_{col}_{row}.jpg" });
  });
  for (const unit of ["404", "405"]) {
    const { tour } = build(unit);
    const base = tour.config.furnishedPanoBasePath;
    const store = new PanoAssetStore(base);
    for (const node of tour.config.furnishedNodes) {
      assert(node.panoId);
      const root = `${base}/${node.panoId}`;
      const metadata = `${root}/meta.json`;
      assert.deepEqual(await getSignedAssetUrls([metadata]), { [metadata]: metadata });
      const pano = await store.getPanorama(node.panoId, true);
      assert.equal(pano.previewUrl, `${root}/preview.jpg`);
      const tiles = Object.values(await store.getSignedTileUrlMap(node.panoId, pano.meta));
      assert.equal(tiles.length, 128);
      assert(tiles.every(url => url.startsWith(`${root}/tiles/`)));
    }
  }
  assert.equal(requested.length, 34);
  const preview = `${AIRA_INTERIOR_V2_PANO_BASE_PATH}/5/Ranav%20aira%20unit%205%20panos.00016/preview.jpg`;
  assert(isPublicAiraInteriorAsset(preview));
  assert(!isPublicAiraInteriorAsset(`${AIRA_INTERIOR_V2_PANO_BASE_PATH}-other/private.jpg`));
  assert.equal(getCachedSignedAssetUrl(preview), preview);
  assert.equal(await getSignedAssetUrl(preview), preview);
});

test("missing CDN v2 media fails without substituting a local, old cloud or another unit's render", async context => {
  const requested: string[] = [];
  context.mock.method(globalThis, "fetch", async (input: unknown) => {
    requested.push(String(input)); return new Response("Not found", { status: 404 });
  });
  const { tour } = build("405");
  const store = new PanoAssetStore(tour.config.furnishedPanoBasePath);
  await assert.rejects(store.getPanorama(tour.config.furnishedNodes[0].panoId!), /Failed to load pano meta/);
  assert.equal(requested.length, 1);
  assert(requested[0].startsWith(`${AIRA_INTERIOR_V2_PANO_BASE_PATH}/5/`));
});

test("unit 05's corridor, bathroom and Bedroom 3 are reachable only at their rendered openings", () => {
  const { tour } = build("405");
  const ids = new Set(tour.config.furnishedNodes.map(node => node.id));
  for (const link of tour.doorwayNavigation.links) {
    assert(ids.has(link.fromId)); assert(ids.has(link.toId));
    assert.equal(getDoorwayForwardLink(tour.doorwayNavigation, link.fromId,
      { yaw: degToRad(link.yawDegrees), pitch: 0 })?.toId, link.toId);
  }
  assert.equal(tour.labels[tour.config.furnishedNodes[3].id], "Kitchen alternate view");
  assert.equal(tour.labels[tour.config.furnishedNodes[10].id], "Bedroom 2 bathroom");
  assert.equal(tour.labels[tour.config.furnishedNodes[11].id], "Bedroom corridor");
  assert.equal(tour.labels[tour.config.furnishedNodes[12].id], "Common bathroom");
  assert.equal(tour.labels[tour.config.furnishedNodes[13].id], "Bedroom 3");
  assert.equal(getDoorwayForwardLink(tour.doorwayNavigation, tour.config.furnishedNodes[1].id,
    { yaw: degToRad(169), pitch: 0 })?.toId, tour.config.furnishedNodes[11].id);
  assert.equal(getDoorwayForwardLink(tour.doorwayNavigation, tour.config.furnishedNodes[1].id,
    { yaw: 0, pitch: 0 })?.toId, tour.config.furnishedNodes[2].id,
    "Kitchen accepts the same forward direction without aiming at precisely -13 degrees");
});

test("the 17th unit-05 entrance alternative reuses a supplied camera without inventing frame 31", () => {
  const { source, tour } = build("405");
  assert(!source.some(node => node.frame === 31));
  const first = tour.config.furnishedNodes[0], last = tour.config.furnishedNodes[16];
  assert.notEqual(first.id, last.id);
  assert.equal(new Set(tour.config.furnishedNodes.map(node => node.id)).size, 17);
  for (const key of ["frame", "x", "y", "z", "yaw", "pitch", "roll", "forward_vector", "right_vector", "left_vector"] as const)
    assert.deepEqual(first[key], last[key]);
  assert.equal(tour.frameMapping[16].sourceFrame, 15);
  assert.equal(tour.frameMapping[16].sourceId, first.id);
  assert.equal(tour.frameMapping[16].nodeId, last.id);
});

test("no runtime interior asset root depends on local files or the development environment", () => {
  for (const unit of units) assert.match(build(unit.flatNumber).tour.config.furnishedPanoBasePath,
    /^https:\/\/cdn\.sthyra\.com\/RANAV\/AIRA\/Panos\//);
  for (const file of ["lib/server/aira-interior-panos.ts", "lib/aira-interior-assets.ts"])
    assert.doesNotMatch(readFileSync(file, "utf8"), /NODE_ENV|node:fs|["']\/aira-interior-panos-v2/);
});
