import assert from 'node:assert/strict';
import manifest from '../data/interior-balcony-units-v1/manifest.json';
import calibration from '../data/interior-balcony-units-v1/view-limits.json';
import {getBalconyViewLimits, clampBalconyView, balconyHalfFootprint, balconyMaxHorizontalFov} from '../lib/balcony-view-limits';
const folders=Object.values(manifest.units).flat().map(p=>p.folder);
assert.equal(folders.length,630);
assert.deepEqual(Object.keys(calibration.panoramas).sort(),folders.sort());
assert.equal(getBalconyViewLimits('/interior-furnished-v1/sample'),null);
let checks=0;
for(const folder of folders){
 const limits=getBalconyViewLimits({baseUrl:'/interior-balcony-units-v1/'+folder})!;
 assert(limits&&limits.maxYaw>limits.minYaw);
 assert.deepEqual(getBalconyViewLimits('https://cdn.example.com/interior-balcony-units-v1/'+encodeURI(folder)+'/preview.jpg'),limits);
 assert.deepEqual(getBalconyViewLimits('https://curly-leaf-d240.aasish.workers.dev/TULA/Panos/interior-balcony-units-v1/'+encodeURI(folder)+'/preview.jpg?sig=test'),limits);
 for(const aspect of [.43,1,1.6,3.8]) for(const requestedHFov of [30,70,110,150]){
  const hFov=Math.min(requestedHFov,balconyMaxHorizontalFov(limits));
  const vFov=2*Math.atan(Math.tan(hFov*Math.PI/360)/aspect)*180/Math.PI;
  for(const pitch of [-1.5,-.5,0,.5,1.5])for(const yaw of [-6,-3,-1,0,1,3,6]){
   const safe=clampBalconyView({yaw,pitch},limits,hFov,vFov);
   const footprint=balconyHalfFootprint(safe.pitch,hFov,vFov);
   const unwrapped=safe.yaw>Math.PI?safe.yaw-2*Math.PI:safe.yaw;
   assert(unwrapped-footprint>=limits.minYaw-1e-7);
   assert(unwrapped+footprint<=limits.maxYaw+1e-7);
   checks++;
  }
 }
}
console.log(`PASS: all 630 calibrations, URL matching and ${checks} viewport boundary checks`);
