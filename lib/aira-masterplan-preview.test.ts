import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import sharp from "sharp";
import { AIRA_MASTERPLAN_FALLBACK_IMAGE_KEY } from "./aira-masterplan-media";
import { filterSignableAssetKeys, toLocalPublicAssetPath } from "./master-plan-asset-keys";

test("the masterplan uses the supplied public first-frame AVIF without private signing", async () => {
  assert.equal(AIRA_MASTERPLAN_FALLBACK_IMAGE_KEY, "local:first-frame.avif");
  const previewUrl = toLocalPublicAssetPath(AIRA_MASTERPLAN_FALLBACK_IMAGE_KEY);
  assert.equal(previewUrl, "/first-frame.avif");
  assert.deepEqual(filterSignableAssetKeys([AIRA_MASTERPLAN_FALLBACK_IMAGE_KEY]), []);
  const image = await sharp(`public${previewUrl}`).metadata();
  assert.equal(image.compression, "av1");
  assert.equal(image.width, 3840);
  assert.equal(image.height, 2160);
});

test("route loading and the active stage share the preview until video readiness", () => {
  const loading = readFileSync("app/master-plan/loading.tsx", "utf8");
  assert.match(loading, /toLocalPublicAssetPath\(AIRA_MASTERPLAN_FALLBACK_IMAGE_KEY\)/);
  assert.match(loading, /rel="preload" as="image" href=\{previewUrl\} fetchPriority="high"/);
  assert.match(loading, /backgroundImage: `url\('\$\{previewUrl\}'\)`/);
  assert.doesNotMatch(loading, /MASTER_PLAN_ORBIT_FALLBACK_IMAGE_URL|TULA/);
  const page = readFileSync("app/master-plan/page.tsx", "utf8");
  assert.match(page, /href=\{masterPlanFallbackUrl\}\s+fetchPriority="high"/);
  const stage = readFileSync("components/MasterPlanFrameHoverStage.tsx", "utf8");
  assert.match(stage, /config\?\.fallbackImageKey \?\? MASTER_PLAN_STAGE_FALLBACK_IMAGE/);
  assert.match(stage, /const showVideo = isVideoReady;/);
  assert.match(stage, /const showFallbackBackdrop = !isVideoReady;/);
  assert.match(stage, /!staticImageSrc && showFallbackBackdrop \? "opacity-100" : "opacity-0"/);
});
