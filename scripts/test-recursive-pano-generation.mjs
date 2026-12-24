import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {spawnSync} from 'node:child_process';
import sharp from 'sharp';
// Synthetic fixtures stay in an isolated temporary directory, never real media.
const root=fs.mkdtempSync(path.join(os.tmpdir(),'tula-nested-panos-'));
const input=path.join(root,'input'), output=path.join(root,'output');
for(const [unit,color] of [['A-101','#ff0000'],['B-101','#0000ff']]) {
  const dir=path.join(input,unit,'Living_Balcony');
  fs.mkdirSync(dir,{recursive:true});
  await sharp({create:{width:512,height:256,channels:3,background:color}}).png().toFile(path.join(dir,'same-name.png'));
}
const run=()=>spawnSync(process.execPath,['--import','tsx','scripts/generate-panos.ts'],{
  env:{...process.env,PANO_INPUT:input,PANO_OUTPUT:output},encoding:'utf8'
});
let result=run();
assert.equal(result.status,0,result.stderr);
const paths=['A-101','B-101'].map(unit=>path.join(output,unit,'Living_Balcony','same-name'));
for(const dir of paths) {
  assert.equal(fs.readdirSync(path.join(dir,'tiles')).length,128);
  const meta=JSON.parse(fs.readFileSync(path.join(dir,'meta.json'),'utf8'));
  assert.equal(meta.width,512);
}
assert.notEqual(fs.readFileSync(path.join(paths[0],'tiles/tile_0_0.jpg')).toString('base64'),
  fs.readFileSync(path.join(paths[1],'tiles/tile_0_0.jpg')).toString('base64'));
const before=paths.map(p=>fs.statSync(path.join(p,'meta.json')).mtimeMs);
result=run();
assert.equal(result.status,0,result.stderr);
assert.deepEqual(paths.map(p=>fs.statSync(path.join(p,'meta.json')).mtimeMs),before);
assert.equal((result.stdout.match(/already processed/g)||[]).length,2);
console.log('PASS recursive unit/balcony/pano paths; duplicate filenames isolated; complete folders resume unchanged. Fixtures: '+root);
