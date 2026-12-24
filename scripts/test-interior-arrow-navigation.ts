import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { buildExteriorTourGraph } from '../lib/exterior-tour/nodes';
import { FURNISHED_NAVIGATION_MAX_ANGLE, getNavigationPairKey, getViewRelativeNavigationTargets } from '../lib/interior-navigation';
import { getFurnishedNodes, getFurnishedNavigation } from '../lib/furnished-interior-panos';
import { resolveUnitInteriorTour } from '../lib/unit-interior-tours';
import { buildUnitInteriorPanoData } from '../lib/unit-interior-pano-data';
import type { ExteriorPanoNodeSource } from '../lib/exterior-tour/types';

async function main() {
  const require = createRequire(import.meta.url);
  const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
  const browser = await chromium.launch({channel:'chrome',headless:true,args:['--enable-unsafe-swiftshader','--use-angle=swiftshader']});
  const page = await browser.newPage({viewport:{width:1440,height:900}});
  page.setDefaultTimeout(60000);
  const errors: string[] = [];
  page.on('pageerror', (error: Error) => errors.push(error.message));
  page.on('console', (message: any) => {if(message.type()==='error')console.log('BROWSER',message.text().slice(0,300));});
  const origin = process.env.TEST_ORIGIN || 'http://localhost:3000';
  if(process.env.PLAN_TEST_ASSET_ROOT) await page.route('**/*',async (route: any)=>{
    const pathname = decodeURIComponent(new URL(route.request().url()).pathname);
    if(pathname.startsWith('/TULA/')) {
      const root=path.resolve(process.env.PLAN_TEST_ASSET_ROOT!);
      const target=path.resolve(root,pathname.slice(1));
      if(target.startsWith(root+path.sep)&&fs.existsSync(target)) return route.fulfill({path:target});
    }
    return route.continue();
  });
  const ready = (id?:string) => page.locator(`[data-interior-ready="true"]${id?`[data-interior-node="${id}"]`:''}`).waitFor();
  const current = () => page.locator('[data-interior-node]').getAttribute('data-interior-node');
  async function rotate(yaw:number) {
    await page.evaluate((yaw:number)=>{
      const host=Array.from(document.querySelectorAll('*')).find((el:any)=>el.photoSphereViewer) as any;
      if(!host)throw new Error('Viewer not found');
      host.photoSphereViewer.rotate({yaw,pitch:0});
    },yaw);
    // React intentionally throttles the arrow labels by 80 ms. Wait for that
    // UI snapshot before resolving a button, otherwise Playwright can hold a
    // previously matching arrow that becomes disabled after the camera turns.
    await page.waitForFunction((yaw:number)=>{
      const actual=Number(document.querySelector('[data-interior-yaw]')?.getAttribute('data-interior-yaw'));
      return Math.abs(Math.atan2(Math.sin(actual-yaw),Math.cos(actual-yaw)))<0.001;
    },yaw);
  }
  type Step = {to:string;yaw:number};
  async function traverse(id:string, query:string, nodes:ExteriorPanoNodeSource[], navigation:ReturnType<typeof getFurnishedNavigation>, cone:number) {
    const graph=buildExteriorTourGraph(nodes);
    const blocked=new Set(navigation.blocked.map(([a,b])=>getNavigationPairKey(a,b)));
    const edges=new Map<string,Step[]>();
    for(const node of graph.nodes) {
      const choices=new Map<string,Step>();
      for(let angle=0;angle<360;angle+=5) {
        const yaw=angle*Math.PI/180;
        const targets=getViewRelativeNavigationTargets(graph,node,yaw,true,blocked,navigation.pairs,navigation.yawOverrides,cone);
        for(const target of Object.values(targets)) if(target.node&&!choices.has(target.node.id)) choices.set(target.node.id,{to:target.node.id,yaw});
      }
      edges.set(node.id,[...choices.values()]);
    }
    await page.goto(origin+'/walkthrough?'+query,{waitUntil:'domcontentloaded'});
    await ready();
    console.log(`READY ${id}: ${await current()}`);
    const entry=await current();
    const seen=new Set<string>([entry]);
    let moves=0;
    for(const goal of [...graph.order,entry]) {
      if(seen.has(goal)&&goal!==entry)continue;
      const queue=[{id:await current(),steps:[] as Step[]}], searched=new Set<string>();
      let steps:Step[]|undefined;
      while(queue.length) {
        const item=queue.shift()!;
        if(item.id===goal){steps=item.steps;break;}
        if(searched.has(item.id))continue;
        searched.add(item.id);
        for(const step of edges.get(item.id)??[])queue.push({id:step.to,steps:[...item.steps,step]});
      }
      assert(steps,`${id}: no arrow route to ${goal}`);
      for(const step of steps) {
        console.log(`CLICK ${id}: ${await current()} -> ${step.to} at ${step.yaw}`);
        await rotate(step.yaw);
        const arrow=page.locator(`button[data-navigation-target="${step.to}"]:visible:enabled`).first();
        await arrow.waitFor();
        await arrow.click();
        await ready(step.to);
        seen.add(step.to); moves++;
        if(moves%10===0)console.log(`${id}: ${moves} arrow clicks, ${seen.size}/${nodes.length} visited`);
      }
    }
    assert.equal(seen.size,nodes.length);
    console.log(`PASS ${id}: all ${seen.size} panos reached using ${moves} real arrow clicks; returned to entry`);
  }
  try {
    if(process.argv.includes('--4bhk-only')) {
      await traverse('4bhk A-801','tower=Tower+A&flatNumber=01&floorLabel=8&bhk=4',getFurnishedNodes('4bhk'),getFurnishedNavigation('4bhk'),FURNISHED_NAVIGATION_MAX_ANGLE);
      assert.deepEqual(errors,[]);
      return;
    }
    if(!process.argv.includes('--c33-only')) {
      for(const id of ['3-5bhk','4bhk'] as const) await traverse(id,`tower=Tower+A&flatNumber=${id==='4bhk'?'01':'04'}&floorLabel=1`,getFurnishedNodes(id),getFurnishedNavigation(id),FURNISHED_NAVIGATION_MAX_ANGLE);
      const tour=resolveUnitInteriorTour({tower:'Tower A',flatNumber:'01',floor:1})!;
      assert(tour.kind==='unit-bare-shell');
      const data=JSON.parse(fs.readFileSync(path.join('data/interior-bareshell-48-plans-v2',tour.plan.manifest),'utf8'));
      const built=buildUnitInteriorPanoData(tour.plan,data);
      await traverse(tour.plan.planId,'tower=Tower+A&flatNumber=01&floorLabel=1&mode=bare-shell',built.config.bareShellNodes,
        {pairs:built.additionalNavigationPairs,blocked:built.blockedNavigationPairs,yawOverrides:[]},180);
    }
    const c33=resolveUnitInteriorTour({tower:'Tower C',flatNumber:'04',floor:6})!;
    assert(c33.kind==='unit-bare-shell' && c33.plan.planId==='P33');
    const c33Data=JSON.parse(fs.readFileSync(path.join('data/interior-bareshell-48-plans-v2',c33.plan.manifest),'utf8'));
    const c33Built=buildUnitInteriorPanoData(c33.plan,c33Data);
    await traverse('P33','tower=Tower+C&flatNumber=04&floorLabel=6&mode=bare-shell',c33Built.config.bareShellNodes,
      {pairs:c33Built.additionalNavigationPairs,blocked:c33Built.blockedNavigationPairs,yawOverrides:[]},180);
    assert.deepEqual(errors,[]);
  } catch(error) {
    console.log('FAILED STATE',await page.locator('[data-interior-node]').evaluateAll((elements:any[])=>elements.map(el=>({node:el.dataset.interiorNode,ready:el.dataset.interiorReady,yaw:el.dataset.interiorYaw,arrows:Array.from(el.querySelectorAll('[data-navigation-target]')).map((b:any)=>({label:b.ariaLabel,target:b.dataset.navigationTarget,disabled:b.disabled}))}))));
    await page.screenshot({path:'tmp/interior-arrow-failure.png'});
    throw error;
  } finally {await browser.close();}
}
void main();
