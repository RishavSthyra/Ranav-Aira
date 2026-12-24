import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import sharp from 'sharp';
import { createHash } from 'node:crypto';

const packageName='interior-bareshell-48-plans-v2';
const root=path.resolve('data',packageName), media=path.resolve('public',packageName);
const read=file=>JSON.parse(fs.readFileSync(file,'utf8').replace(/^\uFEFF/,''));
const manifest=read(path.join(root,'manifest.json'));
const origin=process.argv[2];
assert.equal(manifest.plans.length,48);
let panos=0,tiles=0,bytes=0,httpSamples=0;
for(const record of manifest.plans) {
  const plan=read(path.join(root,record.manifest));
  const originals=fs.readFileSync(path.join(root,record.coordinates));
  assert.equal(createHash('sha256').update(originals).digest('hex'),plan.coordinateSha256);
  const folder=path.dirname(record.manifest);
  for(const pano of plan.panos) {
    const dir=path.join(media,folder,pano.panoFolder),meta=read(path.join(dir,'meta.json'));
    assert.equal(meta.width,8192); assert.equal(meta.height,4096);
    assert.equal(meta.cols,16); assert.equal(meta.rows,8);
    const names=fs.readdirSync(path.join(dir,'tiles'));
    assert.equal(names.length,128);
    for(let row=0;row<8;row++)for(let col=0;col<16;col++) {
      const stat=fs.statSync(path.join(dir,'tiles',`tile_${col}_${row}.jpg`));
      assert(stat.isFile()&&stat.size>0); tiles++;bytes+=stat.size;
    }
    for(const name of ['preview.jpg','meta.json'])bytes+=fs.statSync(path.join(dir,name)).size;
    panos++;
  }
  if(origin)for(const pano of [plan.panos[0],plan.panos.at(-1)]) {
    for(const file of ['meta.json','preview.jpg','tiles/tile_0_0.jpg','tiles/tile_15_7.jpg']) {
      const url=new URL(record.assetKeyPrefix+pano.panoFolder+'/'+file,origin);
      const response=await fetch(url,{signal:AbortSignal.timeout(30000)});
      assert.equal(response.status,200,url.pathname);
      const content=Buffer.from(await response.arrayBuffer());
      assert(content.equals(fs.readFileSync(path.join(media,folder,pano.panoFolder,file))),url.pathname);
      if(file.endsWith('.jpg')) {
        const info=await sharp(content).metadata();
        assert.equal(info.width,file==='preview.jpg'?2000:512);
        assert.equal(info.height,file==='preview.jpg'?1000:512);
      }
      httpSamples++;
    }
  }
  console.log(`VERIFIED ${record.planId}: local tiles${origin?' + actual HTTP delivery':''}`);
}
assert.equal(panos,960);assert.equal(tiles,122880);
console.log(JSON.stringify({panos,tiles,mediaGiB: +(bytes/1024**3).toFixed(3),httpSamples,media},null,2));
