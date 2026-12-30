import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { AIRA_MASTERPLAN_FALLBACK_IMAGE_KEY, AIRA_MASTERPLAN_VIDEO_BYTES, AIRA_MASTERPLAN_VIDEO_KEY, AIRA_MASTERPLAN_VIDEO_PATH, AIRA_MASTERPLAN_VIDEO_SHA256 } from "../lib/aira-masterplan-media";
import { isRemoteAssetUrl, toLocalPublicAssetPath } from "../lib/master-plan-asset-keys";
import { MASTERPLAN_CHUNK_BYTES, MasterplanVideoCache } from "../lib/masterplan-video-cache";

async function main() {
  const origin = process.argv[2] ?? "http://localhost:3000";
  // Check production CORS even before the local fix has been deployed.
  const corsOrigin = new URL(process.argv[3] ?? origin).origin;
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
      headers.set("Origin", corsOrigin);
      const response = await fetch(input, { ...init, headers });
      assert.equal(response.status, 206);
      if (new URL(url).origin !== corsOrigin) {
        assert([corsOrigin, "*"].includes(response.headers.get("access-control-allow-origin") ?? ""), `Cross-origin video permits browser CORS requests from ${corsOrigin}`);
      }
      return response;
    },
  });
  await cache.warm();
  assert.equal(cache.getStatus().error, undefined);
  assert.equal(cache.getStatus().bytes, AIRA_MASTERPLAN_VIDEO_BYTES);
  assert.equal(requests, Math.ceil(AIRA_MASTERPLAN_VIDEO_BYTES / MASTERPLAN_CHUNK_BYTES));
  assert.equal(writes, 1);
  assert(assembled);
  const actual = Buffer.from(await assembled.arrayBuffer());
  assert.equal(actual.length, AIRA_MASTERPLAN_VIDEO_BYTES);
  const digest = (bytes: Uint8Array) => createHash("sha256").update(bytes).digest("hex");
  assert.equal(digest(actual), AIRA_MASTERPLAN_VIDEO_SHA256, "The full cloud MP4 matches the verified encoded file, including its keyframes");
  assert(digest(actual).startsWith(new URL(url).searchParams.get("v")!));
  let localCopyCompared = false;
  try {
    const original = await readFile(new URL(`../public/${new URL(url).pathname.split("/").pop()}`, import.meta.url));
    assert.equal(digest(original), digest(actual));
    localCopyCompared = true;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
    // CDN deployment must not require an ignored local upload copy.
  }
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
  // React escapes query-string ampersands in the streamed server payload.
  const serializedVideoKeys = [
    AIRA_MASTERPLAN_VIDEO_KEY,
    AIRA_MASTERPLAN_VIDEO_KEY.replaceAll("&", "\\u0026"),
    AIRA_MASTERPLAN_VIDEO_KEY.replaceAll("&", "&amp;"),
  ];
  assert(serializedVideoKeys.some(key => html.includes(key)), "The route uses the configured video asset key");
  const previewPath = isRemoteAssetUrl(AIRA_MASTERPLAN_FALLBACK_IMAGE_KEY)
    ? AIRA_MASTERPLAN_FALLBACK_IMAGE_KEY
    : toLocalPublicAssetPath(AIRA_MASTERPLAN_FALLBACK_IMAGE_KEY);
  assert(html.includes(previewPath), "The route preloads the matching replacement preview");
  const preview = await fetch(new URL(previewPath, origin));
  assert(preview.ok);
  assert(preview.headers.get("content-type")?.includes("image/avif"));
  assert(!/<link[^>]+as="video"/.test(html), "No preload bypasses the storage-first player");
  console.log(JSON.stringify({
    bytes: actual.length, rangeRequests: requests, sha256: digest(actual),
    storageRestoreWithoutFetch: true, pageStatus: page.status, previewStatus: preview.status, localCopyCompared,
    corsOrigin,
    note: "Real HTTP ranges and byte integrity verified; storage API semantics tested with an in-memory Cache-compatible store.",
  }, null, 2));
}
void main().catch(error => { console.error(error); process.exitCode = 1; });
