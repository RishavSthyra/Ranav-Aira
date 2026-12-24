import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, statSync } from "node:fs";
import path from "node:path";
import { airaExteriorNodes, airaExteriorScenes, AIRA_EXTERIOR_PANO_BASE_PATH, AIRA_EXTERIOR_INITIAL_PREVIEW } from "../../data/airaExteriorTour";
import source from "../../data/Aira by Ranav - Final Assets Relinked - Optimized Instanced Landscape - Restored Forest Sizes_pano_walkthrough_data.json";
import { buildExteriorTourGraph, getSequentialNodeIds } from "./nodes";
import { buildPhotoSpherePanorama, buildTileDescriptors, canUseTiledPanorama } from "./pano";
import type { PanoMeta } from "./types";
import { getAiraExteriorPanoFolder } from "./aira-assets";

test("AIRA uses confirmed frames 0–50 with their original positions and orientations", () => {
  const graph = buildExteriorTourGraph(airaExteriorNodes);
  assert.equal(graph.nodes.length, 51);
  assert.equal(airaExteriorScenes.length, 51);
  assert.deepEqual(source.map(node => node.frame), Array.from({length:51}, (_, frame) => frame));
  assert.equal(new Set(source.map(node => node.id)).size, 51);
  for (const [frame, node] of graph.nodes.entries()) {
    assert.deepEqual(airaExteriorNodes[frame], {
      ...source[frame],
      panoId: getAiraExteriorPanoFolder(frame),
    }, 'Exported position, facing axis, angles, and direction vectors are preserved');
    assert.equal(node.id, source[frame].id);
    assert.equal(node.panoId, getAiraExteriorPanoFolder(frame));
    assert.deepEqual(node.rawPosition, {x:source[frame].x,y:source[frame].y,z:source[frame].z});
    assert.equal(node.yaw, source[frame].yaw);
    assert(node.neighbors.length > 0, `Frame ${frame} has navigation targets`);
    assert(node.neighbors.every(neighbor => graph.byId[neighbor.id]));
    assert.equal(airaExteriorScenes[frame].primaryNodeId, node.id);
    assert.equal(getSequentialNodeIds(graph, node.id).nextId, graph.nodes[frame + 1]?.id ?? null);
  }
  assert.equal(graph.order.length, source.length, 'Every supplied position is included');
  assert.equal(AIRA_EXTERIOR_INITIAL_PREVIEW, 'https://cdn.sthyra.com/RANAV/AIRA/Panos/exterior-panos-v1/exterior panos.00000/preview.jpg');
  assert(airaExteriorScenes.every(scene => scene.image.startsWith(`${AIRA_EXTERIOR_PANO_BASE_PATH}/`)),
    'Scene thumbnails use Cloudflare, not local panorama URLs');
});

test("first scene opens at the approved viewer angle without modifying world orientation", () => {
  const start = airaExteriorScenes[0].startingPano;
  assert.equal(start.nodeId, 'Exterior_PANO_Spline_F0000');
  assert.equal(start.yaw, -2.864);
  assert.equal(start.angle, -2.864);
  assert.equal(start.viewYaw, -2.864);
  assert.equal(start.pitch, 3.0233);
  assert.equal(start.viewPitch, 3.0233);
  assert.equal(airaExteriorNodes[0].yaw, source[0].yaw);
  for (const scene of airaExteriorScenes.slice(1)) {
    const node = source.find(node => node.id === scene.primaryNodeId)!;
    assert.equal(scene.startingPano.viewYaw, node.yaw);
    assert.equal(scene.startingPano.viewPitch, node.pitch);
  }
});

test("all 51 AIRA previews and 6,528 high-resolution tiles map from source backups to Cloudflare URLs", () => {
  let tileCount = 0;
  for (const node of airaExteriorNodes) {
    const folder = path.join(process.cwd(), 'public/exterior-panos-v1', node.panoId!);
    const meta: PanoMeta = JSON.parse(readFileSync(path.join(folder, 'meta.json'), 'utf8'));
    assert.equal(meta.width, 12288);
    assert.equal(meta.height, 6144);
    assert.equal(meta.preview, 'preview.jpg', 'Parallel preview loading uses the verified filename');
    assert(canUseTiledPanorama(meta));
    assert(statSync(path.join(folder, meta.preview!)).size > 0);
    const pano = buildPhotoSpherePanorama(node.panoId!, meta, AIRA_EXTERIOR_PANO_BASE_PATH);
    assert.notEqual(typeof pano, 'string', 'High-resolution tiled rendering is retained');
    for (const tile of buildTileDescriptors(node.panoId!, meta, AIRA_EXTERIOR_PANO_BASE_PATH)) {
      assert(tile.url.startsWith(`${AIRA_EXTERIOR_PANO_BASE_PATH}/`));
      const relative = tile.url.slice(AIRA_EXTERIOR_PANO_BASE_PATH.length + 1);
      assert(statSync(path.join(process.cwd(), 'public/exterior-panos-v1', relative)).size > 0);
      tileCount++;
    }
  }
  assert.equal(tileCount, 6528);
});
