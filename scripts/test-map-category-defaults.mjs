import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--enable-unsafe-swiftshader'] });
try {
  for (const [name, url] of [
    ['web', 'http://localhost:3000/area-map'],
    ['showroom', 'http://localhost:3001/area-map?role=controller'],
  ]) {
    const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.goto(url, { timeout: 60000, waitUntil: 'commit' });
    console.log(`Loaded ${name} document`);
    const filters = page.locator('[data-map-panel="filters"]');
    await filters.waitFor({ timeout: 60000 });
    console.log(`Mounted ${name} filters`);
    const categories = filters.locator('button[aria-pressed]');
    assert.equal(await categories.count(), 8);
    assert.equal(await filters.locator('button[aria-pressed="true"]').count(), 0);
    assert.deepEqual(await filters.locator('select').evaluateAll(nodes => nodes.map(node => node.value)), ['all', 'nearest', 'normal']);
    const hospital = filters.getByRole('button', { name: 'Hospitals', exact: true });
    await hospital.click();
    assert.equal(await hospital.getAttribute('aria-pressed'), 'true');
    assert.equal(await filters.locator('button[aria-pressed="true"]').count(), 1);
    await hospital.click();
    assert.equal(await filters.locator('button[aria-pressed="true"]').count(), 0);
    await page.getByRole('button', { name: 'View all', exact: true }).click();
    assert.equal(await filters.locator('button[aria-pressed="true"]').count(), 8);
    await filters.getByRole('button', { name: 'Clear All', exact: true }).click();
    assert.equal(await filters.locator('button[aria-pressed="true"]').count(), 0);
    assert(await page.getByText('Select a category to explore nearby places.', { exact: true }).isVisible());
    assert.deepEqual(errors, []);
    console.log(`PASS ${name}: empty defaults, individual toggles, View all, Clear All, Quick Filters unchanged`);
    await page.close();
  }
} finally {
  await browser.close();
}
