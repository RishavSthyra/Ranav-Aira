import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import path from "node:path";
const require = createRequire(import.meta.url);
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || "playwright");
const origin = process.env.TEST_ORIGIN || "http://localhost:3000";
const browser = await chromium.launch({ channel: "chrome", headless: true,
  args: ["--enable-unsafe-swiftshader", "--use-angle=swiftshader"] });
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
page.setDefaultTimeout(90000);
page.setDefaultNavigationTimeout(120000);
const errors = [];
page.on("pageerror", e => errors.push(e.message));
const button = name => page.getByRole("button", { name, exact: true }).filter({ visible: true }).first();
const ready = mode => page.locator('[data-interior-mode="' + mode + '"][data-interior-ready="true"]').waitFor();
const node = () => page.locator("[data-interior-node]").getAttribute("data-interior-node");
try {
  for (const [tower, flat, floor, bhk] of [["B","06","6",3],["C","04","6",3],["B","01","11",3.5],["A","01","1",4]]) {
    await page.goto(origin + "/walkthrough?" + new URLSearchParams({ tower: "Tower " + tower, flatNumber: flat, floorLabel: floor }), { waitUntil: "domcontentloaded" });
    await ready("furnished");
    const entrance = await node();
    if (bhk === 3) {
      assert.equal(entrance, "spline_pano_03_F0018");
      await button("Show Dimensions").click();
      assert(await button("Hide Dimensions").isVisible());
      await page.waitForFunction(() => document.querySelectorAll(".psv-marker").length > 0);
      await page.screenshot({ path: path.join(tmpdir(), "tula-3bhk-furnished-entry.png") });
    } else {
      assert.equal(await page.getByRole("button", { name: /Dimensions/ }).count(), 0);
    }
    await button("View Bare Shell").click();
    await ready("bare-shell");
    assert.equal(await page.getByRole("button", { name: /Dimensions/ }).count(), 0);
    await page.waitForFunction(() => document.querySelectorAll(".psv-marker").length === 0);
    await button("View Furnished").click();
    await ready("furnished");
    assert.equal(await node(), entrance, "Switching back must restore furnished entrance");
    if (bhk === 3) assert(await button("Show Dimensions").isVisible(), "Dimensions reset off after switching");
    console.log("PASS", tower + "-" + floor + flat, bhk, "BHK: furnished entry, dimensions policy, round trip");
  }
  assert.deepEqual(errors, []);
} finally { await browser.close(); }
