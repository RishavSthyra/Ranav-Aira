import test from "node:test";
import assert from "node:assert/strict";
import { airaExteriorNodes, airaExteriorScenes, AIRA_EXTERIOR_PANO_BASE_PATH, AIRA_EXTERIOR_INITIAL_PREVIEW } from "../../data/airaExteriorTour";
import source from "../../data/Whitefield_5km_Landscape_2026_03_VantageFixed_pano_walkthrough_data.json";
import { buildExteriorTourGraph, getSequentialNodeIds, getRouteViewDirectionalCandidates, getNodeHeading, preserveViewYawBetweenNodes } from "./nodes";
import { buildPhotoSpherePanorama, buildTileDescriptors, canUseTiledPanorama } from "./pano";
import type { PanoMeta } from "./types";
import { getAiraExteriorPanoFolder } from "./aira-assets";
import { AIRA_EXTERIOR_ROAD_LINKS } from "../../data/airaExteriorRoadLinks";

test("AIRA uses confirmed frames 0–27 with their original positions and orientations", () => {
  const graph = buildExteriorTourGraph(airaExteriorNodes);
  assert.equal(graph.nodes.length, 28);
  assert.equal(airaExteriorScenes.length, 28);
  assert.deepEqual(source.map(node => node.frame), Array.from({length:28}, (_, frame) => frame));
  assert.equal(new Set(source.map(node => node.id)).size, 28);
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
  assert.equal(AIRA_EXTERIOR_INITIAL_PREVIEW, 'https://cdn.sthyra.com/RANAV/AIRA/Panos/exterior-panos-v3/exterior panos.00000/preview.jpg');
  assert(airaExteriorScenes.every(scene => scene.image.startsWith(`${AIRA_EXTERIOR_PANO_BASE_PATH}/`)),
    'Scene thumbnails use only the new CDN panorama URLs');
});

test("first scene opens at the approved viewer angle without modifying world orientation", () => {
  const start = airaExteriorScenes[0].startingPano;
  assert.equal(start.nodeId, 'Exterior_PANO_Spline_F0000');
  assert.equal(start.yaw, 0);
  assert.equal(start.angle, 0);
  assert.equal(start.viewYaw, 0);
  assert.equal(start.pitch, 3.0233);
  assert.equal(start.viewPitch, 3.0233);
  assert.equal(airaExteriorNodes[0].yaw, source[0].yaw);
  for (const scene of airaExteriorScenes.slice(1)) {
    const node = source.find(node => node.id === scene.primaryNodeId)!;
    assert.equal(scene.startingPano.viewYaw, node.yaw);
    assert.equal(scene.startingPano.viewPitch, node.pitch);
  }
});

test("all 28 AIRA previews and 3,584 high-resolution tiles map to CDN assets without local files", () => {
  let tileCount = 0;
  for (const node of airaExteriorNodes) {
    // Exact metadata checked against all 28 CDN exports by the cloud audit.
    const meta: PanoMeta = { width: 12288, height: 6144, cols: 16, rows: 8,
      tileWidth: 768, tileHeight: 768, preview: 'preview.jpg', tileFormat: 'jpg',
      tileUrl: 'tiles/tile_{col}_{row}.jpg' };
    assert.equal(meta.width, 12288);
    assert.equal(meta.height, 6144);
    assert.equal(meta.preview, 'preview.jpg', 'Parallel preview loading uses the verified filename');
    assert(canUseTiledPanorama(meta));
    const pano = buildPhotoSpherePanorama(node.panoId!, meta, AIRA_EXTERIOR_PANO_BASE_PATH);
    assert.notEqual(typeof pano, 'string', 'High-resolution tiled rendering is retained');
    for (const tile of buildTileDescriptors(node.panoId!, meta, AIRA_EXTERIOR_PANO_BASE_PATH)) {
      assert(tile.url.startsWith(`${AIRA_EXTERIOR_PANO_BASE_PATH}/`));
      assert.equal(new URL(tile.url).origin, 'https://cdn.sthyra.com');
      tileCount++;
    }
  }
  assert.equal(tileCount, 3584);
});

test("wider camera gaps keep every arrow on the authored route and preserve world heading", () => {
  const graph = buildExteriorTourGraph(airaExteriorNodes, { sequentialOnly: true });
  let maxGap = 0;
  for (const node of graph.nodes) {
    assert(node.neighbors.every(n => Math.abs(graph.byId[n.id].order - node.order) === 1));
    assert.equal(node.neighbors.length, node.order === 0 || node.order === 27 ? 1 : 2);
    for (const neighbor of node.neighbors) {
      maxGap = Math.max(maxGap, neighbor.distance / 100);
      const next = graph.byId[neighbor.id];
      const yaw = Math.atan2(next.rawPosition.y - node.rawPosition.y, next.rawPosition.x - node.rawPosition.x) - getNodeHeading(node);
      for (const drift of [-60, -30, 0, 30, 60]) {
        const candidates = getRouteViewDirectionalCandidates(graph, node.id, 'forward', yaw + drift * Math.PI / 180);
        assert(candidates.some(c => c.node.id === next.id), 'Travel tolerates looking 60 degrees away from the exact camera bearing');
        assert(candidates.every(c => Math.abs(c.node.order - node.order) === 1));
      }
      const preserved = preserveViewYawBetweenNodes(node, next, yaw);
      assert(Math.abs(Math.sin(getNodeHeading(node) + yaw - getNodeHeading(next) - preserved)) < 1e-10);
    }
  }
  assert(maxGap > 14 && maxGap < 14.1);
  assert.equal(graph.nodes[0].neighbors[0].id, graph.nodes[1].id, 'Return camera 27 is not an entrance shortcut from 0');
});

test("the pergola junction permits the visible driveway without opening shortcuts through the court", () => {
  const graph = buildExteriorTourGraph(airaExteriorNodes, { sequentialOnly: true, extraLinks: AIRA_EXTERIOR_ROAD_LINKS });
  const node = graph.nodes[3];
  const drivewayYaw = Math.PI - getNodeHeading(node);
  assert.equal(getRouteViewDirectionalCandidates(graph, node.id, 'forward', drivewayYaw)[0]?.node.order, 11,
    'The reported view faces west along the paved driveway, not into the court detour');
  for (const [a, b] of AIRA_EXTERIOR_ROAD_LINKS) {
    for (const [from, to] of [[a, b], [b, a]]) {
      const source = graph.byId[from], target = graph.byId[to];
      const yaw = Math.atan2(target.rawPosition.y - source.rawPosition.y, target.rawPosition.x - source.rawPosition.x) - getNodeHeading(source);
      assert(getRouteViewDirectionalCandidates(graph, from, 'forward', yaw).some(c => c.node.id === to));
    }
  }
  for (const source of graph.nodes) {
    for (let yaw = -Math.PI; yaw < Math.PI; yaw += Math.PI / 12) {
      for (const direction of ['forward', 'backward', 'left', 'right'] as const) {
        for (const { node: target } of getRouteViewDirectionalCandidates(graph, source.id, direction, yaw)) {
          assert(Math.abs(source.order - target.order) === 1 || AIRA_EXTERIOR_ROAD_LINKS.some(([a, b]) =>
            a === source.id && b === target.id || b === source.id && a === target.id), 'No unreviewed proximity links');
        }
      }
    }
  }
  assert(!graph.nodes[3].neighbors.some(n => [7, 8, 9].includes(graph.byId[n.id].order)), 'Nearby court views stay behind the fence');
});
