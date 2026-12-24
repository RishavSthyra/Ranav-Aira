import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
const require = createRequire(import.meta.url);
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const origin = process.env.TEST_ORIGIN || 'http://localhost:3000';
const output = await mkdtemp(path.join(tmpdir(), 'tula-responsive-'));
const browser = await chromium.launch({ channel: 'chrome', headless: true,
  args: ['--enable-unsafe-swiftshader', '--use-angle=swiftshader'] });
const context = await browser.newContext({ hasTouch: true, viewport: { width: 1024, height: 768 } });
const page = await context.newPage();
page.setDefaultTimeout(45000);
const errors = [];
page.on('pageerror', e => errors.push(e.message));
try {
  const routes = process.env.TEST_ROUTES?.split(';') || ['/master-plan', '/area-map', '/project-overview', '/amenities', '/master-plan/compare', '/walkthrough?tower=Tower+B&flatNumber=06&floorLabel=6', '/exterior-walkthrough'];
  for (const route of routes) {
    await page.goto(origin + route, { waitUntil: 'domcontentloaded', timeout: 120000 });
    // Dev compilation and large panorama imports can finish after DOMContentLoaded.
    // Wait for the actual interactive layout before measuring, not its SSR shell.
    if (route === '/master-plan') {
      await page.waitForFunction(() => {
        const e = document.querySelector('[data-scroll-area="sidebar"]');
        const r = e?.getBoundingClientRect();
        return r && r.width > 0 && r.right <= innerWidth && getComputedStyle(e.closest('aside')).opacity === '1';
      }, null, { timeout: 120000 });
    } else if (route.startsWith('/walkthrough')) {
      await page.locator('[data-interior-ready="true"]').waitFor({timeout:120000});
    } else if (route === '/exterior-walkthrough') {
      await page.getByRole('button', {name:'Play pano trail', exact:true}).waitFor({timeout:120000});
      await page.locator('[data-tula-brand-preloader]').waitFor({state:'hidden',timeout:120000});
    } else if (route === '/master-plan/compare') {
      await page.getByRole('button', {name:/A-G01/}).first().click();
    }
    await page.waitForTimeout(1800);
    for (const [width, height] of [[1024,768], [1280,720], [1920,1080], [3840,2160]]) {
      await page.setViewportSize({width,height});
      await page.waitForTimeout(1500);
      const layout = await page.evaluate(() => {
        const visible = e => e.getBoundingClientRect().width > 0 && e.getBoundingClientRect().height > 0 && getComputedStyle(e).visibility !== 'hidden';
        const rect = e => { const r=e.getBoundingClientRect(); return {x:r.x,y:r.y,width:r.width,height:r.height}; };
        return { width: innerWidth, scrollWidth: document.documentElement.scrollWidth,
          compact: matchMedia('(max-width: 1023px)').matches,
          panels: [...document.querySelectorAll('aside, [data-scroll-area="sidebar"], .interior-minimap-desktop, .interior-minimap-compact')].filter(visible).map(rect),
          nav: [...document.querySelectorAll('.desktop-site-rail')].filter(visible).map(rect) };
      });
      assert(layout.scrollWidth <= width + 1, `${route} horizontal overflow at ${width}: ${layout.scrollWidth}`);
      if (route === '/master-plan') {
        assert(layout.panels.some(r=>r.x > width/2 && r.width < width/2 && r.x+r.width <= width+1), 'Masterplan sidebar must stay on-screen at the side on touch screens');
      }
      if(width===1024 || width===1920) await page.screenshot({path:path.join(output,route.split('?')[0].replaceAll('/','-')+'-'+width+'.png')});
      console.log(JSON.stringify({route, ...layout}));
    }
    await page.setViewportSize({width:390,height:844});
    await page.waitForTimeout(400);
    assert(await page.evaluate(()=>document.documentElement.scrollWidth <= innerWidth+1), route+' mobile overflow');
    await page.setViewportSize({width:1024,height:768});
  }
  console.log(JSON.stringify({output, errors}, null, 2));
  assert.deepEqual(errors, []);
} finally { await browser.close(); }
