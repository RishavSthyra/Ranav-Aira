import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import sharp from "sharp";
// Read-only image analysis: candidates are NOT applied to application data.
// Review the red floor/wall junction on every strip before accepting depth.
const cache = process.argv[2];
if (!cache) throw new Error("Supply the cached panorama inspection folder");
const placements = JSON.parse(await fs.readFile("data/interior-dimensions/placements.json", "utf8"));
const out = await fs.mkdtemp(path.join(os.tmpdir(), "tula-wall-depth-"));
const plans = placements.layouts.flatMap(l=>l.plans.map(id=>({id,layout:l}))).sort((a,b)=>a.id.localeCompare(b.id));
const values = {}, sheets=[];
for(const {id,layout} of plans){
  values[id]={};const strips=[];
  for(const [point,p] of Object.entries(layout.nodes)){
    const file=path.join(cache,`${id}-${String(Number(point)-1).padStart(2,"0")}.jpg`);
    const {data,info}=await sharp(file).removeAlpha().raw().toBuffer({resolveWithObject:true});
    const x=Math.round(p.u*info.width),avg=[];
    for(let y=0;y<info.height;y++){
      const a=[0,0,0];let count=0;
      for(let dx=-12;dx<=12;dx++){const xx=Math.max(0,Math.min(info.width-1,x+dx));for(let c=0;c<3;c++)a[c]+=data[(y*info.width+xx)*3+c];count++;}
      avg.push(a.map(v=>v/count));
    }
    let best=0,score=0;
    for(let y=550;y<900;y++){
      const before=[0,0,0],after=[0,0,0];
      for(let dy=2;dy<=8;dy++)for(let c=0;c<3;c++){before[c]+=avg[y-dy][c]/7;after[c]+=avg[y+dy][c]/7;}
      const s=Math.hypot(...before.map((v,c)=>after[c]-v));
      if(s>score){score=s;best=y;}
    }
    const floorV=Math.round(best/info.height*1000)/1000;
    values[id][point]={floorV,contrast:Math.round(score)};
    const width=90,height=330;
    const crop=await sharp(file).extract({left:Math.max(0,Math.min(info.width-90,x-45)),top:500,width:90,height:450}).resize(width,height).png().toBuffer();
    const redY=(best-500)/450*height+30;
    const ticks=[.6,.7,.8,.9].map(v=>`<path d="M0 ${(v*1000-500)/450*height+30}h90" stroke="#55bbff" stroke-width="1"/><text x="1" y="${(v*1000-500)/450*height+28}" font-size="10" fill="#004499">${v}</text>`).join("");
    const overlay=Buffer.from(`<svg width="90" height="360"><rect width="90" height="30" fill="white"/><text x="2" y="12" font-size="11">${id}/${point}</text><text x="2" y="25" font-size="10">${p.room} ${floorV}</text>${ticks}<path d="M0 ${redY}h90" stroke="red" stroke-width="2"/></svg>`);
    strips.push(await sharp({create:{width:90,height:360,channels:3,background:"white"}}).composite([{input:crop,left:0,top:30},{input:overlay,left:0,top:0}]).png().toBuffer());
  }
  sheets.push(await sharp({create:{width:1440,height:360,channels:3,background:"#dddddd"}}).composite(strips.map((input,i)=>({input,left:i*90,top:0}))).png().toBuffer());
}
for(let i=0;i<sheets.length;i+=6)await sharp({create:{width:1440,height:2160,channels:3,background:"white"}}).composite(sheets.slice(i,i+6).map((input,j)=>({input,left:0,top:j*360}))).png().toFile(path.join(out,`depth-${i/6+1}.png`));
await fs.writeFile(path.join(out,"candidates.json"),JSON.stringify(values,null,2));
console.log(out);
