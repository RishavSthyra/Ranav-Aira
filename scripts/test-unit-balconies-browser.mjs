import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
const require=createRequire(import.meta.url);
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const origin=process.env.TEST_ORIGIN||'http://localhost:3002';
// Media-only smoke test does not require the separately deployed indoor assets.
const mediaOnly=process.env.BALCONY_MEDIA_ONLY==='1';
const manifest=JSON.parse(fs.readFileSync('data/interior-balcony-units-v1/manifest.json','utf8'));
const browser=await chromium.launch({channel:'chrome',headless:true,args:['--enable-unsafe-swiftshader','--use-angle=swiftshader']});
const page=await browser.newPage({viewport:{width:1440,height:900}});
page.setDefaultTimeout(120000);
const errors=[],bad=[],tiles=[];
let tourRefetches=0;
page.on('request',r=>{
  if(new URL(r.url()).pathname==='/walkthrough'&&r.headers().rsc==='1') tourRefetches++;
  if(new URL(r.url()).pathname.startsWith('/interior-balcony-units-v1/')) bad.push('Unexpected local balcony request');
});
page.on('pageerror',e=>errors.push(e.message));
page.on('response',r=>{
  if(r.url().includes('/interior-balcony-units-v1/')) {
    if(!r.ok()) bad.push(r.status()+' '+new URL(r.url()).pathname);
    if(r.url().includes('/tiles/')) tiles.push(decodeURIComponent(r.url()));
  }
});
// Optional test-only mirror for the existing signed cloud artwork/interiors.
// Balcony requests always use the real Cloudflare assets, never the local mirror.
if(process.env.PLAN_TEST_ASSET_ROOT) await page.route('**/*',async route=>{
  const pathname=decodeURIComponent(new URL(route.request().url()).pathname);
  if(pathname.startsWith('/TULA/') && !pathname.includes('/interior-balcony-units-v1/')) {
    const root=path.resolve(process.env.PLAN_TEST_ASSET_ROOT), file=path.resolve(root,pathname.slice(1));
    if(file.startsWith(root+path.sep)&&fs.existsSync(file)) return route.fulfill({path:file});
  }
  return route.continue();
});
const ready=(mode,id)=>page.locator('[data-interior-mode="'+mode+'"][data-interior-ready="true"]'+(id?'[data-interior-node="'+id+'"]':'')).waitFor();
fs.mkdirSync('tmp/unit-balconies',{recursive:true});
try {
  for(const unit of (process.env.BALCONY_TEST_UNITS||'A-101,A-102,A-104,A-105').split(',')) {
    console.log('CHECK '+unit);
    const [tower,number]=unit.split('-');
    const u=new URL('/walkthrough',origin);
    for(const [k,v] of Object.entries({tower:'Tower '+tower,flatNumber:number.slice(-2),floorLabel:number.slice(0,-2),mode:'bare-shell'})) u.searchParams.set(k,v);
    await page.goto(u.href,{waitUntil:'domcontentloaded'});
    await ready('bare-shell');
    const modes=await page.getByRole('button',{name:/view furnished/i}).count()?['bare-shell','furnished']:['bare-shell'];
    for(const mode of modes) {
      const beforeModeRefetches=tourRefetches;
      if(mode==='furnished') await page.getByRole('button',{name:/view furnished/i}).click();
      await ready(mode);
      assert.equal(tourRefetches,beforeModeRefetches,'Mode toggle must not re-fetch/reset the unit tour');
      console.log('READY '+unit+' '+mode);
      const map=page.locator('[data-interior-minimap]:visible');
      const balconies=map.locator('[data-pano-node^="unit_balcony_"]');
      assert.equal(await balconies.count(),manifest.units[unit].length);
      for(const width of [390,768,1440,2560]) {
        await page.setViewportSize({width,height:width>2000?1440:900});
        await page.mouse.move(0,0);
        await page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));
        const points=await balconies.evaluateAll(els=>els.map(el=>{
          const b=el.getBoundingClientRect();
          return {id:el.dataset.panoNode,reachable:document.elementFromPoint(b.x+b.width/2,b.y+b.height/2)?.closest('[data-pano-node]')===el};
        }));
        for(const p of points) assert(p.reachable,unit+'/'+mode+'/'+width+' covered: '+p.id);
      }
      await page.setViewportSize({width:1440,height:900});
      const positions=()=>map.locator('[data-pano-node]').evaluateAll(els=>els.map(el=>[el.dataset.panoNode,el.style.left,el.style.top]));
      const before=await positions();
      for(const entry of manifest.units[unit]) {
        console.log('SELECT '+unit+' '+mode+' '+entry.room);
        const id='unit_balcony_'+unit+'_'+entry.room;
        const indoorId=await page.locator('[data-interior-node]').getAttribute('data-interior-node');
        await map.locator('[data-pano-node="'+id+'"]').click();
        await ready(mode,id);
        await page.waitForFunction(id=>document.querySelector('[data-interior-minimap] [data-pano-node="'+id+'"]')?.getAttribute('aria-current')==='location',id);
        const deadline=Date.now()+60000;
        while(!tiles.some(url=>url.includes(entry.folder+'/tiles/'))&&Date.now()<deadline) await new Promise(r=>setTimeout(r,100));
        assert(tiles.some(url=>url.includes(entry.folder+'/tiles/')),unit+' must load actual balcony tiles');
        assert.deepEqual(await positions(),before,'Map positions never move on selection');
        await page.screenshot({path:'tmp/unit-balconies/'+unit+'-'+mode+'-'+entry.room+'.png'});
        // The doorway is behind the restricted balcony view, so a directional
        // arrow need not be visible. Return through the same indoor minimap POI.
        if(!mediaOnly) {
          assert(indoorId && !indoorId.startsWith('unit_balcony_'), 'Indoor media must be available for navigation regression tests');
          await map.locator('[data-pano-node="'+indoorId+'"]').click();
          await page.waitForFunction(()=>{
            const el=document.querySelector('[data-interior-node]');
            return el?.getAttribute('data-interior-ready')==='true'&&!el.getAttribute('data-interior-node').startsWith('unit_balcony_');
          });
        }
      }
      console.log('PASS '+unit+' '+mode+': actual-unit cloud tiles, balcony selection'+(mediaOnly?'':'/return')+', stable map, mobile/tablet/desktop POI hit targets');
    }
  }
  assert(tiles.length > 0, 'Must load balcony tiles');
  assert(tiles.every(url => new URL(url).protocol === 'https:' &&
    new URL(url).origin !== origin &&
    new URL(url).pathname.startsWith('/TULA/Panos/interior-balcony-units-v1/')),
    'Every balcony tile must come from the remote signed asset path');
  assert.deepEqual(errors,[]); assert.deepEqual(bad,[]);
} catch(error) {
  console.error('Browser errors:',errors,'Failed balcony media:',bad);
  console.error('Viewer:',await page.locator('[data-interior-node]').evaluateAll(els=>els.map(el=>({
    node:el.getAttribute('data-interior-node'),mode:el.getAttribute('data-interior-mode'),ready:el.getAttribute('data-interior-ready')
  }))));
  console.error('Page text:',(await page.locator('body').innerText()).slice(-1800));
  await page.screenshot({path:'tmp/unit-balconies/failure.png'}).catch(()=>{});
  throw error;
} finally { await browser.close(); }
