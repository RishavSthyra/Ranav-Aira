import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');

(async () => {
  const browser = await chromium.launch({channel:'chrome', headless:true, args:['--enable-unsafe-swiftshader','--use-angle=swiftshader']});
  const page = await browser.newPage({viewport:{width:1920,height:1080}});
  page.setDefaultTimeout(90000);
  try {
    const response = await page.goto(`${process.env.TEST_ORIGIN || 'http://localhost:3000'}/master-plan`, {waitUntil:'domcontentloaded'});
    assert(response.ok(), `Master-plan preview returned HTTP ${response.status()}`);
    console.log('Loaded master plan');
    await page.locator('label').filter({hasText:/^Block A$/}).filter({visible:true}).click();
    await page.locator('label').filter({hasText:/^4 BHK$/}).filter({visible:true}).click();
    await page.locator('input[placeholder="Search unit number"]:visible').fill('101');
    // Inventory refresh/initial master-plan selection can reset the first
    // filter while the page is still settling after hydration.
    await page.waitForTimeout(1500);
    const block = page.locator('label').filter({hasText:/^Block A$/}).filter({visible:true});
    if (await block.getAttribute('data-active') !== 'true') await block.click();
    await page.getByText('A-101',{exact:true}).filter({visible:true}).click({force:true});
    await page.getByRole('button',{name:'Enlarge A-101 floor plan',exact:true}).filter({visible:true}).click();
    const dialog = page.getByRole('dialog',{name:'A-101 interactive floor plan'});
    await dialog.waitFor();
    await dialog.getByAltText('A-101 enlarged floor plan').evaluate(image => image.decode());
    const controls = dialog.getByRole('group',{name:'Floor plan zoom controls'});
    const zoomIn = controls.getByRole('button',{name:'Zoom floor plan in'});
    const zoomOut = controls.getByRole('button',{name:'Zoom floor plan out'});
    const reset = controls.getByRole('button',{name:'Reset floor plan zoom'});
    for (const [width,height] of [[390,844],[844,390],[768,1024],[1920,1080],[3840,2160]]) {
      await page.setViewportSize({width,height});
      await page.waitForTimeout(400);
      const toolbar = await controls.boundingBox();
      const plan = await dialog.locator('[data-scroll-area="floor-plan-zoom"]').boundingBox();
      assert(toolbar.x >= plan.x+plan.width+6, `Controls must be outside the clipped plan viewport at ${width}px`);
      assert(toolbar.x+toolbar.width <= width && toolbar.y+toolbar.height <= height && toolbar.y >= 0);
      assert(toolbar.width <= 46, 'Compact vertical controls');
      assert(await zoomOut.isDisabled());
      await zoomIn.click();
      await controls.getByLabel('Zoom 140 percent',{exact:true}).waitFor();
      assert(await zoomOut.isEnabled());
      await reset.click();
      await controls.getByLabel('Zoom 100 percent',{exact:true}).waitFor();
      console.log(`PASS ${width}x${height}: no overlap; zoom and reset work`);
    }
    await page.setViewportSize({width:1440,height:1000});
    await page.waitForTimeout(400);
    await page.screenshot({path:'tmp/floor-plan-right-zoom.png'});
    await dialog.getByRole('button',{name:'Close enlarged floor plan',exact:true}).last().click();
    await dialog.waitFor({state:'hidden'});
  } catch (error) {
    await page.screenshot({path:'tmp/floor-plan-zoom-failure.png'});
    console.error((await page.locator('body').innerText()).slice(0,4000));
    throw error;
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode=1; });
