import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, statSync } from "node:fs";
import path from "node:path";
import source from "../../data/RANAV ATRA GROUND FLOOR INTERIOR_pano_walkthrough_data.json";
import { airaClubhouseNodes, airaClubhouseScenes, AIRA_CLUBHOUSE_PANO_BASE_PATH, AIRA_CLUBHOUSE_INITIAL_NODE_ID, AIRA_CLUBHOUSE_INITIAL_PREVIEW } from "../../data/airaClubhouseTour";
import { canAutomaticallyLoadPano } from "./clubhouse-assets";
import { AIRA_EXTERIOR_PANO_BASE_PATH } from "./aira-assets";
import { buildExteriorTourGraph, getSequentialNodeIds } from "./nodes";
import { buildTileDescriptors, canUseTiledPanorama } from "./pano";
import type { PanoMeta } from "./types";

test("clubhouse frames 1–50 map to supplied folders without changing exported coordinates", () => {
  assert.equal(airaClubhouseNodes.length, 50);
  const graph = buildExteriorTourGraph(airaClubhouseNodes);
  assert.equal(graph.order.length, 50);
  assert.equal(graph.byId['CLUBHOUSE_PANO_01_F0000'], undefined);
  assert.equal(getSequentialNodeIds(graph, AIRA_CLUBHOUSE_INITIAL_NODE_ID).previousId, null);
  for (const [index, node] of airaClubhouseNodes.entries()) {
    const frame = index + 1;
    assert.deepEqual(node, { ...source[frame], panoId: `CLUBHOUSE PANO.${String(frame).padStart(5, "0")}` });
    assert.equal(airaClubhouseScenes[index].primaryNodeId, node.id);
    assert(graph.byId[node.id].neighbors.length > 0);
    assert(graph.byId[node.id].neighbors.every(neighbor => neighbor.id !== 'CLUBHOUSE_PANO_01_F0000'));
  }
});

test("all clubhouse previews and 12K panorama tiles exist", () => {
  let count = 0;
  for (const node of airaClubhouseNodes) {
    const folder = path.join(process.cwd(), "public/clubhouse-panos-v1", node.panoId!);
    const meta: PanoMeta = JSON.parse(readFileSync(path.join(folder, "meta.json"), "utf8"));
    assert(canUseTiledPanorama(meta));
    assert(statSync(path.join(folder, meta.preview!)).size > 0);
    for (const tile of buildTileDescriptors(node.panoId!, meta, AIRA_CLUBHOUSE_PANO_BASE_PATH)) {
      assert(tile.url.startsWith(`${AIRA_CLUBHOUSE_PANO_BASE_PATH}/`));
      const relative = tile.url.slice(AIRA_CLUBHOUSE_PANO_BASE_PATH.length + 1);
      assert(statSync(path.join(process.cwd(), "public/clubhouse-panos-v1", relative)).size > 0);
      count++;
    }
  }
  assert.equal(count, 6400);
});

test("clubhouse previews and scene images use Cloudflare only", () => {
  assert.equal(AIRA_CLUBHOUSE_PANO_BASE_PATH, "https://cdn.sthyra.com/RANAV/AIRA/Panos/clubhouse-panos-v1");
  for (const scene of airaClubhouseScenes) assert(scene.image.startsWith(`${AIRA_CLUBHOUSE_PANO_BASE_PATH}/`));
});

test("clubhouse starts at frame 1 with the requested view and excludes frame 0 entirely", () => {
  assert.equal(AIRA_CLUBHOUSE_INITIAL_NODE_ID, "CLUBHOUSE_PANO_01_F0001");
  assert(AIRA_CLUBHOUSE_INITIAL_PREVIEW.endsWith('/CLUBHOUSE PANO.00001/preview.jpg'));
  const scene = airaClubhouseScenes.find(scene => scene.primaryNodeId === AIRA_CLUBHOUSE_INITIAL_NODE_ID)!;
  assert.equal(scene.startingPano.viewYaw, 17.9671);
  assert.equal(scene.startingPano.viewPitch, -9.6122);
  assert(!airaClubhouseNodes.some(node => node.id === 'CLUBHOUSE_PANO_01_F0000'));
  assert(!JSON.stringify(airaClubhouseScenes).includes('00000'));
  for (const node of airaClubhouseNodes) assert.equal(canAutomaticallyLoadPano(node.id, AIRA_CLUBHOUSE_PANO_BASE_PATH), node.frame !== 0);
  assert(canAutomaticallyLoadPano('Exterior_PANO_Spline_F0000', AIRA_EXTERIOR_PANO_BASE_PATH));
});
