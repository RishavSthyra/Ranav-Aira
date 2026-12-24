/* eslint-disable @typescript-eslint/no-require-imports -- Local browser regression runner. */
const assert = require("node:assert/strict");
const fs = require("node:fs/promises");
const os = require("node:os");
const path = require("node:path");
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || "playwright");
const plans = require("../public/brochure/floor-plans/manifest.json");
const base = process.env.STARTUP_TEST_URL || "http://localhost:3000";
const screenshots = process.env.BROCHURE_QA_DIR || path.join(os.tmpdir(), "tula-brochure-qa");

(async () => {
  await fs.mkdir(screenshots, { recursive: true });
  const browser = await chromium.launch({ executablePath: "C:/Program Files/Google/Chrome/Application/chrome.exe", headless: true });
  try {
    const page = await browser.newPage({ viewport: { width: 1600, height: 1000 }, reducedMotion: "reduce" });
    page.setDefaultTimeout(60000);
    const errors = [], missing = [];
    page.on("pageerror", error => errors.push(error.message));
    page.on("response", response => { if (response.url().includes("/brochure/") && response.status() >= 400) missing.push(response.url()); });
    await page.goto(`${base}/project-overview`, { waitUntil: "domcontentloaded", timeout: 120000 });
    await page.addStyleTag({ content: "nextjs-portal{pointer-events:none!important}" });
    await page.getByRole("button", { name: "Turn page right", exact: true }).waitFor();
    // react-pageflip attaches its child pages after its first effect; the
    // surrounding pager can be visible before any of those image nodes exist.
    await page.locator(`img[src$="${plans[0].src}"]`).waitFor({ state: "attached" });
    const displayedSources = await page.locator('img').evaluateAll(images => [...new Set(images.map(image => new URL(image.src).pathname).filter(src => src.startsWith("/brochure/")))]);
    for (const plan of plans) assert(displayedSources.includes(plan.src), `Overview contains ${plan.src}`);
    assert(!displayedSources.some(src => /Tula_Page_(?:1[5-9]|2\d|3[0-8])_/.test(src)), "No old floor-plan pages remain in the viewer");
    const expectedCount = 27 + plans.length + 5;
    for (let turn = 0; turn < 14; turn++) {
      await page.getByRole("button", { name: "Turn page right", exact: true }).click();
      await page.waitForFunction(({ page, count }) => document.body.textContent.includes(`${page} / ${count}`), { page: (turn + 1) * 2, count: expectedCount });
    }
    await page.waitForFunction(() => !document.querySelector('button[aria-label="Turn page right"]').disabled);
    await page.getByAltText(plans[0].alt, { exact: true }).evaluate(image => image.decode());
    await page.screenshot({ path: path.join(screenshots, "desktop-page-28.png") });
    console.log(`PASS desktop: page 28 starts the supplied floor plans; ${expectedCount} total pages`);

    for (const plan of plans) {
      const decoded = await page.evaluate(async plan => {
        const image = new Image(); image.src = plan.src; await image.decode();
        return { width: image.naturalWidth, height: image.naturalHeight };
      }, plan);
      assert.equal(decoded.width, plan.width); assert.equal(decoded.height, plan.height);
    }
    console.log(`PASS Chrome decode: all ${plans.length} full-resolution AVIFs`);

    await page.setViewportSize({ width: 390, height: 844 });
    await page.getByText(/Every page is shown in its original brochure ratio/).waitFor();
    const phonePlan = page.getByAltText(plans[0].alt, { exact: true });
    await phonePlan.scrollIntoViewIfNeeded();
    await phonePlan.evaluate(image => image.decode());
    assert.equal(await phonePlan.evaluate(image => getComputedStyle(image).objectFit), "cover");
    assert.equal(await page.locator('img[src*="/brochure/floor-plans/"]').count(), plans.length);
    await page.screenshot({ path: path.join(screenshots, "phone-floor-plan.png") });
    for (const src of ["/brochure/Tula_Page_39_Left.jpg", "/brochure/Tula_Page_39_Right.jpg", "/brochure/Tula_Page_40_Left.jpg", "/brochure/Tula_Page_40_Right.jpg", "/brochure/Last.jpg"]) {
      assert.equal(await page.locator(`img[src$="${src}"]`).count(), 1, "Unique/closing artwork remains unchanged");
    }
    assert.deepEqual(errors, []); assert.deepEqual(missing, []);
    console.log("PASS phone: edge-to-edge local plans, preserved ending pages, no browser exceptions or missing assets");
    console.log(`Screenshots: ${screenshots}`);
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
