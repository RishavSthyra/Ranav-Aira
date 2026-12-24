// Local diagnostic contact sheets; never modifies the source media.
const fs = require('node:fs');
const path = require('node:path');
const sharp = require('sharp');
const root = process.env.PLAN_TEST_ASSET_ROOT;
if (!root) throw new Error('Set PLAN_TEST_ASSET_ROOT to the local R2 media mirror');
const out = 'tmp/furnished-minimap';
fs.mkdirSync(out, { recursive: true });
(async () => {
  const assets = JSON.parse(fs.readFileSync('data/unit-plan-assets.json')).assets;
  for (const id of ['3-5bhk', '4bhk']) {
    const tour = JSON.parse(fs.readFileSync(`data/interior-furnished-v1/${id}/tour.json`));
    for (let start = 0; start < tour.panos.length; start += 6) {
      const composite = [];
      for (const [j, pano] of tour.panos.slice(start, start + 6).entries()) {
        const file = path.join(root, tour.assetBasePath, pano.panoFolder, 'preview.jpg');
        const input = await sharp(file).resize(800,400).extend({top:28,bottom:0,left:0,right:0,background:'white'}).composite([{input:Buffer.from(`<svg width="800" height="28"><text x="10" y="20" font-size="17">${start+j+1}: ${pano.image_filename} (${pano.x}, ${pano.y})</text></svg>`),top:0,left:0}]).png().toBuffer();
        composite.push({input,left:(j%2)*800,top:Math.floor(j/2)*428});
      }
      await sharp({create:{width:1600,height:1284,channels:3,background:'white'}}).composite(composite).png().toFile(`${out}/${id}-${start}.png`);
    }
    const asset=assets.find(a=>a.tower==='A'&&a.flats.includes(id==='4bhk'?'01':'04')&&a.floorRange==='First+Odd');
    await sharp(path.join(root,asset.r2Key)).resize({width:1400,height:1600,fit:'inside'}).png().toFile(`${out}/${id}-plan.png`);
    const calibration = JSON.parse(fs.readFileSync('data/interior-furnished-v1/minimap-points.json'))[id];
    const plan = sharp(path.join(root, asset.r2Key));
    const {width, height} = await plan.metadata();
    const circles = tour.panos.map((p, index) => {
      const point = calibration.points[p.id];
      return `<g transform="translate(${point.left * width / 100},${point.top * height / 100})"><circle r="13" fill="#164b32" stroke="white" stroke-width="2"/><text text-anchor="middle" dominant-baseline="central" fill="white" font-family="Arial" font-size="16">${index+1}</text></g>`;
    }).join('');
    await plan.composite([{input:Buffer.from(`<svg width="${width}" height="${height}">${circles}</svg>`)}]).png().toFile(`${out}/${id}-calibrated.png`);
  }
})();
