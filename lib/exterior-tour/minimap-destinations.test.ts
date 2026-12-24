import test from 'node:test';
import assert from 'node:assert/strict';
import { EXTERIOR_MINIMAP_LOCATIONS as locations, EXTERIOR_MINIMAP_IMAGE_LAYOUT as image } from '../../data/exteriorMinimap';
import { getExteriorTrailStop } from '../../data/exteriorTrail';
import { projectExteriorMinimap, exteriorMinimapHeading, exteriorMinimapLocationPoint } from './minimap-projection';

const requested: [string,number,number,number][] = [
  ['arrival-plaza',239,-173.1017,-13.0781], ['driveway',126,-9.6637,-6.4642],
  ['outdoor-gym',180,27.1544,-10.4607], ['box-cricket',25,149.3427,-11.1774],
  ['paddle-tennis-court',23,-121.7644,-10.3237], ['tennis-court',21,30.9036,-7.7369],
  ['multipurpose-court',27,9.8886,-5.6686], ['sitting-area',16,101.8025,-8.095],
  ['kids-pool',68,144.2032,-7.6264], ['toilet-changing-room',68,-92.2917,-7.1642],
  ['elevated-walkway',201,-165.8605,-14.1033],
];
test('all eleven destinations use exact 1-based pano numbers and absolute facing values',()=>{
  assert.equal(locations.length,31);
  assert.equal(new Set(locations.map(p=>p.id)).size,31);
  for(const [id,number,yaw,pitch] of requested){
    const location=locations.find(p=>p.id===id)!;
    assert(location,id);
    assert.equal(location.trailNumber,number);
    assert.equal(location.startingPanoFrame,number-1);
    assert.equal(location.viewYawDegrees,yaw);
    assert.equal(location.viewPitchDegrees,pitch);
    assert.deepEqual(location.coordinate,getExteriorTrailStop(number).coordinate);
  }
  assert.equal(locations.find(p=>p.id==='pavilion')?.name,'Pergola with Seating');
  assert.equal(locations.find(p=>p.id==='gazebo')?.name,'Cafeteria Zone');
});
test('co-located destinations retain their coordinates and distinct facings',()=>{
  const pool=locations.find(p=>p.id==='kids-pool')!;
  const toilet=locations.find(p=>p.id==='toilet-changing-room')!;
  assert.deepEqual(pool.coordinate,toilet.coordinate);
  assert.notEqual(pool.viewYawDegrees,toilet.viewYawDegrees);
  assert.notDeepEqual(exteriorMinimapLocationPoint(pool),exteriorMinimapLocationPoint(toilet));
});
test('every artwork anchor lies inside the triangular site, not the background',()=>{
  for(const location of locations){
    const point=exteriorMinimapLocationPoint(location);
    assert(point.x>0 && point.x<1 && point.y>0 && point.y<1,location.name);
    const x=point.x*1600,y=point.y*900;
    // Inset native site triangle in the 1600 x 900 reference artwork.
    assert(y>=50 && y<=50+(x-25)*830/1275,location.name+' crosses diagonal boundary');
    assert(x<=1520-(y-50)*220/830,location.name+' crosses right boundary');
  }
});
test('court anchors remain on their separate drawn courts',()=>{
  const expected: Record<string,[number,number]> = {
    'tennis-court':[1179,701], 'paddle-tennis-court':[1233,701],
    'box-cricket':[1283,700], 'multipurpose-court':[1264,788],
  };
  for(const [id,[x,y]] of Object.entries(expected)){
    assert.deepEqual(exteriorMinimapLocationPoint(locations.find(p=>p.id===id)!),{x:x/1600,y:y/900});
  }
});
test('Sitting Area retains its artwork position when the destination changes',()=>{
  assert.deepEqual(exteriorMinimapLocationPoint(locations.find(p=>p.id==='sitting-area')!),{x:1197/1600,y:631/900});
});
test('arrow follows projected world direction, not inverse background rotation',()=>{
  const origin=projectExteriorMinimap({x:0,y:0});
  for(let degrees=0;degrees<360;degrees+=15){
    const forward={x:Math.cos(degrees*Math.PI/180),y:Math.sin(degrees*Math.PI/180)};
    const target=projectExteriorMinimap({x:forward.x,y:-forward.y});
    const dx=(target.x-origin.x)*image.width,dy=(target.y-origin.y)*image.height;
    const heading=exteriorMinimapHeading(forward);
    const dot=(Math.sin(heading)*dx-Math.cos(heading)*dy)/Math.hypot(dx,dy);
    assert(dot>0.999999,`heading ${degrees} must point towards projected target`);
  }
});
