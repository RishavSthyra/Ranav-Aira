import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { AIRA_MASTERPLAN_VIDEO_BYTES, AIRA_MASTERPLAN_VIDEO_KEY, AIRA_MASTERPLAN_VIDEO_PATH, AIRA_MASTERPLAN_VIDEO_SHA256 } from "./aira-masterplan-media";
import { filterSignableAssetKeys } from "./master-plan-asset-keys";

test("the latest public masterplan URL has matching content metadata and a fresh stable CORS revision", () => {
  const url = new URL(AIRA_MASTERPLAN_VIDEO_PATH);
  assert.equal(url.origin, "https://cdn.sthyra.com");
  assert.equal(url.pathname, "/RANAV/AIRA/Videos/AIRA_360_4K_30fps_scrub_gop3_45mbps_v3.mp4");
  assert.equal(url.searchParams.get("v"), AIRA_MASTERPLAN_VIDEO_SHA256.slice(0, 12));
  assert.equal(url.searchParams.get("cors"), "20261229-1");
  assert.equal(AIRA_MASTERPLAN_VIDEO_SHA256, "31021bc3f7bbe58fb170507ffd823494f766c69f5b198c61a6cd6bb963f32524");
  assert.equal(AIRA_MASTERPLAN_VIDEO_BYTES, 67_576_722);
  assert.equal(AIRA_MASTERPLAN_VIDEO_KEY, AIRA_MASTERPLAN_VIDEO_PATH);
  assert.deepEqual(filterSignableAssetKeys([AIRA_MASTERPLAN_VIDEO_KEY]), []);
  assert.doesNotMatch(readFileSync("lib/aira-masterplan-media.ts", "utf8"), /Date\.now|Math\.random/);
});

test("home warmup and persistent video cache use the same revised masterplan URL", () => {
  const home = readFileSync("app/page.tsx", "utf8");
  assert.match(home, /masterPlanWarmupVideoKey: AIRA_MASTERPLAN_VIDEO_PATH/);
  const cache = readFileSync("lib/masterplan-video-cache.ts", "utf8");
  assert.match(cache, /new URL\(AIRA_MASTERPLAN_VIDEO_PATH, window\.location\.href\)/);
});
