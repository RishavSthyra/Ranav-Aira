import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import source from "../../data/RANAV ATRA GROUND FLOOR INTERIOR NEW LOBBY_pano_walkthrough_data.json";
import { airaClubhouseNodes, airaClubhouseScenes, AIRA_CLUBHOUSE_PANO_BASE_PATH, AIRA_CLUBHOUSE_INITIAL_NODE_ID, AIRA_CLUBHOUSE_INITIAL_PREVIEW } from "../../data/airaClubhouseTour";
import { AIRA_CLUBHOUSE_AVAILABLE_FRAMES, canAutomaticallyLoadPano } from "./clubhouse-assets";
import { AIRA_EXTERIOR_PANO_BASE_PATH } from "./aira-assets";
import { buildExteriorTourGraph, getSequentialNodeIds } from "./nodes";
import { buildTileDescriptors, canUseTiledPanorama, PanoAssetStore } from "./pano";
import type { PanoMeta } from "./types";
import { getAiraClubhouseLocation } from "../../data/airaClubhouseLocations";

const meta: PanoMeta = {
  width: 8640, height: 4320, cols: 16, rows: 8, tileWidth: 540, tileHeight: 540,
  preview: "preview.jpg", tileFormat: "jpg", tileUrl: "tiles/tile_{col}_{row}.jpg",
};

