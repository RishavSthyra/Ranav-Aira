import assert from "node:assert/strict";
import test from "node:test";
import {
  buildTileDescriptors,
  PanoAssetStore,
  selectPriorityTiles,
} from "./pano";
import type { PanoMeta } from "./types";
import { AIRA_CLUBHOUSE_PANO_BASE_PATH } from "./clubhouse-assets";
import { AIRA_EXTERIOR_PANO_BASE_PATH } from "./aira-assets";

const meta: PanoMeta = {
  width: 4096,
  height: 2048,
  cols: 4,
  rows: 2,
  tiles: [{ col: 1, row: 0, file: "custom-name.webp" }],
};

test("public clubhouse metadata, previews and tiles stay on the CDN without signing or local fallback", async (t) => {
  const originalFetch = globalThis.fetch;
  const requested: string[] = [];
  globalThis.fetch = async input => {
    const url = String(input);
    assert(url.startsWith(`${AIRA_CLUBHOUSE_PANO_BASE_PATH}/`));
    assert(url.endsWith('/meta.json'));
    requested.push(url);
    return Response.json(meta);
  };
  t.after(() => { globalThis.fetch = originalFetch; });
  const store = new PanoAssetStore(AIRA_CLUBHOUSE_PANO_BASE_PATH);
  const resolved = await store.getPanorama('CLUBHOUSE 01.00001');
  assert.equal(requested.length, 1);
  assert.equal(resolved.previewUrl, `${AIRA_CLUBHOUSE_PANO_BASE_PATH}/CLUBHOUSE 01.00001/preview.jpg`);
  assert.notEqual(typeof resolved.panorama, 'string');
  if (typeof resolved.panorama !== 'string') assert(resolved.panorama.tileUrl(1, 0)?.startsWith(AIRA_CLUBHOUSE_PANO_BASE_PATH));
  const tiles = await store.getSignedTileUrlMap('CLUBHOUSE 01.00001', meta);
  assert(Object.values(tiles).every(url => url.startsWith(`${AIRA_CLUBHOUSE_PANO_BASE_PATH}/`)));
});

test("public AIRA exterior metadata, previews and all 128 tiles use CDN only without signing", async (t) => {
  const originalFetch = globalThis.fetch;
  const requests: string[] = [];
  const exteriorMeta: PanoMeta = {
    width: 12288, height: 6144, cols: 16, rows: 8,
    tileWidth: 768, tileHeight: 768, preview: "preview.jpg",
    tileFormat: "jpg", tileUrl: "tiles/tile_{col}_{row}.jpg",
  };
  const folder = "exterior panos.00000";
  const base = `${AIRA_EXTERIOR_PANO_BASE_PATH}/${folder}`;
  assert.equal(new URL(base).origin, "https://cdn.sthyra.com");
  globalThis.fetch = async input => {
    const url = String(input);
    requests.push(url);
    assert.equal(url, `${base}/meta.json`, "Never call signing APIs or the old CDN batch");
    return Response.json(exteriorMeta);
  };
  t.after(() => { globalThis.fetch = originalFetch; });
  const store = new PanoAssetStore(AIRA_EXTERIOR_PANO_BASE_PATH);
  const resolved = await store.getPanorama(folder);
  assert.equal(resolved.previewUrl, `${base}/preview.jpg`);
  assert.notEqual(typeof resolved.panorama, "string");
  if (typeof resolved.panorama !== "string") {
    assert.equal(resolved.panorama.width, 12288);
    assert.equal(resolved.panorama.tileUrl(15, 7), `${base}/tiles/tile_15_7.jpg`);
  }
  const tiles = await store.getSignedTileUrlMap(folder, exteriorMeta);
  assert.equal(Object.keys(tiles).length, 128);
  assert(Object.values(tiles).every(url => url.startsWith(`${base}/tiles/`)));
  const previewOnly = await store.getPanorama(folder, false);
  assert.equal(previewOnly.panorama, `${base}/preview.jpg`);
  assert.deepEqual(requests, [`${base}/meta.json`], "Metadata remains cached; public images need no signing requests");
});

test("an active exterior CDN error is surfaced without falling back locally or to an older batch", async (t) => {
  const originalFetch = globalThis.fetch;
  const requests: string[] = [];
  globalThis.fetch = async input => {
    const url = String(input);
    requests.push(url);
    assert(url.startsWith(`${AIRA_EXTERIOR_PANO_BASE_PATH}/`));
    return new Response("Unavailable", { status: 503 });
  };
  t.after(() => { globalThis.fetch = originalFetch; });
  const store = new PanoAssetStore(AIRA_EXTERIOR_PANO_BASE_PATH);
  await assert.rejects(store.getPanorama("exterior panos.00000"), /Failed to load pano meta/);
  assert.equal(requests.length, 1);
});

