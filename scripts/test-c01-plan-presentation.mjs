import assert from "node:assert/strict";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || "playwright");
const origin = process.env.TEST_ORIGIN || "http://127.0.0.1:3000";
const browser = await chromium.launch({ channel: "chrome", headless: true });
try {
  const page = await browser.newPage({ viewport: { width: 1920, height: 1080 } });
  page.setDefaultTimeout(90000);
  const response = await page.request.get(`${origin}/api/inventory`, { timeout: 120000 });
  assert(response.ok());
  const { apartments } = await response.json();
  const units = ["C-1101", "C-1201"].map(title => apartments.find(unit => unit.title === title));
  assert(units.every(Boolean), "Expected odd/even C-01 fixtures");
  await page.goto(`${origin}/master-plan/compare?units=${units.map(unit => unit.id).join("&units=")}`, { timeout: 120000 });
  const first = page.locator("article").first();
  const second = page.locator("article").nth(1);
  await first.locator('[data-unit-plan-label="FLAT-01"]').waitFor();
  await first.locator("img").evaluate(image => image.decode());
  await second.locator("img").evaluate(image => image.decode());
  assert(decodeURIComponent(await first.locator("img").getAttribute("src")).includes("Tower A - Flat 05 - 3BHK 3T Type 4 - Third + Odd"));
  assert(decodeURIComponent(await second.locator("img").getAttribute("src")).includes("Tower C - Flat 01 - 3BHK 3T Type 4 - Second + Even"));
  assert.equal(await second.locator("[data-unit-plan-label]").count(), 0);
  const verifyLabelFit = async frame => {
    const geometry = await frame.evaluate(el => {
      const image = el.querySelector("img");
      const overlay = el.querySelector("svg");
      const cssImage = getComputedStyle(image), cssOverlay = getComputedStyle(overlay);
      return {
        image: image.getBoundingClientRect().toJSON(), overlay: overlay.getBoundingClientRect().toJSON(),
        imagePadding: [cssImage.paddingTop, cssImage.paddingRight, cssImage.paddingBottom, cssImage.paddingLeft],
        overlayPadding: [cssOverlay.paddingTop, cssOverlay.paddingRight, cssOverlay.paddingBottom, cssOverlay.paddingLeft],
        labelBlend: cssOverlay.mixBlendMode,
      };
    });
    assert.deepEqual(geometry.imagePadding, geometry.overlayPadding, "Overlay must use the image's padded content box");
    assert.equal(geometry.labelBlend, "normal", "The old FLAT-05 text must not blend through the replacement label");
    for (const field of ["x", "y", "width", "height"]) assert(Math.abs(geometry.image[field] - geometry.overlay[field]) < 1, `Label viewport must track image: ${field}`);
  };
  await verifyLabelFit(first.locator("[data-unit-plan-frame]"));
  await first.locator("img").hover();
  await page.waitForTimeout(400);
  await verifyLabelFit(first.locator("[data-unit-plan-frame]"));
  await page.mouse.move(0, 0);
  await page.waitForTimeout(400);
  await page.screenshot({ path: "tmp/c01-compare-corrected.png" });
  await page.getByRole("button", { name: "Enlarge C-1101 floor plan", exact: true }).click();
  const image = page.getByAltText("C-1101 enlarged floor plan");
  await image.evaluate(image => image.decode());
  const frame = image.locator("..");
  await frame.locator('[data-unit-plan-label="FLAT-01"]').waitFor();
  for (const [width, height] of [[1920,1080],[768,1024],[390,844],[3840,2160]]) {
    await page.setViewportSize({ width, height });
    await verifyLabelFit(frame);
    assert.equal(await frame.locator("text").textContent(), "FLAT-01");
  }
  await page.setViewportSize({ width: 1920, height: 1080 });
  await page.screenshot({ path: "tmp/c01-enlarged-corrected.png" });
  console.log("PASS: C-1101 uses approved Cloudflare 3 BHK artwork and FLAT-01 label; C-1201 unchanged; comparison and enlarged views verified at 390/768/1920/3840px.");
} finally {
  await browser.close();
}
