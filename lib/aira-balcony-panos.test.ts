import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import test from "node:test";
import manifest from "../data/aira-balcony-panos.json";
import { getAiraBalconies, getAiraBalconyHref, getAiraBalconyPlanPoints } from "./aira-balcony-catalog";
import { AIRA_BALCONY_PANO_BASE_PATH, isPublicAiraBalconyAsset } from "./aira-balcony-assets";
import { withAiraBalconies } from "./aira-balcony-panos";
import { getAiraInteriorStack } from "./aira-interior-catalog";
import { buildAiraInteriorPanoData } from "./aira-interior-pano-data";
import { getAiraInventoryApartments } from "./aira-unit-inventory";
import { buildInteriorTourGraph, isUnitBalconyNode } from "./interior-balcony-graph";
import { getDoorwayForwardLink } from "./interior-doorway-navigation";
import { PanoAssetStore } from "./exterior-tour/pano";
import { getSignedAssetUrl, getSignedAssetUrls } from "../src/lib/signed-assets";
import type { ExteriorPanoNodeSource } from "./exterior-tour/types";

const apartments = getAiraInventoryApartments();
function build(unitNumber: string) {
  const apartment = apartments.find(unit => unit.flatNumber === unitNumber)!;
  const stack = getAiraInteriorStack(unitNumber)!;
  const source: ExteriorPanoNodeSource[] = JSON.parse(readFileSync(
    `data/UNIT ${stack.sourceUnit}/typical floors 02-12_interior pano_pano_walkthrough_data.json`, "utf8"));
  const indoor = buildAiraInteriorPanoData(apartment, source);
  return { apartment, source, indoor, tour: withAiraBalconies(indoor, apartment) };
}

test("all 189 cameras preserve the exact CSV owner, floor, direction, source filename and padded ID", () => {
  const csv = readFileSync("data/aira-balcony-camera-index.csv");
  assert.equal(createHash("sha256").update(csv).digest("hex"), manifest.source.sha256);
  const rows = csv.toString().trim().split(/\r?\n/).slice(1).map(line => line.split(","));
  assert.equal(rows.length, 189); assert.equal(manifest.panoramas.length, 189);
  assert.equal(new Set(manifest.panoramas.map(pano => pano.panoId)).size, 189);
  for (const [index, [unit, floor, direction, camera, file, final, original]] of rows.entries()) {
    const pano = manifest.panoramas[index];
    assert.deepEqual([pano.unit, pano.floor, pano.direction, pano.camera, pano.file, pano.finalFilename, pano.originalFilename],
      [unit, Number(floor), direction, camera, file, final, original]);
    assert.equal(pano.slot * 12 + pano.floor, Number(camera));
    assert.equal(pano.panoId, file.replace(/\.png$/, ""));
  }
});

test("all 60 actual plans have every indexed blue POI, with first-floor exceptions and no invented cameras", () => {
  let views = 0;
  for (const unit of apartments) {
    const points = getAiraBalconyPlanPoints(unit.flatNumber, unit.specificationGroup!);
    const expected = (unit.floor === 1 ? [1, 2, 4, 3, 3] : [3, 2, 4, 3, 4])[Number(unit.flatNumber.slice(-2)) - 1];
    assert.equal(points.length, expected, unit.flatNumber);
    assert.equal(points.length, getAiraBalconies(unit.flatNumber).length);
    for (const point of points) {
      assert.equal(point.unit, unit.flatNumber); assert.equal(point.floor, unit.floor);
      assert(isUnitBalconyNode(point.id));
      assert(point.left > 0 && point.left < 100 && point.top > 0 && point.top < 100);
      assert.equal(new URL(getAiraBalconyHref(unit.flatNumber, point.camera), "https://example.test").searchParams.get("balcony"), point.camera);
    }
    views += points.length;
  }
  assert.equal(views, 189);
  assert.throws(() => getAiraBalconyHref("102", "013"), /does not belong/);
  assert.deepEqual(getAiraBalconies("__proto__"), []);
  assert.deepEqual(getAiraBalconies("1301"), []);
});

test("balconies use only their own floor-specific media and do not change indoor links or add wall-crossing shortcuts", () => {
  for (const apartment of apartments) {
    const { indoor, tour } = build(apartment.flatNumber);
    assert.deepEqual(tour.config.furnishedNodes, indoor.config.furnishedNodes);
    assert.deepEqual(tour.doorwayNavigation.links, indoor.doorwayNavigation.links);
    assert.deepEqual(tour.additionalNavigationPairs, indoor.additionalNavigationPairs);
    assert.equal(tour.minimap.image.src, apartment.floorPlanPreviewImage);
    const graph = buildInteriorTourGraph([...tour.config.furnishedNodes, ...tour.config.balconyNodes]);
    for (const node of tour.config.balconyNodes) {
      assert(node.image_filename.includes(`_UNIT${apartment.flatNumber}_`));
      assert(node.image_filename.startsWith(`AIRA_F${String(apartment.floor).padStart(2, "0")}_`));
      assert.deepEqual(graph.byId[node.id].neighbors, []);
      assert(tour.minimap.visibleNodeIds.includes(node.id));
      assert(tour.minimap.pointPositions[node.id]);
      assert.equal(getDoorwayForwardLink(tour.doorwayNavigation, node.id, { yaw: 0, pitch: 0 }), null);
      assert.equal(getDoorwayForwardLink(tour.doorwayNavigation, node.id, { yaw: Math.PI, pitch: 0 }), null);
    }
    assert.equal(tour.config.balconyPanoBasePath, AIRA_BALCONY_PANO_BASE_PATH);
  }
});

