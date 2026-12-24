import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';
const source = process.env.PANO_INPUT || 'Y:/Rishav/Balcony_renders_Upscale';
const read = file => JSON.parse(fs.readFileSync(file, 'utf8'));
const plans = read('data/interior-bareshell-48-plans-v2/manifest.json').plans;
const assets = read('data/unit-plan-assets.json').assets;
const units = {};
function walk(dir, parent = '') {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap(entry => {
    const rel = path.posix.join(parent, entry.name);
    return entry.isDirectory() ? walk(path.join(dir, entry.name), rel) : /\.png$/i.test(entry.name) ? [rel] : [];
  });
}
const cachedManifest = 'data/interior-balcony-units-v1/manifest.json';
const sourceFiles = process.argv.includes('--calibration-only')
  ? Object.values(read(cachedManifest).units).flat().map(p => p.source)
  : walk(source).sort();
for (const file of sourceFiles) {
  const parts = file.split('/');
  if (parts.length !== 3) throw new Error('Unexpected nesting: ' + file);
  const [unit, room, name] = parts;
  if (!/^[A-D]-(G|\d+)\d{2}$/.test(unit)) throw new Error('Unknown unit: ' + unit);
  const folder = file.replace(/\.png$/i, '');
  (units[unit] ||= []).push({ room, label: room.replace(/MasterBedroom/g, 'Master bedroom').replaceAll('_', ' '),
    folder, source: file });
}
fs.mkdirSync('data/interior-balcony-units-v1', { recursive: true });
fs.writeFileSync('data/interior-balcony-units-v1/manifest.json', JSON.stringify({
  version: 1, publicBasePath: '/interior-balcony-units-v1/', unitCount: Object.keys(units).length,
  panoramaCount: Object.values(units).flat().length, units,
}, null, 2) + '\n');
console.log('Units:', Object.keys(units).length, 'Panoramas:', Object.values(units).flat().length,
  'Rooms:', [...new Set(Object.values(units).flat().map(p => p.room))]);
fs.mkdirSync('tmp/balcony-plans', { recursive: true });
const picks = read('data/interior-balcony-units-v1/artwork-picks.json').plans;
const calibration = {};
for (let offset = 0; offset < plans.length; offset += 6) {
  const overlays = [];
  for (const [i, plan] of plans.slice(offset, offset + 6).entries()) {
    const asset = assets.find(a => a.tower === plan.representativeUnit[0] &&
      a.flats.includes(plan.representativeUnit.slice(-2)) && a.floorRange === plan.floorVariant);
    const local = path.join('offline-assets/r2', asset.r2Key);
    const media = fs.existsSync(local) ? local : Buffer.from(await (await fetch('https://cdn.sthyra.com/' + asset.r2Key.split('/').map(encodeURIComponent).join('/'))).arrayBuffer());
    const width = 600, height = 540;
    const ratio = Math.min(width/asset.width, height/asset.height);
    const iw = Math.round(asset.width*ratio), ih = Math.round(asset.height*ratio);
    const ox = (i%3)*600 + Math.floor((600-iw)/2);
    const oy = Math.floor(i/3)*600+60+Math.floor((540-ih)/2);
    const point = (x,y) => ({ left: +(100*(x-ox)/iw).toFixed(3), top: +(100*(y-oy)/ih).toFixed(3) });
    const rooms = { B: 'Bedroom_Balcony', L: 'Living_Balcony', M: 'MasterBedroom_Balcony' };
    calibration[plan.planId] = {
      imageR2Key: asset.r2Key,
      points: Object.fromEntries(Object.entries(picks[plan.planId]).map(([key, p]) =>
        [rooms[key], { ...point(p[0],p[1]), entry: point(p[2],p[3]) }])),
    };
    const image = await sharp(media).resize(width, height, { fit: 'contain', background: '#eeeeee' }).png().toBuffer();
    overlays.push({ input: image, left: (i % 3)*600, top: Math.floor(i/3)*600+60 });
    const title = plan.planId + ' / ' + plan.representativeUnit + ' / ' + (units[plan.representativeUnit] || []).map(p => p.room.replace('_Balcony','')).join(', ');
    overlays.push({ input: Buffer.from('<svg width="600" height="60"><rect width="600" height="60" fill="white"/><text x="8" y="32" font-size="16">' + title + '</text></svg>'),
      left: (i%3)*600, top: Math.floor(i/3)*600 });
  }
  await sharp({ create: { width: 1800, height: 1200, channels: 3, background: 'white' } }).composite(overlays).png().toFile('tmp/balcony-plans/sheet-' + (offset/6+1) + '.png');
}
fs.writeFileSync('data/interior-balcony-units-v1/minimap-points.json', JSON.stringify({
  version: 1, note: 'Fixed visual anchors on original artwork. Never index-based; layout and floor variant checked by asset key.', plans: calibration,
}, null, 2)+'\n');
