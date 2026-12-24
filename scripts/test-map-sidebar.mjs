import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
const require = createRequire(import.meta.url);
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const output = await mkdtemp(path.join(tmpdir(), 'tula-map-sidebar-'));
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--enable-unsafe-swiftshader'] });
try {
  for (const [app, origin] of [['web', 'http://localhost:3000'], ['showroom', 'http://localhost:3001']]) {
    const page = await browser.newPage({ viewport: { width: 1024, height: 768 }, hasTouch: true });
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    await page.goto(origin + '/area-map' + (app === 'showroom' ? '?role=controller' : ''), { timeout: 120000 });
    await page.locator('[data-map-panel="places"]').waitFor({ timeout: 120000 });
    for (const [width, height] of [[1024, 768], [1280, 720], [1920, 1080], [3840, 2160]]) {
      await page.setViewportSize({ width, height });
      await page.waitForTimeout(700);
      const places = await page.locator('[data-map-panel="places"]').boundingBox();
      const filters = await page.locator('[data-map-panel="filters"]').boundingBox();
      assert(places.y + places.height <= filters.y, 'Locations must be above filters');
      assert(filters.y + filters.height <= height, 'Filters must stay on-screen');
      assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'No page overflow');
      const clear = await page.getByRole('button', { name: 'Clear All', exact: true }).boundingBox();
      assert(clear.x >= filters.x && clear.x + clear.width <= filters.x + filters.width, 'Header actions fit');
      if (app === 'showroom') {
        assert.equal(await page.getByRole('button', { name: 'Close sidebar', exact: true }).count(), 0);
        await page.getByRole('button', { name: 'Hide map filters', exact: true }).click();
      } else await page.getByRole('button', { name: 'Close sidebar', exact: true }).click();
      const toggle = page.getByRole('button', { name: 'Open sidebar', exact: true });
      const rect = await toggle.boundingBox();
      assert(rect.x > width / 2 && rect.y > height / 2, 'Filter toggle is bottom-right');
      await toggle.click();
      await page.locator('[data-map-panel="places"]').waitFor();
      await page.screenshot({ path: path.join(output, `${app}-${width}.png`) });
      console.log(`${app} ${width}x${height}: map layout and toggle passed`);
    }
    await page.setViewportSize({ width: 390, height: 844 });
    await page.waitForTimeout(700);
    const mobileToggle = page.getByRole('button', { name: 'Open map filters', exact: true });
    const mobileRect = await mobileToggle.boundingBox();
    assert(mobileRect.y > 422, 'Mobile filters open from bottom-right');
    await mobileToggle.click();
    await page.getByRole('dialog').waitFor();
    assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    assert.deepEqual(errors, []);
    await page.close();
  }
  console.log('Screenshots: ' + output);
} finally { await browser.close(); }
