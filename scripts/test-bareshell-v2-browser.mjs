import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url);
const {chromium}=require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const root='data/interior-bareshell-48-plans-v2';
const manifest=JSON.parse(fs.readFileSync(root+'/manifest.json','utf8'));
const origin=process.env.TEST_ORIGIN||'http://localhost:3000';
const browser=await chromium.launch({channel:'chrome',headless:true,args:['--enable-unsafe-swiftshader','--use-angle=swiftshader']});
const page=await browser.newPage({viewport:{width:1280,height:800}});
page.setDefaultTimeout(90000);
const errors=[],failedV2=[],v2Requests=[];
page.on('pageerror',error=>errors.push(error.message));
page.on('response',response=>{if(new URL(response.url()).pathname.includes('/interior-bareshell-48-plans-v2/')) {
  assert(new URL(response.url()).protocol==='https:' && new URL(response.url()).pathname.startsWith('/TULA/Panos/'), 'Bare-shell v2 must load from Cloudflare');
  v2Requests.push(new URL(response.url()).pathname);if(!response.ok())failedV2.push(response.status()+' '+new URL(response.url()).pathname);
}});
fs.mkdirSync('tmp/bareshell-v2',{recursive:true});
try {
  for(const [planId,tower,flat,floor] of [['P01','A','01','G'],['P07','A','04','G'],['P09','A','05','G'],['P33','C','04','6'],['P48','D','05','3']]) {
    const record=manifest.plans.find(p=>p.planId===planId);
    const plan=JSON.parse(fs.readFileSync(path.join(root,record.manifest),'utf8'));
    await page.goto(`${origin}/walkthrough?tower=Tower+${tower}&flatNumber=${flat}&floorLabel=${floor}&mode=bare-shell`,{waitUntil:'domcontentloaded'});
    const ready=id=>page.locator(`[data-interior-mode="bare-shell"][data-interior-ready="true"][data-interior-node="${id}"]`).waitFor();
    await ready(plan.panos[0].id);
    assert.equal(await page.locator('[data-interior-minimap]:visible [data-pano-node]:not([data-pano-node^="unit_balcony_"])').count(),20);
    await page.locator('button[data-navigation-target]:visible:enabled').first().click();
    await page.waitForFunction(first=>{
      const el=document.querySelector('[data-interior-node]');return el?.getAttribute('data-interior-ready')==='true'&&el?.getAttribute('data-interior-node')!==first;
    },plan.panos[0].id);
    for(const pano of [plan.panos.at(-1),plan.panos[0]]) {
      await page.locator(`[data-interior-minimap]:visible [data-pano-node="${pano.id}"]`).click();
      await ready(pano.id);
    }
    await page.screenshot({path:`tmp/bareshell-v2/${planId}.png`});
    assert(v2Requests.some(url=>decodeURIComponent(url).includes(path.dirname(record.manifest))&&url.includes('/tiles/')),
      `${planId} must render actual Cloudflare v2 tiles, not previews alone`);
    console.log(`PASS ${planId}: v2 tiles, 20 matching map points, arrow movement, first/last pano selection`);
    if(planId==='P33') {
      await page.getByRole('button',{name:/view furnished/i}).click();
      await page.locator('[data-interior-mode="furnished"][data-interior-ready="true"]').waitFor();
      const furnishedNode=await page.locator('[data-interior-node]').getAttribute('data-interior-node');
      assert(furnishedNode.startsWith('spline_pano_'), 'Original furnished cameras must remain in use');
      await page.getByRole('button',{name:/view bare shell/i}).click();
      await ready(plan.panos[0].id);
      console.log('PASS C-604: original furnished mode preserved; bare-shell toggle returns to matching v2 P33');
    }
  }
  assert.deepEqual(errors,[]);assert.deepEqual(failedV2,[]);
  console.log(`PASS: ${v2Requests.length} successful Cloudflare v2 media responses; no browser exceptions`);
} catch(error) {
  await page.screenshot({path:'tmp/bareshell-v2/failure.png'}).catch(()=>{});
  throw error;
} finally {await browser.close();}
