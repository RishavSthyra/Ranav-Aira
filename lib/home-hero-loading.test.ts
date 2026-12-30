import assert from "node:assert/strict";
import { readFileSync, statSync } from "node:fs";
import test from "node:test";
import { canRevealHomeHero, hasHomeVideoBuffer } from "./home-hero-loading";
import { AIRA_HOME_VIDEO, AIRA_HOME_PREVIEW, AIRA_HOME_PREVIEW_FALLBACK } from "./aira-home-media";
import audit from "../data/aira-home-media.json";

test("the preview is mandatory even after the video wait expires or a previous intro was seen", () => {
  for (const status of ["loading", "ready", "unavailable"] as const) {
    assert.equal(canRevealHomeHero(false, status, false), false);
    assert.equal(canRevealHomeHero(false, status, true), false);
  }
  assert.equal(canRevealHomeHero(true, "loading", false), false);
  assert.equal(canRevealHomeHero(true, "ready", false), true);
  assert.equal(canRevealHomeHero(true, "unavailable", false), true);
  assert.equal(canRevealHomeHero(true, "loading", true), true);
});

function video(ranges: number[][], duration = 4, readyState = 3, currentTime = 0) {
  return { duration, readyState, currentTime, buffered: {
    length: ranges.length, start: (index: number) => ranges[index][0], end: (index: number) => ranges[index][1],
  } };
}
test("readiness requires decoded frames plus a contiguous buffer around the playback position", () => {
  assert.equal(hasHomeVideoBuffer(video([[0, 4]], 4, 1)), false);
  assert.equal(hasHomeVideoBuffer(video([])), false);
  assert.equal(hasHomeVideoBuffer(video([[0, .4], [2, 4]])), false);
  assert.equal(hasHomeVideoBuffer(video([[1, 4]])), false);
  assert.equal(hasHomeVideoBuffer(video([[0, 2]])), true);
  assert.equal(hasHomeVideoBuffer(video([[0, 1]], 1)), true);
  assert.equal(hasHomeVideoBuffer(video([[0, 4]], 4, 3, 3)), true);
  assert.equal(hasHomeVideoBuffer(video([[0, 4]], Infinity)), false);
});
test("home outputs match amenity encoding settings and preserve all source video frames", () => {
  assert.equal(audit.video, AIRA_HOME_VIDEO);
  assert.equal(audit.poster, AIRA_HOME_PREVIEW);
  assert.equal(AIRA_HOME_PREVIEW_FALLBACK, AIRA_HOME_PREVIEW);
  assert.equal(audit.source, "Ranav - Cloud Timelapse 4K.mp4");
  assert.equal(audit.encoder, "hevc_qsv");
  assert.equal(audit.preset, "veryslow");
  assert.equal(audit.icq, 34);
  assert.equal(audit.profile, "Main 10");
  assert.equal(audit.tag, "hvc1");
  assert.equal(audit.width, 4096);
  assert.equal(audit.height, 2304);
  assert.equal(audit.frames, 450);
  assert.equal(audit.frameRate, "30/1");
  assert.equal(audit.duration, 15);
  assert.equal(audit.preview.frame, 0);
  assert.equal(audit.audio, false);
  assert.equal(audit.fastStart, true);
  assert.equal(statSync(`public${AIRA_HOME_VIDEO}`).size, audit.videoBytes);
  assert.equal(statSync(`public${AIRA_HOME_PREVIEW}`).size, audit.posterBytes);
  assert(audit.videoBytes < audit.sourceBytes * .1);
});
test("hero loading stays primary; only the current masterplan warms after the hero is ready", () => {
  const home = readFileSync("components/HomePageClient.tsx", "utf8");
  const hero = readFileSync("components/sections/HeroSection.tsx", "utf8");
  const route = readFileSync("app/page.tsx", "utf8");
  assert.doesNotMatch(home, /warmVideo|preloadBrochure|scheduleAmenity|forglb|FramePreload|useSigned/);
  assert.match(home, /if \(!introComplete \|\| videoStatus === "loading"\) return/);
  assert.match(home, /getAiraMasterplanVideoCache\(config\.masterPlanWarmupVideoKey\)/);
  assert.match(home, /return scheduleMasterplanWarmup\(cache, \{ connection \}\)/);
  assert.doesNotMatch(route, /getPublishedDeveloperRuntimeConfig|TOWER_SELECTION|MASTER_PLAN_ORBIT_VIDEO_URL/);
  assert.match(route, /href=\{AIRA_HOME_PREVIEW\}/);
  assert.match(hero, /loading="eager" decoding="async" fetchPriority="high"/);
  assert.match(hero, /preload="auto"/);
  assert.match(hero, /requestVideoFrameCallback\(present\)/);
  assert.match(hero, /visibilitychange/);
  assert.match(hero, /prefers-reduced-motion/);
  assert.match(hero, /image\?\.complete && image\.naturalWidth > 0/);
});
test("return visits still wait for the preview; an image failure offers retry rather than a blank reveal", () => {
  const loader = readFileSync("components/ui/AiraRevealPreloader.tsx", "utf8");
  assert.match(loader, /if \(!readyToComplete\) return;[\s\S]*sessionStorage\.getItem/);
  assert.match(loader, /errorMessage \? \(/);
  assert.match(loader, /window\.location\.reload\(\)/);
});

test("home editorial copy stays in the lower-right without adding startup fetches or hidden focus targets", () => {
  const hero = readFileSync("components/sections/HeroSection.tsx", "utf8");
  const copy = readFileSync("components/sections/HomeHeroCopy.tsx", "utf8");
  const css = readFileSync("components/sections/HomeHeroCopy.module.css", "utf8");
  assert.match(hero, /<HomeHeroCopy active=\{active\} \/>/);
  assert.match(copy, /Where every day/);
  assert.match(copy, /feels exceptional/);
  assert.match(copy, /href="\/master-plan" prefetch=\{false\} tabIndex=\{active \? 0 : -1\}/);
  assert.doesNotMatch(copy, /fetch\(|useEffect|<img|<video/);
  assert.match(css, /right: max\(/);
  assert.match(css, /bottom: max\(/);
  assert.match(css, /safe-area-inset-bottom/);
  assert.match(css, /mask-image: radial-gradient/);
  assert.match(css, /\(min-width: 768px\) and \(max-width: 1536px\)/);
  assert.match(css, /\(min-width: 768px\) and \(max-height: 850px\)/);
  assert.match(css, /min\(2\.45vw, 4\.9svh\)/);
  assert.match(css, /prefers-reduced-motion: reduce/);
});
