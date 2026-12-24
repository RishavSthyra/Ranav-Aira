import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { getInteriorNavigationYawOverrides } from '../lib/legacy-interior-navigation';
import { imageFilenameToPanoId } from '../lib/exterior-tour/nodes';
import manifest from '../data/interior-bareshell-48-plans-v2/manifest.json';
import { buildUnitInteriorPanoData } from '../lib/unit-interior-pano-data';
import { FURNISHED_INTERIOR_TOURS, getFurnishedNodes, getFurnishedNavigation } from '../lib/furnished-interior-panos';
import { buildExteriorTourGraph, getNodeHeading } from '../lib/exterior-tour/nodes';
import { getConnectedNavigationCandidates, getViewRelativeNavigationTargets, getNavigationPairKey, getNavigationYawOverride } from '../lib/interior-navigation';
import type { ExteriorPanoNodeSource } from '../lib/exterior-tour/types';

type Tour = { id: string; basePath: string; nodes: ExteriorPanoNodeSource[]; initial: string; pairs: ReadonlyArray<readonly [string,string]>;
  blocked: ReadonlyArray<readonly [string,string]>; overrides: ReadonlyArray<readonly [string,string,number]>; cone: number; intentionallyExcluded?: string[] };

async function main() {
  // The config's image import is irrelevant to this Node-only navigation audit.
  const require = createRequire(import.meta.url);
  require.extensions['.png'] = (module) => { module.exports = {}; };
  const legacy = await import('../components/tour/interior-pano-config');
  const tours: Tour[] = manifest.plans.map(record => {
    const data = JSON.parse(fs.readFileSync(path.join('data/interior-bareshell-48-plans-v2',record.manifest),'utf8'));
    const built = buildUnitInteriorPanoData(record,data);
    return {id:record.planId,basePath:record.assetKeyPrefix,nodes:built.config.bareShellNodes,initial:built.config.bareShellInitialNodeId!,
      pairs:built.additionalNavigationPairs,blocked:built.blockedNavigationPairs,overrides:[],cone:180};
  });
  for (const id of ['3-5bhk','4bhk'] as const) {
    const navigation = getFurnishedNavigation(id);
    tours.push({id,basePath:FURNISHED_INTERIOR_TOURS[id].assetBasePath,nodes:getFurnishedNodes(id),initial:FURNISHED_INTERIOR_TOURS[id].panos[0].id,
      pairs:navigation.pairs,blocked:navigation.blocked,overrides:navigation.yawOverrides,cone:45});
  }
  const response = await fetch(`${process.env.TEST_ORIGIN || 'http://localhost:3000'}/api/developer/runtime`);
  if (!response.ok) throw new Error('Cannot inspect published legacy interior config');
  const {config} = await response.json();
  tours.push({id:'legacy-published-bare',basePath:config.interior.bareShellPanoBasePath,
    // F0012 was explicitly excluded from the usable tour/minimap; do not
    // re-enable this intentionally blocked destination as a navigation fix.
    nodes:config.interior.bareShellNodes,intentionallyExcluded:['spline_pano_01_F0012'],initial:config.interior.bareShellInitialNodeId,
    pairs:legacy.KITCHEN_FOYER_ADDITIONAL_NAVIGATION_PAIRS,blocked:legacy.KITCHEN_FOYER_BLOCKED_NAVIGATION_PAIRS,
    overrides:getInteriorNavigationYawOverrides(true,legacy.KITCHEN_FOYER_NAVIGATION_YAW_OVERRIDES),cone:180});
  if (process.argv.includes('--verify-media')) {
    const origin = process.env.TEST_ORIGIN || 'http://localhost:3000';
    const keys = tours.flatMap(t=>t.nodes.map(n=>`${t.basePath.replace(/\/$/,'')}/${imageFilenameToPanoId(n.image_filename)}/meta.json`));
    const signing = await fetch(`${origin}/api/sign-asset`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({keys:keys.filter(key=>!key.startsWith('/'))})});
    if(!signing.ok)throw new Error('Metadata authorization failed');
    const {urls} = await signing.json();
    for(const key of keys)if(key.startsWith('/'))urls[key]=new URL(key,origin).href;
    let next=0, completed=0;
    const failures: string[]=[];
    await Promise.all(Array.from({length:12},async()=>{
      while(next<keys.length){const key=keys[next++];try{
        const response=await fetch(urls[key],{headers:{Referer:origin+'/',Origin:origin},signal:AbortSignal.timeout(20000)});
        if(!response.ok)throw new Error(`HTTP ${response.status}`);
        const meta=await response.json();
        const pow2=(n:number)=>n>0&&(n&(n-1))===0;
        if(!pow2(meta.actualCols??meta.cols)||!pow2(meta.actualRows??meta.rows))throw new Error('Invalid tile grid');
      }catch(error){failures.push(`${key}: ${error}`);}finally{completed++;if(completed%100===0)console.log(`Metadata checked ${completed}/${keys.length}`);}}
    }));
    console.log('MEDIA',JSON.stringify({checked:completed,failures}));
    if(failures.length)process.exitCode=1;
  }
  const results = [];
  for (const tour of tours) {
    const graph = buildExteriorTourGraph(tour.nodes);
    const blocked = new Set(tour.blocked.map(([a,b])=>getNavigationPairKey(a,b)));
    const arrows = new Map<string,Set<string>>();
    const deadAngles: string[] = [], neverSelectable: string[] = [], coincident: string[] = [];
    let directionsChecked = 0;
    for (const node of graph.nodes) {
      const destinations = new Set<string>();
      const connected = getConnectedNavigationCandidates(graph,node,blocked,tour.pairs);
      const yaws = Array.from({length:360},(_,deg)=>deg*Math.PI/180);
      // Also test precisely toward each connected camera, including very narrow cones.
      for (const next of connected) {
        const override = getNavigationYawOverride(tour.overrides,node.id,next.id);
        const distance = Math.hypot(next.rawPosition.x-node.rawPosition.x,next.rawPosition.y-node.rawPosition.y);
        if (distance < .01 && override === undefined) coincident.push(`${node.id} -> ${next.id}`);
        yaws.push(override ?? Math.atan2(next.rawPosition.y-node.rawPosition.y,next.rawPosition.x-node.rawPosition.x)-getNodeHeading(node));
      }
      for (const yaw of yaws) {
        const choices = getViewRelativeNavigationTargets(graph,node,yaw,true,blocked,tour.pairs,tour.overrides,tour.cone);
        directionsChecked += 4;
        if (!Object.values(choices).some(c=>c.node) && !tour.intentionallyExcluded?.includes(node.id)) deadAngles.push(`${node.id} @ ${yaw}`);
        for (const choice of Object.values(choices)) if (choice.node) destinations.add(choice.node.id);
      }
      for (const next of connected) if (!destinations.has(next.id)) neverSelectable.push(`${node.id} -> ${next.id}`);
      arrows.set(node.id,destinations);
    }
    function reachable(start: string) {
      const seen = new Set<string>(), pending = [start];
      while(pending.length) {const id=pending.pop()!;if(seen.has(id))continue;seen.add(id);pending.push(...(arrows.get(id)??[]));}
      return seen;
    }
    const fromEntry = reachable(tour.initial || graph.nodes[0].id);
    const usableNodes = graph.nodes.filter(n=>!tour.intentionallyExcluded?.includes(n.id));
    const cannotReturn = usableNodes.filter(n=>!reachable(n.id).has(tour.initial || graph.nodes[0].id)).map(n=>n.id);
    const result = {id:tour.id,nodes:graph.nodes.length,intentionallyExcluded:tour.intentionallyExcluded,directionsChecked,unreachable:usableNodes.filter(n=>!fromEntry.has(n.id)).map(n=>n.id),
      cannotReturn,deadAngles,neverSelectable,coincident};
    results.push(result);
    console.log(JSON.stringify({...result,deadAngles:result.deadAngles.slice(0,5)}));
  }
  console.log('TOTAL',JSON.stringify({tours:results.length,nodes:results.reduce((sum,r)=>sum+r.nodes,0),
    directionsChecked:results.reduce((sum,r)=>sum+r.directionsChecked,0),
    failures:results.filter(r=>r.unreachable.length||r.cannotReturn.length||r.deadAngles.length).map(r=>r.id)}));
  if(results.some(r=>r.unreachable.length||r.cannotReturn.length||r.deadAngles.length))process.exitCode=1;
}
void main();
