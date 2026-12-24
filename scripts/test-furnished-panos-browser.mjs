import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { mkdtemp, readFile } from "node:fs/promises";
import path from "node:path";
import { tmpdir } from "node:os";
const require = createRequire(import.meta.url);
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || "playwright");
const origin = process.env.TEST_ORIGIN || "http://localhost:3000";
const output = await mkdtemp(path.join(tmpdir(), "tula-furnished-browser-"));
const browser = await chromium.launch({ channel: "chrome", headless: true,
  args: ["--enable-unsafe-swiftshader", "--use-angle=swiftshader"] });
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
page.setDefaultTimeout(90000);
page.setDefaultNavigationTimeout(120000);
const errors = [];
const failedMedia = [];
const localMediaRequests = [];
const cloudMedia = new Set();
const renderHeadings = JSON.parse(await readFile("data/interior-furnished-v1/render-heading-overrides.json", "utf8"));
// Prove the viewer works without its local generation copies.
await page.route("**/*", route => {
  const url = new URL(route.request().url());
  if (url.origin === new URL(origin).origin && url.pathname.startsWith("/interior-furnished-")) {
    localMediaRequests.push(url.pathname);
    return route.abort();
  }
  return route.continue();
});
page.on("pageerror", error => errors.push(error.message));
page.on("response", response => {
  const url = new URL(response.url());
  if (response.ok() && url.origin !== new URL(origin).origin && url.pathname.startsWith("/TULA/Panos/interior-furnished-")) {
    cloudMedia.add(url.pathname);
  }
  if (response.status() >= 400 && /(?:interior-furnished-|interior-bareshell-48-plans-v2)/.test(response.url())) {
    failedMedia.push(`${response.status()} ${new URL(response.url()).pathname}`);
  }
});
const visibleButton = name => page.getByRole("button", { name, exact: true }).filter({ visible: true });
async function ready(mode) {
  await page.locator(`[data-interior-mode="${mode}"][data-interior-ready="true"]`).waitFor();
}
try {
  console.log(`Screenshots: ${output}`);
  for (const [id, tower, flat, floor, bareNode] of (process.argv.includes("--regression-only") ? [] : [
    ["3-5bhk", "B", "01", "11", "B_301"],
    ["4bhk", "A", "01", "1", "A_101"],
  ])) {
    if (process.argv.includes("--only-4bhk") && id !== "4bhk") continue;
    const tour = JSON.parse(await readFile(`data/interior-furnished-v1/${id}/tour.json`, "utf8"));
    const url = new URL("/walkthrough", origin);
    url.search = new URLSearchParams({ tower: `Tower ${tower}`, flatNumber: flat, floorLabel: floor }).toString();
    await page.goto(url.href, { waitUntil: "domcontentloaded" });
    await ready("furnished");
    assert.equal(await page.locator("[data-interior-minimap]:visible [data-pano-node]").count(), tour.panoramaCount, "Representative furnished plan must expose all POIs");
    assert.equal(await page.getByRole("button", { name: "Show Dimensions", exact: true }).count(), 0);
    assert.equal(await page.getByRole("combobox", { name: "Panorama position" }).count(), 0);
    await page.screenshot({ path: path.join(output, `${id}-entrance.png`) });
    const before = await page.locator("[data-interior-node]").getAttribute("data-interior-node");
    await page.locator('button[aria-label^="Move "]:enabled').first().click();
    await page.waitForFunction(previous => document.querySelector("[data-interior-node]")?.getAttribute("data-interior-node") !== previous, before);
    await ready("furnished");
    console.log(`PASS ${id}: arrow navigation`);
    const heading = node => (renderHeadings[id][node.image_filename] ?? node.yaw) * Math.PI / 180;
    const panos = process.argv.includes("--heading-check")
      ? (id === "3-5bhk" ? [8,9,10,11] : [2,9,10,19,20,21]).map(i => tour.panos[i])
      : process.argv.includes("--smoke") ? [tour.panos[0], tour.panos.at(-1)] : tour.panos;
    for (const pano of panos) {
      const root = page.locator("[data-interior-node]");
      const fromId = await root.getAttribute("data-interior-node");
      const previousYaw = Number(await root.getAttribute("data-interior-yaw"));
      const from = tour.panos.find(p => p.id === fromId);
      await page.locator(`[data-interior-minimap]:visible [data-pano-node="${pano.id}"]`).click();
      await page.locator(`[data-interior-node="${pano.id}"][data-interior-ready="true"]`).waitFor();
      // Read the viewer's position-change state, not just the requested rotateTo.
      await page.waitForFunction(({ expected }) => {
        const yaw = Number(document.querySelector("[data-interior-node]")?.getAttribute("data-interior-yaw"));
        return Math.cos(yaw - expected) > .99999;
      }, { expected: previousYaw + heading(from) - heading(pano) });
      console.log(`PASS ${id}: ${pano.image_filename}`);
    }
    await page.screenshot({ path: path.join(output, `${id}-last-room.png`) });
    await visibleButton("View Bare Shell").click();
    await ready("bare-shell");
    assert((await page.locator("[data-interior-node]").getAttribute("data-interior-node")).startsWith(bareNode));
    assert.equal(await page.locator("[data-interior-minimap]:visible [data-pano-node]").count(), 20);
    assert.equal(new URL(page.url()).searchParams.get("mode"), "bare-shell");
    await page.screenshot({ path: path.join(output, `${id}-exact-bare-shell.png`) });
    await visibleButton("View Furnished").click();
    await ready("furnished");
    assert.equal(await page.locator("[data-interior-node]").getAttribute("data-interior-node"), tour.panos[0].id);
    assert.equal(new URL(page.url()).searchParams.get("flatNumber"), flat);
    console.log(`PASS ${id}: exact bare shell, minimap, switch back to furnished entrance`);
  }
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(origin + "/walkthrough?tower=Tower+D&flatNumber=04&floorLabel=1", { waitUntil: "domcontentloaded" });
  await ready("furnished");
  assert(await visibleButton("View Bare Shell").isVisible());
  const obscuredPoints = await page.locator("[data-interior-minimap]:visible [data-pano-node]").evaluateAll(points => points.filter(point => {
    const box=point.getBoundingClientRect();
    return document.elementFromPoint(box.x+box.width/2,box.y+box.height/2)?.closest("[data-pano-node]") !== point;
  }).map(point => point.getAttribute("data-pano-node")));
  assert.deepEqual(obscuredPoints, [], "Mobile minimap POIs must not cover each other's hit targets");
  await page.screenshot({ path: path.join(output, "4bhk-mobile.png") });
  await visibleButton("View Bare Shell").click(); await ready("bare-shell");
  assert((await page.locator("[data-interior-node]").getAttribute("data-interior-node")).startsWith("D_104"));
  console.log("PASS different 4 BHK unit and mobile switching");
  await page.goto(origin + "/walkthrough?tower=Tower+C&flatNumber=04&floorLabel=6", { waitUntil: "domcontentloaded" });
  await ready("furnished");
  const legacyNode = await page.locator("[data-interior-node]").getAttribute("data-interior-node");
  console.log(`C-604 published furnished entry: ${legacyNode}`);
  assert(legacyNode && /^(?:LS_)?spline_pano_/.test(legacyNode), "Legacy published config must retain its original camera IDs");
  assert(await visibleButton("Show Dimensions").isVisible());
  console.log("PASS original C-604 furnished tour unchanged");
  await page.goto(origin + "/walkthrough?tower=Tower+A&flatNumber=05&floorLabel=1", { waitUntil: "domcontentloaded" });
  await ready("bare-shell");
  assert.equal(await page.getByRole("button", { name: "View Furnished", exact: true }).count(), 0);
  console.log("PASS 2 BHK remains bare-shell only");
  assert.deepEqual(errors, []);
  assert.deepEqual(failedMedia, []);
  assert.deepEqual(localMediaRequests, []);
  if (!process.argv.includes("--regression-only")) {
    for (const id of process.argv.includes("--only-4bhk") ? ["4bhk"] : ["3-5bhk", "4bhk"]) {
      const urls = [...cloudMedia].filter(url => url.startsWith(`/TULA/Panos/interior-furnished-${id}-v1/`));
      for (const suffix of ["/meta.json", "/preview.jpg"]) {
        assert(urls.some(url => url.endsWith(suffix)), `Missing successful cloud delivery: ${id} ${suffix}`);
      }
      assert(urls.some(url => /\/tiles\/tile_\d+_\d+\.jpg$/.test(url)), `Missing cloud tiles: ${id}`);
    }
  }
  console.log(`PASS cloud-only media (${cloudMedia.size} successful asset URLs; no local requests)`);
  console.log("PASS no page errors or failed panorama HTTP responses");
} finally { await browser.close(); }
