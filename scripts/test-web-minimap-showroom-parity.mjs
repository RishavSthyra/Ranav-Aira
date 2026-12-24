import assert from "node:assert/strict";
import fs from "node:fs";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || "playwright");
const browser = await chromium.launch({ channel: "chrome", headless: true,
  args: ["--enable-unsafe-swiftshader", "--use-angle=swiftshader"] });
const page = await browser.newPage({ viewport: { width: 1920, height: 1080 } });
page.setDefaultTimeout(120000);
fs.mkdirSync("tmp/web-minimap-parity", { recursive: true });
try {
  await page.goto("http://localhost:3000/exterior-walkthrough", { waitUntil: "domcontentloaded" });
  await page.locator('[data-tula-brand-preloader="true"]').waitFor({ state: "hidden" });
  await page.getByRole("button", { name: "Expand minimap", exact: true }).first().click();
  const dots = page.locator("[data-minimap-poi]");
  await dots.first().waitFor();
  assert.equal(await dots.count(), 31);
  assert.equal(await page.locator('nav[aria-label="Exterior points of interest"]').count(), 0);
  assert.equal(await page.locator('[data-minimap-info-poi="polyhouse"]').count(), 1);
  for (const [width, height] of [[1920,1080],[1024,768],[390,844]]) {
    await page.setViewportSize({ width, height });
    await page.waitForTimeout(500);
    const positions = await dots.evaluateAll(items => items.map(item => {
      const r = item.getBoundingClientRect();
      return { id: item.dataset.minimapPoi, x: r.x+r.width/2, y: r.y+r.height/2, disabled: item.disabled };
    }));
    for (const p of positions) {
      assert(p.x >= 0 && p.x <= width && p.y >= 0 && p.y <= height, p.id+" offscreen");
      assert(!p.disabled, p.id+" disabled");
    }
    await page.screenshot({ path: "tmp/web-minimap-parity/"+width+".png" });
  }
  await page.setViewportSize({ width:1920, height:1080 });
  for (const [id, asset] of [["arrival-plaza","PANO.00238"],["sitting-area","PANO.00015"],["kids-pool","PANO.00067"],["toilet-changing-room","PANO.00067"]]) {
    const expand = page.getByRole("button", { name: "Expand minimap", exact:true }).first();
    if (!(await dots.first().isVisible())) await expand.click();
    await page.locator('[data-minimap-poi="'+id+'"]').focus();
    await page.keyboard.press("Enter");
    await page.waitForFunction(expected => document.querySelector("[data-exterior-pano-devtool]")?.textContent?.includes(expected), asset);
    console.log("PASS navigation "+id+" -> "+asset);
  }
  console.log("PASS: 31 enabled POIs, no side list, desktop/tablet/mobile bounds and panorama navigation");
} catch(error) {
  await page.screenshot({path:"tmp/web-minimap-parity/failure.png"}).catch(()=>{});
  throw error;
} finally { await browser.close(); }
