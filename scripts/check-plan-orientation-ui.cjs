const { chromium } = require('C:/Users/HP/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright');
const fs = require('node:fs');
const assert = require('node:assert/strict');
const path = require('node:path');

(async () => {
  const browser = await chromium.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true });
  try {
    const page = await browser.newPage({viewport:{width:1920,height:1080}});
    page.setDefaultTimeout(60000);
    if (process.env.PLAN_TEST_ASSET_ROOT) {
      // Optional offline fixtures: exact deployed AVIFs, not replacement art.
      await page.route('**/api/sign-asset?*', async route => {
        const key = new URL(route.request().url()).searchParams.get('key');
        if (!key.startsWith('TULA/Images/unit-plans/')) return route.continue();
        await route.fulfill({json:{url:`/__plan_fixture?key=${encodeURIComponent(key)}`}});
      });
      await page.route('**/__plan_fixture?*', async route => {
        const key = new URL(route.request().url()).searchParams.get('key');
        await route.fulfill({path:path.join(process.env.PLAN_TEST_ASSET_ROOT,key),contentType:'image/avif'});
      });
    }
    const base = process.env.PLAN_TEST_URL || 'http://localhost:3298';
    const response = await page.request.get(`${base}/api/inventory`, { timeout:120000 });
    const { apartments } = await response.json();
    const units = ['A-101','A-G04'].map(title => apartments.find(a=>a.title===title));
    assert(units.every(Boolean), 'Expected example inventory units');
    await page.goto(`${base}/master-plan/compare?units=${units[0].id}&units=${units[1].id}`,{timeout:120000});
    await page.waitForFunction(() => [...document.querySelectorAll('article img')].length===2 && [...document.querySelectorAll('article img')].every(img=>img.complete && img.naturalWidth>10), null, {timeout:120000});
    await page.waitForTimeout(1000);
    for(const [i, rotation] of [0,0].entries()) {
      const card=page.locator('article').nth(i);
      assert.equal(await card.locator('[data-unit-plan-rotation]').getAttribute('data-unit-plan-rotation'),String(rotation));
      const boxes=await card.locator('[data-unit-plan-rotation]').evaluate(el=>({outer:el.getBoundingClientRect().toJSON(),inner:el.querySelector('[data-unit-plan-frame]').getBoundingClientRect().toJSON()}));
      assert(Math.abs(boxes.outer.width-boxes.inner.width)<2 && Math.abs(boxes.outer.height-boxes.inner.height)<2,JSON.stringify(boxes));
    }
    fs.mkdirSync('tmp/plan-orientations',{recursive:true});
    await page.screenshot({path:'tmp/plan-orientations/compare-fixed.png'});
    await page.getByRole('button',{name:'Enlarge A-101 floor plan',exact:true}).click();
    await page.waitForTimeout(800);
    const enlarged=page.getByAltText('A-101 enlarged floor plan');
    assert.equal(await enlarged.locator('xpath=../..').getAttribute('data-unit-plan-rotation'),'0');
    await page.screenshot({path:'tmp/plan-orientations/enlarged-fixed.png'});
    console.log('PASS: comparison cards and enlarged plan have matching original artwork orientation and fitting frames.');
    await page.getByRole('button',{name:'Close enlarged floor plan',exact:true}).click({position:{x:10,y:10}});
    for (const width of [768,1280,3840]) {
      await page.setViewportSize({width,height:width===3840?2160:1024});
      await page.waitForTimeout(400);
      const fits=await page.locator('article [data-unit-plan-rotation]').evaluateAll(els=>els.every(el=>{
        const a=el.getBoundingClientRect(),b=el.firstElementChild.getBoundingClientRect();
        return a.width>0 && a.height>0 && Math.abs(a.width-b.width)<2 && Math.abs(a.height-b.height)<2;
      }));
      assert(fits,`Original plans must fit at ${width}px`);
    }
    console.log('PASS: responsive plan fitting at 768, 1280 and 3840 pixels.');
    if(process.env.PLAN_TEST_MASTER) {
      await page.setViewportSize({width:1920,height:1080});
      await page.goto(`${base}/master-plan`,{timeout:120000});
      await page.locator('label').filter({hasText:/^Block A$/}).filter({visible:true}).click();
      await page.locator('label').filter({hasText:/^4 BHK$/}).filter({visible:true}).click();
      await page.locator('input[placeholder="Search unit number"]:visible').fill('101');
      await page.waitForTimeout(1200);
      const block=page.locator('label').filter({hasText:/^Block A$/}).filter({visible:true});
      if(await block.getAttribute('data-active')!=='true') await block.click();
      // The results use continuous layout animation while camera assets load.
      await page.getByText('A-101',{exact:true}).filter({visible:true}).click({force:true});
      const open=page.getByRole('button',{name:'Enlarge A-101 floor plan',exact:true}).filter({visible:true});
      await open.click();
      await page.waitForTimeout(1200);
      const image=page.getByAltText('A-101 enlarged floor plan');
      await image.waitFor();
      assert.equal(await image.locator('xpath=../..').getAttribute('data-unit-plan-rotation'),'0');
      const zoom=page.getByRole('button',{name:'Zoom floor plan in',exact:true});
      if(await zoom.count()) {
        await zoom.click();
        await page.waitForTimeout(300);
        assert.equal(await image.locator('xpath=../..').getAttribute('data-unit-plan-rotation'),'0');
        assert.equal(await page.evaluate(()=>window.visualViewport.scale),1);
      }
      await page.screenshot({path:'tmp/plan-orientations/selected-unit-fixed.png'});
      console.log('PASS: selected-unit enlarged orientation and existing plan-only zoom.');
    }
  } finally {await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