test("balconies are CDN-only in development and production with no local override or filesystem dependency", () => {
  const server = readFileSync("lib/server/aira-interior-panos.ts", "utf8");
  assert.doesNotMatch(server, /NODE_ENV|AIRA_BALCONY_LOCAL|node:fs|public\/aira-balcony-panos/);
  const assets = readFileSync("lib/aira-balcony-assets.ts", "utf8");
  assert.doesNotMatch(assets, /LOCAL_BASE_PATH|=\s*["']\/aira-balcony/);
  const extension = readFileSync("lib/aira-balcony-panos.ts", "utf8");
  assert.match(extension, /balconyPanoBasePath: AIRA_BALCONY_PANO_BASE_PATH/);
  assert.doesNotMatch(extension, /assetBasePath|process\.env|node:fs/);
  assert.equal(build("405").tour.config.balconyPanoBasePath, AIRA_BALCONY_PANO_BASE_PATH);
});

test("unit 05 uses all 17 new CDN indoor views on all floors while keeping its exact CDN balconies", () => {
  for (let floor = 1; floor <= 12; floor++) {
    const { tour, source } = build(`${floor}05`);
    assert.equal(tour.interiorPending, false);
    assert.equal(tour.config.furnishedNodes.length, 17);
    assert.equal(tour.config.furnishedPanoBasePath, "https://cdn.sthyra.com/RANAV/AIRA/Panos/aira-interior-panos-v2/5");
    tour.config.furnishedNodes.forEach((node, index) => {
      assert.equal(node.panoId, `Ranav aira unit 5 panos.${String(index).padStart(5, "0")}`);
      const original = source.find(original => original.frame === (index === 16 ? 15 : 15 + index))!;
      assert.equal(node.id, index === 16 ? `${original.id}_render00016` : original.id);
    });
    assert(tour.doorwayNavigation.links.length > 0);
    const indoorIds = new Set(tour.config.furnishedNodes.map(node => node.id));
    assert(tour.doorwayNavigation.links.every(link => indoorIds.has(link.fromId) && indoorIds.has(link.toId)));
    assert.equal(tour.balconyEntries.length, floor === 1 ? 3 : 4);
  }
  const viewer = readFileSync("components/tour/InteriorPanoWalkthrough.tsx", "utf8");
  assert.match(viewer, /Promise\.allSettled\(candidates/);
  assert.match(viewer, /allNodes\.filter\(\(item\) => availableNodeIds\.has\(item\.id\)\)/);
  assert.match(viewer, /tone: configuredBalconyNodeIds\.has\(node\.id\) \? "blue" : "gold"/);
});

test("public balcony metadata, previews and all tile URLs bypass private signing", async context => {
  let requests = 0;
  context.mock.method(globalThis, "fetch", async (input: unknown) => {
    const url = String(input); assert(url.startsWith(`${AIRA_BALCONY_PANO_BASE_PATH}/`));
    assert(url.endsWith("/meta.json")); requests++;
    return Response.json({ width: 8640, height: 4320, cols: 16, rows: 8,
      tileWidth: 540, tileHeight: 540, preview: "preview.jpg", tileFormat: "jpg", tileUrl: "tiles/tile_{col}_{row}.jpg" });
  });
  const node = build("1205").tour.config.balconyNodes[0];
  assert(node.panoId);
  const base = `${AIRA_BALCONY_PANO_BASE_PATH}/${node.panoId}`;
  assert(isPublicAiraBalconyAsset(`${base}/meta.json`));
  assert(!isPublicAiraBalconyAsset(`${AIRA_BALCONY_PANO_BASE_PATH}-other/private.jpg`));
  assert.equal(await getSignedAssetUrl(`${base}/preview.jpg`), `${base}/preview.jpg`);
  assert.deepEqual(await getSignedAssetUrls([`${base}/preview.jpg`]), { [`${base}/preview.jpg`]: `${base}/preview.jpg` });
  const store = new PanoAssetStore(AIRA_BALCONY_PANO_BASE_PATH);
  const pano = await store.getPanorama(node.panoId, true);
  assert.equal(pano.previewUrl, `${base}/preview.jpg`);
  assert(typeof pano.panorama !== "string");
  assert.equal(pano.panorama.tileUrl(15, 7), `${base}/tiles/tile_15_7.jpg`);
  const tiles = await store.getSignedTileUrlMap(node.panoId, pano.meta);
  assert.equal(Object.keys(tiles).length, 128);
  assert(Object.values(tiles).every(url => url.startsWith(base + "/tiles/")));
  assert.equal(requests, 1);
});

test("blue floor-plan links stay outside the enlarge button and track the image in both plan views", () => {
  const panel = readFileSync("components/SelectedFlatDetailsPanel.tsx", "utf8");
  assert.match(panel, /className=\{styles\.planEnlarge\}/);
  assert.match(panel, /<\/button>\s*\{status === "loaded"[\s\S]*?pointer-events-none[\s\S]*?<AiraBalconyPlanHotspots/);
  const layout = readFileSync("components/MasterPlanLayout.tsx", "utf8");
  assert.match(layout, /will-change-transform \[container-type:size\]/);
  assert.match(layout, /<AiraBalconyPlanHotspots unitNumber=\{apartment\.flatNumber\}/);
  const hotspots = readFileSync("components/AiraBalconyPlanHotspots.tsx", "utf8");
  assert.match(hotspots, /bg-sky-400/);
  assert.match(hotspots, /h-8 w-8/);
  assert.match(hotspots, /prefetch=\{false\}/);
  assert.match(hotspots, /onPointerDown=\{event => event\.stopPropagation\(\)\}/);
});
