import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { AIRA_MASTERPLAN_VIDEO_BYTES, AIRA_MASTERPLAN_VIDEO_PATH } from "../lib/aira-masterplan-media";
import { MASTERPLAN_CHUNK_BYTES, MasterplanVideoCache } from "../lib/masterplan-video-cache";

async function main() {
  const origin = process.argv[2] ?? "http://localhost:3000";
  const url = new URL(AIRA_MASTERPLAN_VIDEO_PATH, origin).href;
  let entry: Response | undefined;
  let assembled: Blob | undefined;
  let requests = 0, writes = 0;
  const store = {
    match: async () => entry?.clone(),
    put: async (_url: RequestInfo | URL, response: Response) => { writes++; entry = response; },
    keys: async () => entry ? [new Request(url)] : [],
    delete: async () => { entry = undefined; return true; },
  };
  const cache = new MasterplanVideoCache({
    url, bytes: AIRA_MASTERPLAN_VIDEO_BYTES, storage: async () => store,
    objectURL: blob => { assembled = blob; return "blob:verified-full-mp4"; },
    fetch: async (input, init) => {
      requests++;
      assert(new Headers(init?.headers).has("range"));
      const headers = new Headers(init?.headers);
      headers.set("Origin", origin);
      const response = await fetch(input, { ...init, headers });
      assert.equal(response.status, 206);
      assert([origin, "*"].includes(response.headers.get("access-control-allow-origin") ?? ""), "CDN permits browser CORS requests");
      return response;
    },
  });
  await cache.warm();
  assert.equal(cache.getStatus().error, undefined);
  assert.equal(cache.getStatus().bytes, AIRA_MASTERPLAN_VIDEO_BYTES);
  assert.equal(requests, Math.ceil(AIRA_MASTERPLAN_VIDEO_BYTES / MASTERPLAN_CHUNK_BYTES));
  assert.equal(writes, 1);
  assert(assembled);
  const original = await readFile(new URL(`../public/${new URL(url).pathname.split("/").pop()}`, import.meta.url));
  const actual = Buffer.from(await assembled.arrayBuffer());
  assert.equal(actual.length, original.length);
  const digest = (bytes: Uint8Array) => createHash("sha256").update(bytes).digest("hex");
  assert.equal(digest(actual), digest(original), "All encoded bytes/keyframes survived range assembly");
  assert(digest(original).startsWith(new URL(url).searchParams.get("v")!));
  const restored = new MasterplanVideoCache({
    url, bytes: AIRA_MASTERPLAN_VIDEO_BYTES, storage: async () => store,
    objectURL: () => "blob:verified-storage",
    fetch: async () => { throw new Error("A stored return visit must not fetch the video"); },
  });
  await restored.warm();
  assert.equal(restored.getStatus().source, "storage");
  assert.equal(restored.getStatus().error, undefined);
  assert.equal(restored.getStatus().objectURL, "blob:verified-storage");
  const page = await fetch(new URL("/master-plan", origin), { signal: AbortSignal.timeout(45_000) });
  assert(page.ok);
  const html = await page.text();
  assert(html.includes(AIRA_MASTERPLAN_VIDEO_PATH), "The route uses the CDN source");
  assert(!/<link[^>]+as="video"/.test(html), "No preload bypasses the storage-first player");
  console.log(JSON.stringify({
    bytes: actual.length, rangeRequests: requests, sha256: digest(actual),
    storageRestoreWithoutFetch: true, pageStatus: page.status,
    note: "Real HTTP ranges and byte integrity verified; storage API semantics tested with an in-memory Cache-compatible store.",
  }, null, 2));
}
void main().catch(error => { console.error(error); process.exitCode = 1; });
