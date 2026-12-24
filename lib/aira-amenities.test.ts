import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import test from "node:test";
import catalog from "../data/amenitiesPage.json";
import sources from "../data/airaAmenitySources.json";
import { isDirectAssetUrl, resolveAmenitiesFinalAssetUrl } from "./amenities-final-assets";

test("the amenities catalog contains exactly the eight supplied AIRA films", () => {
  assert.equal(catalog.items.length, 8);
  assert.equal(new Set(catalog.items.map(item => item.id)).size, 8);
  assert.deepEqual(catalog.items.map(item => item.id), sources.map(item => item.slug));
  assert.match(catalog.description, /AIRA by Ranav/);
  assert.doesNotMatch(JSON.stringify(catalog), /TULA|Whispers|Butterfly/);
});

test("page and warmup use only Cloudflare films and matched AVIF previews", () => {
  for (const item of catalog.items) {
    assert.equal(item.videoSrc, `https://cdn.sthyra.com/RANAV/AIRA/Videos/amenity-videos/${item.id}.mp4`);
    assert.equal(item.thumbnailSrc, `https://cdn.sthyra.com/RANAV/AIRA/Images/first-frames/${item.id}.avif`);
    for (const url of [item.videoSrc, item.thumbnailSrc]) {
      assert.equal(resolveAmenitiesFinalAssetUrl(url), url);
      assert(isDirectAssetUrl(url));
      assert.equal(new URL(url).origin, "https://cdn.sthyra.com");
    }
  }
  for (const source of sources) assert(existsSync(path.join(process.cwd(), "public/aira amenities", source.source)));
});

test("encoding audit retains resolution, frame counts, and all source clips", () => {
  const audit = JSON.parse(readFileSync("output/aira-amenities-encoding.json", "utf8"));
  assert.equal(audit.encoder, "hevc_qsv");
  assert.equal(audit.preset, "veryslow");
  assert.equal(audit.icq, 34);
  assert.equal(audit.profile, "Main 10");
  assert.equal(audit.items.length, 8);
  assert(audit.videoBytes < audit.sourceBytes);
  for (const item of audit.items) assert.equal(item.frames, ["billiards", "sit-out"].includes(item.slug) ? 97 : 121);
});