test("panorama loading shares requests, batches signing, and retries failures", async (t) => {
  const originalFetch = globalThis.fetch;
  const metadataRequests: string[] = [];
  const signingBatches: string[][] = [];
  let failMetadataOnce = false;
  let failSigningOnce = false;

  globalThis.fetch = async (input, init) => {
    const url = String(input);
    if (url.startsWith("/api/sign-asset")) {
      const keys: string[] = init?.method === "POST"
        ? JSON.parse(String(init.body)).keys
        : [new URL(url, "http://localhost").searchParams.get("key")!];
      if (init?.method === "POST") {
        signingBatches.push(keys);
        if (failSigningOnce) {
          failSigningOnce = false;
          return Response.json({ error: "Temporary signing failure" }, { status: 503 });
        }
      }
      const urls = Object.fromEntries(keys.map((key) => [key, `https://assets.example/${key}`]));
      return Response.json(init?.method === "POST" ? { urls } : { url: urls[keys[0]] });
    }
    assert(url.endsWith("/meta.json"), `Unexpected asset download: ${url}`);
    metadataRequests.push(url);
    if (failMetadataOnce) {
      failMetadataOnce = false;
      return new Response("Unavailable", { status: 503 });
    }
    return Response.json(meta);
  };
  t.after(() => { globalThis.fetch = originalFetch; });

  await t.test("reuses availability metadata and one in-flight panorama request", async () => {
    const store = new PanoAssetStore("pano-test/shared/");
    await Promise.all([store.getMeta("room"), store.getMeta("room")]);
    assert.equal(metadataRequests.length, 1);

    const first = store.getPanorama("room");
    const second = store.getPanorama("room");
    assert.equal(first, second);
    const resolved = await first;
    assert.equal(await store.getPanorama("room"), resolved);
    assert.equal(metadataRequests.length, 1);
    assert.equal(signingBatches.length, 1);
    assert.equal(signingBatches[0].length, 9);
    assert(signingBatches[0].includes("pano-test/shared/room/preview.jpg"));
    assert(signingBatches[0].includes("pano-test/shared/room/tiles/custom-name.webp"));
    assert.notEqual(typeof resolved.panorama, "string");
    if (typeof resolved.panorama !== "string") {
      assert.equal(resolved.panorama.baseUrl, resolved.previewUrl);
      assert.equal(resolved.panorama.tileUrl(1, 0), "https://assets.example/pano-test/shared/room/tiles/custom-name.webp");
    }
  });

  await t.test("preview-only prefetch does not request tile authorization", async () => {
    const store = new PanoAssetStore("pano-test/preview/");
    const before = signingBatches.length;
    const resolved = await store.getPanorama("room", false);
    assert.equal(resolved.panorama, resolved.previewUrl);
    assert.deepEqual(signingBatches.slice(before), [["pano-test/preview/room/preview.jpg"]]);
  });

  await t.test("metadata errors do not poison the panorama cache", async () => {
    const store = new PanoAssetStore("pano-test/retry-meta/");
    failMetadataOnce = true;
    await assert.rejects(store.getPanorama("room"), /Failed to load pano meta/);
    const resolved = await store.getPanorama("room");
    assert.equal(resolved.meta.cols, 4);
    assert.equal(metadataRequests.filter((url) => url.includes("retry-meta")).length, 2);
  });

  await t.test("failed URL batches can be retried", async () => {
    const store = new PanoAssetStore("pano-test/retry-signing/");
    failSigningOnce = true;
    await assert.rejects(store.getPanorama("room"), /Temporary signing failure/);
    const resolved = await store.getPanorama("room");
    assert(resolved.previewUrl.includes("retry-signing"));
  });
});

test("tile descriptors use the real filenames from metadata", () => {
  const descriptors = buildTileDescriptors("room", meta, "panos/");
  assert.equal(descriptors.find((tile) => tile.col === 1 && tile.row === 0)?.url, "panos/room/tiles/custom-name.webp");
  assert.equal(descriptors.find((tile) => tile.col === 0 && tile.row === 0)?.url, "panos/room/tiles/tile_0_0.jpg");
});

test("local full-resolution exterior panos resolve all 128 tiles without R2 signing", async (t) => {
  const originalFetch = globalThis.fetch;
  const requests: string[] = [];
  const localMeta = {
    width: 12288, height: 6144, cols: 16, rows: 8,
    tileWidth: 768, tileHeight: 768, preview: "preview.jpg",
    tileFormat: "jpg", tileUrl: "tiles/tile_{col}_{row}.jpg",
  };
  globalThis.fetch = async (input) => {
    const url = String(input);
    requests.push(url);
    assert.equal(url, "/exterior-pano-v3/PANO.00000/meta.json");
    return Response.json(localMeta);
  };
  t.after(() => { globalThis.fetch = originalFetch; });
  const store = new PanoAssetStore("/exterior-pano-v3");
  const resolved = await store.getPanorama("PANO.00000");
  assert.equal(resolved.previewUrl, "/exterior-pano-v3/PANO.00000/preview.jpg");
  assert.equal(requests.length, 1);
  assert.notEqual(typeof resolved.panorama, "string");
  if (typeof resolved.panorama !== "string") {
    assert.equal(resolved.panorama.width, 12288);
    assert.equal(resolved.panorama.tileUrl(15, 7), "/exterior-pano-v3/PANO.00000/tiles/tile_15_7.jpg");
    assert.equal(resolved.panorama.tileUrl(16, 7), null);
  }
  const tiles = buildTileDescriptors("PANO.00000", localMeta, "/exterior-pano-v3");
  assert.equal(tiles.length, 128);
  assert.equal(new Set(tiles.map((tile) => tile.url)).size, 128);
  assert(tiles.every((tile) => tile.url.startsWith("/exterior-pano-v3/")));
});

test("priority prefetch follows the view, including the panorama seam", () => {
  const front = selectPriorityTiles("room", meta, "panos/", { yaw: 0, pitch: 0, zoom: 10 }, 1);
  const rear = selectPriorityTiles("room", meta, "panos/", { yaw: Math.PI, pitch: 0, zoom: 10 }, 1);
  assert.equal(front[0].col, 2);
  assert.equal(rear[0].col, 0);
  assert.equal(front[0].row, 1);
});
