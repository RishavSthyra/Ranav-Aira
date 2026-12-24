import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFile, mkdir } from 'node:fs/promises';
import path from 'node:path';
const require = createRequire(import.meta.url);
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const calibration = JSON.parse(await readFile('data/interior-furnished-v1/minimap-points.json', 'utf8'));
const origin = process.env.TEST_ORIGIN || 'http://localhost:3000';
const out = 'tmp/furnished-minimap';
await mkdir(out, { recursive: true });
const browser = await chromium.launch({ channel: 'chrome', headless: true,
  args: ['--enable-unsafe-swiftshader', '--use-angle=swiftshader'] });
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
page.setDefaultTimeout(90000);
const errors = [];
page.on('pageerror', error => errors.push(error.message));
// Optional local mirror only in the test; runtime still uses signed cloud media.
if (process.env.PLAN_TEST_ASSET_ROOT) await page.route('**/*', async route => {
  const pathname = decodeURIComponent(new URL(route.request().url()).pathname);
  if (pathname.startsWith('/TULA/')) {
    const root = path.resolve(process.env.PLAN_TEST_ASSET_ROOT);
    const target = path.resolve(root, pathname.slice(1));
    if (target.startsWith(root + path.sep)) {
      try { return await route.fulfill({ path: target }); } catch { /* use actual response */ }
    }
  }
  return route.continue();
});
try {
  for (const [id, flat] of [['3-5bhk', '04'], ['4bhk', '01']]) {
    if (process.argv.includes('--only-4bhk') && id !== '4bhk') continue;
    await page.goto(`${origin}/walkthrough?tower=Tower+A&flatNumber=${flat}&floorLabel=1`, {waitUntil:'domcontentloaded'});
    await page.locator('[data-interior-mode="furnished"][data-interior-ready="true"]').waitFor();
    const expected = calibration[id].points;
    for (const width of [390, 768, 1440, 2560]) {
      await page.setViewportSize({width, height: width > 2000 ? 1440 : 900});
      await page.mouse.move(0, 0);
      const map = page.locator('[data-interior-minimap]:visible');
      await map.waitFor();
      const actual = await map.locator('[data-pano-node]').evaluateAll(elements => elements.map(el => {
        const box = el.getBoundingClientRect();
        return { id:el.dataset.panoNode, left:parseFloat(el.style.left), top:parseFloat(el.style.top),
          width:box.width, height:box.height,
          coveredBy:document.elementFromPoint(box.x+box.width/2,box.y+box.height/2)?.closest('[data-pano-node]')?.getAttribute('data-pano-node'),
          reachable:document.elementFromPoint(box.x+box.width/2,box.y+box.height/2)?.closest('[data-pano-node]') === el };
      }));
      const interior = actual.filter(p => !p.id.startsWith('unit_balcony_'));
      assert.equal(interior.length, Object.keys(expected).length);
      for (const p of actual) {
        assert(p.reachable, `${id}, ${width}px: marker hidden by another control: ${JSON.stringify(p)}`);
        if (p.id.startsWith('unit_balcony_')) continue;
        const source = expected[p.id];
        assert(Math.abs(p.left - (id === '4bhk' ? 100-source.top : source.left)) < 1e-6);
        assert(Math.abs(p.top - (id === '4bhk' ? source.left : source.top)) < 1e-6);
        assert(p.reachable, `${id}, ${width}px: marker hidden by another control: ${JSON.stringify(p)}`);
      }
      await page.screenshot({path:`${out}/${id}-browser-${width}.png`});
      console.log(`PASS ${id}: ${width}px, fixed positions and all marker centres reachable`);
    }
    await page.setViewportSize({width:1440,height:900});
    const points = page.locator('[data-interior-minimap]:visible [data-pano-node]');
    const positions = () => points.evaluateAll(elements => elements.map(el => [el.dataset.panoNode,el.style.left,el.style.top]));
    const before = await positions();
    for (const node of [Object.keys(expected).at(-1), Object.keys(expected)[0]]) {
      await page.locator(`[data-interior-minimap]:visible [data-pano-node="${node}"]`).click();
      await page.locator(`[data-interior-node="${node}"][data-interior-ready="true"]`).waitFor();
      assert.deepEqual(await positions(), before, 'Selecting a pano must never move a minimap point');
    }
    console.log(`PASS ${id}: selecting different rooms keeps the complete map fixed`);
  }
  assert.deepEqual(errors, []);
} finally { await browser.close(); }
