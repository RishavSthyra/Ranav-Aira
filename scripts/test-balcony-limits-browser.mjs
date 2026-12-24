import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url);
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const browser=await chromium.launch({channel:'chrome',headless:true,args:['--enable-unsafe-swiftshader','--use-angle=swiftshader']});
const page=await browser.newPage({viewport:{width:1440,height:900}});
page.setDefaultTimeout(90000);
const errors=[];
page.on('pageerror',e=>errors.push(e.message));
if(process.env.PLAN_TEST_ASSET_ROOT) await page.route('**/*',async route=>{
  const pathname=decodeURIComponent(new URL(route.request().url()).pathname);
  const root=path.resolve(process.env.PLAN_TEST_ASSET_ROOT),file=path.resolve(root,pathname.slice(1));
  if(pathname.startsWith('/TULA/')&&file.startsWith(root+path.sep)&&fs.existsSync(file)) return route.fulfill({path:file});
  return route.continue();
});
const read=()=>page.locator('[data-balcony-limits]').evaluate(el=>JSON.parse(el.dataset.balconyLimits));
const check=async()=>{
  const p=await read(),rad=Math.PI/180;
  const footprint=Math.atan2(Math.tan(p.hFov*rad/2),Math.cos(p.pitch)-Math.tan(p.vFov*rad/2)*Math.abs(Math.sin(p.pitch)));
  const yaw=p.yaw>Math.PI?p.yaw-2*Math.PI:p.yaw;
  assert(yaw-footprint>=p.minYaw-1e-5,JSON.stringify(p));
  assert(yaw+footprint<=p.maxYaw+1e-5,JSON.stringify(p));
  return p;
};
fs.mkdirSync('tmp/balcony-limits',{recursive:true});
try {
 for(const unit of (process.env.BALCONY_TEST_UNITS||'A-1201,A-105,B-106').split(',')) {
  const [tower,number]=unit.split('-');
  const u=new URL('/walkthrough',process.env.TEST_ORIGIN||'http://localhost:3000');
  for(const [k,v] of Object.entries({tower:'Tower '+tower,flatNumber:number.slice(-2),floorLabel:number.slice(0,-2),mode:'bare-shell'}))u.searchParams.set(k,v);
  await page.goto(u.href,{waitUntil:'domcontentloaded'});
  await page.locator('[data-interior-ready="true"]').waitFor();
  const points=page.locator('[data-interior-minimap]:visible [data-pano-node^="unit_balcony_"]');
  const ids=await points.evaluateAll(els=>els.map(el=>el.dataset.panoNode));
  for(const id of ids) {
   await page.locator('[data-interior-minimap]:visible [data-pano-node="'+id+'"]').click();
   await page.locator('[data-interior-node="'+id+'"][data-interior-ready="true"]').waitFor();
   await page.locator('[data-balcony-limits]').waitFor();
   for(const side of ['right','left']) {
    for(let i=0;i<5;i++){
     await page.mouse.move(side==='right'?900:300,450);await page.mouse.down();
     await page.mouse.move(side==='right'?300:900,450,{steps:20});await page.mouse.up();
    }
    await page.waitForTimeout(350);await check();
    await page.screenshot({path:'tmp/balcony-limits/'+id+'-'+side+'.png'});
   }
   for(const width of [390,3840,1440]){await page.setViewportSize({width,height:900});await page.waitForTimeout(150);await check();}
   await page.locator('button[data-navigation-target]:visible:enabled').first().click();
   await page.waitForFunction(()=>!document.querySelector('[data-balcony-limits]'));
   await page.locator('[data-interior-ready="true"]').waitFor();
   console.log('PASS '+id+' drag limits, resize and return indoors');
  }
 }
 assert.deepEqual(errors,[]);
} finally {await browser.close();}
