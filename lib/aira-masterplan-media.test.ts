import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { AIRA_MASTERPLAN_VIDEO_BYTES, AIRA_MASTERPLAN_VIDEO_KEY, AIRA_MASTERPLAN_VIDEO_PATH, AIRA_MASTERPLAN_VIDEO_SHA256 } from "./aira-masterplan-media";
import { filterSignableAssetKeys } from "./master-plan-asset-keys";

test("the latest public masterplan URL has matching content metadata and a fresh stable CORS revision", () => {
  const url = new URL(AIRA_MASTERPLAN_VIDEO_PATH);
  assert.equal(url.origin, "https://cdn.sthyra.com");
  assert.equal(url.pathname, "/RANAV/AIRA/Videos/AIRA_360_4K_30fps_scrub_gop3_45mbps_v4.mp4");
  assert.equal(url.searchParams.get("v"), AIRA_MASTERPLAN_VIDEO_SHA256.slice(0, 12));
  assert.equal(url.searchParams.get("cors"), "20261230-1");
  assert.equal(AIRA_MASTERPLAN_VIDEO_SHA256, "8e3db769fca4d5f83f3bce54d1a0b643dd60f5b2c73dfc566076498f6413e022");
  assert.equal(AIRA_MASTERPLAN_VIDEO_BYTES, 67_361_533);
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
