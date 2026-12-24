import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
const manifest = JSON.parse(fs.readFileSync('data/interior-balcony-units-v1/manifest.json','utf8'));
let count = 0, bytes = 0;
const folders = new Set();
for (const [unit, entries] of Object.entries(manifest.units)) for (const entry of entries) {
  assert.equal(entry.folder, entry.source.replace(/\.png$/i, ''));
  assert.equal(entry.folder.split('/')[0], unit);
  assert.equal(entry.folder.split('/')[1], entry.room);
  assert(!folders.has(entry.folder)); folders.add(entry.folder);
  const dir = path.join('public/interior-balcony-units-v1', entry.folder);
  const meta = JSON.parse(fs.readFileSync(path.join(dir, 'meta.json'), 'utf8'));
  assert.equal(meta.width, 8192); assert.equal(meta.height, 4096);
  assert.equal(meta.cols, 16); assert.equal(meta.rows, 8);
  assert.equal(meta.tileWidth, 512); assert.equal(meta.tileHeight, 512);
  assert.equal(meta.tileFormat, 'jpg');
  assert.equal(meta.preview, 'preview.jpg');
  assert.equal(meta.tileUrl, 'tiles/tile_{col}_{row}.jpg');
  assert(fs.statSync(path.join(dir, 'preview.jpg')).size > 0);
  const names = fs.readdirSync(path.join(dir,'tiles'));
  assert.equal(names.length, 128);
  for (let col=0;col<16;col++) for(let row=0;row<8;row++) {
    const size=fs.statSync(path.join(dir,'tiles', 'tile_'+col+'_'+row+'.jpg')).size;
    assert(size>0); bytes+=size;
  }
  count++;
}
assert.equal(count, manifest.panoramaCount);
assert.equal(Object.keys(manifest.units).length, 294);
console.log('PASS '+count+' balconies / 294 units / '+count*128+' tiles; exact nested paths, 8192x4096; '+(bytes/1024**3).toFixed(2)+' GiB tiles');