test("every bottom-left clubhouse caption uses its reviewed room name and description", () => {
  const names = [
    "Clubhouse Entrance", "Billiards Lounge", "Reception", "Lobby Lounge", "Kids' Playroom",
    "Gym Entrance", "Gym", "Yoga Studio", "Residents' Lounge", "Clubhouse Corridor",
    "Waiting Lounge", "Pool Entrance", "Indoor Pool", "Poolside Lounge",
  ];
  assert.deepEqual(airaClubhouseScenes.map(scene => scene.name), names);
  for (const [index, scene] of airaClubhouseScenes.entries()) {
    const location = getAiraClubhouseLocation(index + 1);
    assert.equal(scene.description, location.description);
    assert.equal(scene.summary, location.name);
    assert(!/^Scene\s*\d+/i.test(scene.name));
    assert.notEqual(scene.description, "Explore the AIRA clubhouse ground floor.");
  }
  for (const frame of [0, 15, 16, NaN]) assert.throws(() => getAiraClubhouseLocation(frame), /Missing clubhouse location name/);
  const component = readFileSync("components/tour/ExteriorPanoWalkthrough.tsx", "utf8");
  assert.match(component, /data-walkthrough-location-shell[\s\S]*?<CurrentAmenityPanel\s+name=\{activeAmenity\?\.name/);
  assert.match(component, /<CurrentAmenityPanel[\s\S]*?description=\{activeAmenityDescription\}/);
});

test("replacement clubhouse frames 1–14 retain the new exported cameras and exact CDN folder names", () => {
  assert.equal(source.length, 17);
  assert.deepEqual(AIRA_CLUBHOUSE_AVAILABLE_FRAMES, Array.from({ length: 14 }, (_, index) => index + 1));
  assert.equal(airaClubhouseNodes.length, 14);
  const graph = buildExteriorTourGraph(airaClubhouseNodes);
  assert.equal(graph.order.length, 14);
  assert.equal(graph.byId['CLUBHOUSE_PANO_01_F0000'], undefined);
  assert.equal(getSequentialNodeIds(graph, AIRA_CLUBHOUSE_INITIAL_NODE_ID).previousId, null);
  assert.equal(getSequentialNodeIds(graph, graph.order.at(-1)!).nextId, null);
  for (const [index, node] of airaClubhouseNodes.entries()) {
    const frame = index + 1;
    assert.deepEqual(node, { ...source.find(candidate => candidate.frame === frame), panoId: `CLUBHOUSE 01.${String(frame).padStart(5, "0")}` });
    assert.equal(airaClubhouseScenes[index].primaryNodeId, node.id);
    assert(graph.byId[node.id].neighbors.length > 0);
    assert(graph.byId[node.id].neighbors.every(neighbor => graph.byId[neighbor.id]));
  }
  assert.deepEqual(airaClubhouseScenes[0].coordinate, { x: 407.062, y: -491.407, z: 8.661 });
});

test("all 1,792 tile URLs and all scene previews are V2 CDN-only without requiring local files", () => {
  assert.equal(AIRA_CLUBHOUSE_PANO_BASE_PATH, "https://cdn.sthyra.com/RANAV/AIRA/Panos/clubhouse-panos-v2");
  assert(canUseTiledPanorama(meta));
  const tiles = airaClubhouseNodes.flatMap(node => buildTileDescriptors(node.panoId!, meta, AIRA_CLUBHOUSE_PANO_BASE_PATH));
  assert.equal(tiles.length, 1792);
  assert.equal(new Set(tiles.map(tile => tile.url)).size, 1792);
  for (const tile of tiles) assert(tile.url.startsWith(`${AIRA_CLUBHOUSE_PANO_BASE_PATH}/CLUBHOUSE 01.`));
  for (const scene of airaClubhouseScenes) assert.equal(scene.image, `${AIRA_CLUBHOUSE_PANO_BASE_PATH}/${scene.startingPano.name}/preview.jpg`);
  const tour = readFileSync("data/airaClubhouseTour.ts", "utf8");
  assert.doesNotMatch(tour, /node:fs|public\/|clubhouse-panos-v1|CLUBHOUSE PANO\./);
});

test("clubhouse starts at replacement frame 1 and excludes every missing render from navigation and prefetch", () => {
  assert.equal(AIRA_CLUBHOUSE_INITIAL_NODE_ID, "CLUBHOUSE_PANO_01_F0001");
  assert.equal(AIRA_CLUBHOUSE_INITIAL_PREVIEW, `${AIRA_CLUBHOUSE_PANO_BASE_PATH}/CLUBHOUSE 01.00001/preview.jpg`);
  const scene = airaClubhouseScenes.find(scene => scene.primaryNodeId === AIRA_CLUBHOUSE_INITIAL_NODE_ID)!;
  assert.equal(scene.startingPano.viewYaw, 17.9671);
  assert.equal(scene.startingPano.viewPitch, -9.6122);
  for (let frame = 0; frame <= 50; frame++) {
    const nodeId = `CLUBHOUSE_PANO_01_F${String(frame).padStart(4, "0")}`;
    assert.equal(canAutomaticallyLoadPano(nodeId, AIRA_CLUBHOUSE_PANO_BASE_PATH), frame >= 1 && frame <= 14);
    assert.equal(canAutomaticallyLoadPano(nodeId, `${AIRA_CLUBHOUSE_PANO_BASE_PATH}/`), frame >= 1 && frame <= 14);
    assert.equal(airaClubhouseNodes.some(node => node.id === nodeId), frame >= 1 && frame <= 14);
  }
  assert(!canAutomaticallyLoadPano("unknown", AIRA_CLUBHOUSE_PANO_BASE_PATH));
  assert(canAutomaticallyLoadPano('Exterior_PANO_Spline_F0000', AIRA_EXTERIOR_PANO_BASE_PATH));
});

test("replacement metadata, previews and full-resolution tiles use the CDN without signing", async t => {
  const requests: string[] = [];
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async input => {
    const url = String(input);
    assert.match(url, /^https:\/\/cdn\.sthyra\.com\/RANAV\/AIRA\/Panos\/clubhouse-panos-v2\/CLUBHOUSE 01\.000(?:0[1-9]|1[0-4])\/meta\.json$/);
    requests.push(url);
    return Response.json(meta);
  };
  t.after(() => { globalThis.fetch = originalFetch; });
  const store = new PanoAssetStore(AIRA_CLUBHOUSE_PANO_BASE_PATH);
  for (const node of airaClubhouseNodes) {
    const resolved = await store.getPanorama(node.panoId!);
    assert.equal(resolved.previewUrl, `${AIRA_CLUBHOUSE_PANO_BASE_PATH}/${node.panoId}/preview.jpg`);
    assert.notEqual(typeof resolved.panorama, "string");
    if (typeof resolved.panorama !== "string") {
      assert.equal(resolved.panorama.width, 8640);
      assert.equal(resolved.panorama.tileUrl(15, 7), `${AIRA_CLUBHOUSE_PANO_BASE_PATH}/${node.panoId}/tiles/tile_15_7.jpg`);
    }
  }
  assert.equal(requests.length, 14);
});

test("a replacement CDN error never falls back to a local or V1 clubhouse asset", async t => {
  const originalFetch = globalThis.fetch;
  const requests: string[] = [];
  globalThis.fetch = async input => {
    requests.push(String(input));
    return new Response("Unavailable", { status: 503 });
  };
  t.after(() => { globalThis.fetch = originalFetch; });
  const store = new PanoAssetStore(AIRA_CLUBHOUSE_PANO_BASE_PATH);
  await assert.rejects(store.getPanorama("CLUBHOUSE 01.00001"), /Failed to load pano meta/);
  assert.deepEqual(requests, [`${AIRA_CLUBHOUSE_PANO_BASE_PATH}/CLUBHOUSE 01.00001/meta.json`]);
});
