// Offline placement sheets from the existing public CDN previews; no generated art.
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import sharp from 'sharp';

const out = 'output/clubhouse-room-rings';
await mkdir(out, { recursive: true });
for (let frame = 1; frame <= 14; frame++) {
  const name = `CLUBHOUSE 01.${String(frame).padStart(5, '0')}`;
  let bytes;
  try { bytes = await readFile(`${out}/${frame}.jpg`); }
  catch {
    const response = await fetch(`https://cdn.sthyra.com/RANAV/AIRA/Panos/clubhouse-panos-v2/${encodeURIComponent(name)}/preview.jpg`);
    if (!response.ok) throw new Error(`${frame}: ${response.status}`);
    bytes = Buffer.from(await response.arrayBuffer());
    await writeFile(`${out}/${frame}.jpg`, bytes);
  }
  const labels = `<svg width="1200" height="640"><rect width="1200" height="40" fill="#151515"/><text x="10" y="28" fill="white" font-size="22">Frame ${frame} — panorama bearings (degrees)</text>${[-180,-135,-90,-45,0,45,90,135].map((yaw,i)=>`<line x1="${i*150}" x2="${i*150}" y1="40" y2="640" stroke="yellow" stroke-opacity=".4"/><text x="${i*150+5}" y="65" fill="yellow" font-size="20">${yaw}</text>`).join('')}</svg>`;
  await sharp({create:{width:1200,height:640,channels:3,background:'#151515'}})
    .composite([{input:await sharp(bytes).resize(1200,600).toBuffer(),left:0,top:40},{input:Buffer.from(labels),left:0,top:0}])
    .jpeg({quality:90}).toFile(`${out}/sheet-${frame}.jpg`);
}
console.log(out);
