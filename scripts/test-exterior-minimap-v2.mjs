import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const browser = await chromium.launch({ channel: 'chrome', headless: true,
  args: ['--enable-unsafe-swiftshader', '--use-angle=swiftshader'] });
const page = await browser.newPage({viewport:{width:1600,height:900}});
page.setDefaultTimeout(90000);
fs.mkdirSync('tmp/minimap-v2',{recursive:true});
const expected = fs.readFileSync('public/exterior-masterplan-compass.avif');
try {
  for (const [name,origin,route,expand] of [
    ['web', process.env.TEST_ORIGIN || 'http://localhost:3000', '/exterior-walkthrough', true],
    ['showroom-controller', process.env.SHOWROOM_TEST_ORIGIN || 'http://localhost:3001', '/exterior-control', false],
    // The presentation display is intentionally inert; test its compact map without clicking.
    ['showroom-display', process.env.SHOWROOM_TEST_ORIGIN || 'http://localhost:3001', '/exterior-walkthrough?role=display', false],
  ]) {
    if(process.env.TEST_VIEW && process.env.TEST_VIEW!==name) continue;
    const response = await page.request.get(origin+'/exterior-masterplan-compass.avif');
    assert.equal(response.status(),200);
    assert((await response.body()).equals(expected), name+' must serve the identical compass file');
    await page.goto(origin+route,{waitUntil:'domcontentloaded',timeout:120000});
    const image = page.locator('img[src="/exterior-masterplan-compass.avif"]:visible').first();
    await image.waitFor();
    await page.waitForFunction(() => [...document.images].some(img =>
      img.src.endsWith('/exterior-masterplan-compass.avif') && img.complete && img.naturalWidth===7680 && img.naturalHeight===4320));
    await page.locator('[data-tula-brand-preloader="true"]').waitFor({state:'hidden',timeout:120000});
    if(expand) await page.getByRole('button',{name:'Expand minimap',exact:true}).first().click();
    for(const width of [1600,1024]) {
      await page.setViewportSize({width,height:900});
      await page.waitForTimeout(500);
      // The compact circular map remains mounted behind the expanded overlay.
      // Check the largest image plane, not the last (compact) DOM instance.
      const box=await page.locator('img[src="/exterior-masterplan-compass.avif"]:visible').evaluateAll(images =>
        images.map(img => {const s=getComputedStyle(img);return {width:parseFloat(s.width),height:parseFloat(s.height)};})
          .sort((a,b)=>b.width*b.height-a.width*a.height)[0]);
      assert(box && box.width>0 && box.height>0);
      assert(Math.abs(box.width/box.height-16/9)<0.02, name+' must preserve image ratio');
      await page.screenshot({path:'tmp/minimap-v2/'+name+'-'+width+'.png'});
    }
    console.log('PASS '+name+': identical compass image, native 7680x4320, 16:9 layout at desktop/tablet widths');
  }
} catch(error) {
  await page.screenshot({path:'tmp/minimap-v2/failure.png'}).catch(()=>{});
  throw error;
} finally {await browser.close();}
