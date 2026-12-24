// Read-only visual review of every generated balcony preview. Never edits media.
import fs from 'node:fs/promises';
import path from 'node:path';
import sharp from 'sharp';
const manifest = JSON.parse(await fs.readFile('data/interior-balcony-units-v1/manifest.json', 'utf8'));
const entries = Object.entries(manifest.units).flatMap(([unit, rooms]) => rooms.map(room => ({unit, ...room})));
const out = 'tmp/balcony-view-review';
await fs.mkdir(out, {recursive:true});
for (let start=0; start<entries.length; start+=24) {
  const layers=[];
  for (let j=0;j<Math.min(24,entries.length-start);j++) {
    const e=entries[start+j], x=(j%4)*640, y=Math.floor(j/4)*350;
    layers.push({input:await sharp(path.join('public',manifest.publicBasePath,e.folder,'preview.jpg')).resize(640,320).jpeg().toBuffer(),left:x,top:y+30});
    const label=`${start+j} ${e.unit} ${e.room.replace('MasterBedroom','Master').replace('_Balcony','')}`;
    layers.push({input:Buffer.from(`<svg width="640" height="350"><text x="8" y="22" fill="white" font-size="20">${label}</text>${[.2,.25,.3,.7,.75,.8].map(p=>`<line x1="${p*640}" x2="${p*640}" y1="30" y2="350" stroke="#ff00ff" stroke-opacity=".5"/><text x="${p*640}" y="345" fill="white" font-size="12">${p}</text>`).join('')}</svg>`),left:x,top:y});
  }
  await sharp({create:{width:2560,height:2100,channels:3,background:'#151515'}}).composite(layers).jpeg({quality:88}).toFile(`${out}/sheet-${String(start/24).padStart(2,'0')}.jpg`);
}
await fs.writeFile(`${out}/index.json`,JSON.stringify(entries,null,2));
console.log(`Review sheets: ${entries.length} previews in ${out}`);
