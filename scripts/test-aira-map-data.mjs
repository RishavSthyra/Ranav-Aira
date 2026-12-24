import assert from 'node:assert/strict';
import { readFile, stat } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const json = async name => JSON.parse(await readFile(path.join(root, 'data', name), 'utf8'));
const location = await json('map-location.json');
const pois = await json('poi.json');
const sources = await json('poi-image-sources.json');
const mapped = await json('aira-osm-pois.json');
const additionalPhotos = await json('aira-extra-photo-sources.json');
const coverage = await json('aira-poi-coverage.json');
const all = [...pois, ...mapped];
assert.equal(all.length, 99, '100 selected POIs minus the duplicate lake landmark');
assert.equal(new Set(all.map(poi => poi.id)).size, 99);
assert(!all.some(poi => poi.id === 458607082), 'Duplicate Sheelavathana Kere landmark stays removed');
assert.equal(all.find(poi => poi.id === 6417619362)?.category, 'park', 'Sheelavanthana Kere Park is retained');
assert.equal(new Set(all.map(poi => poi.category)).size, 12);
for (const name of ['Pushpa Nursing Home', 'Carmel Teresa School', 'Greenwood High Pre-school', 'Chin Chin', 'The Biere Street', 'Whitefield Post Office', 'Royal Orchid Suites', 'Krishna Raja Wodeyar Playground', 'New Priyanka Stationery', 'Franke Faber', 'Tata MD']) {
  assert(all.some(poi => poi.name === name), `Missing screenshot place: ${name}`);
}
for (const poi of mapped) {
  assert(poi.source.startsWith('https://www.openstreetmap.org/'));
  assert(poi.distanceMeters >= 0 && poi.distanceMeters <= 10000);
  assert.equal(poi.distanceKind, 'straight-line');
}
assert.equal(location.lat, 12.9676728);
assert.equal(location.lng, 77.7424932);
assert.equal(pois.length, 20);
assert.equal(new Set(pois.map(poi => poi.id)).size, pois.length);
assert.equal(new Set(pois.map(poi => poi.category)).size, 8);
let totalBytes = 0;
for (const poi of pois) {
  assert(poi.lat > 12.94 && poi.lat < 13.02 && poi.lng > 77.68 && poi.lng < 77.78, poi.name);
  assert(poi.image.startsWith('/images/poi/aira-') && poi.image.endsWith('.avif'));
  const file = path.join(root, 'public', poi.image);
  const metadata = await sharp(file).metadata();
  assert.equal(metadata.compression, 'av1');
  assert(metadata.width <= 960 && metadata.height <= 640);
  totalBytes += (await stat(file)).size;
  const source = sources.find(item => item.id === poi.id);
  assert(source?.sourcePage && source?.locationSource && source?.license);
  assert(source.distanceSource.includes(`${location.lng},${location.lat};${poi.lng},${poi.lat}`));
  assert(source.distanceMeters > 0 && source.durationSeconds > 0);
  assert.equal(poi.imageSource, source.sourcePage);
  if (source.license.startsWith('CC ')) assert.equal(poi.imageLicenseUrl, source.licenseUrl);
}
for (const poi of mapped) {
  const source = additionalPhotos.find(item => item.id === poi.id && item.reviewed);
  if (!source) { assert(!poi.image, `Unreviewed image published: ${poi.name}`); continue; }
  assert.equal(poi.image, `/images/poi/${source.filename}`);
  assert.equal(poi.imageSource, source.sourcePage);
  assert.equal(poi.imageCredit, source.credit);
  const file = path.join(root, 'public', poi.image);
  const metadata = await sharp(file).metadata();
  assert.equal(metadata.compression, 'av1');
  assert(metadata.width <= 960 && metadata.height <= 640);
  totalBytes += (await stat(file)).size;
  if (source.license.startsWith('CC ')) assert.equal(poi.imageLicenseUrl, source.licenseUrl);
}
const photoCount = all.filter(poi => poi.image).length;
assert.equal(coverage.photographedPlaces, photoCount);
assert.equal(coverage.missingPhotos.length, all.length - photoCount);
const component = await readFile(path.join(root, 'components/MapComponent.tsx'), 'utf8');
assert(component.includes('const centerPlace = mapLocation;'));
assert(component.includes('src="/AIRA-by-Ranav-Bronze-Web.png"'), 'Project marker uses the supplied AIRA bronze logo');
assert((await stat(path.join(root, 'public/AIRA-by-Ranav-Bronze-Web.png'))).size > 0, 'Project logo exists');
assert(!component.includes('/RGA.webp'), 'Do not show an unrelated venue fallback');
assert(component.includes('const DEFAULT_SELECTED_CATEGORIES = CATEGORY_ORDER;'), 'All categories on by default');
assert(component.includes('const POI_CLUSTER_MAX_ZOOM = 15;'), 'Clustering is limited to the area overview');
assert(component.includes('const POI_CLUSTER_SWITCH_ZOOM = 15.5;'), 'Individual pins appear before street-level zoom');
assert(component.includes('const POI_CLUSTER_RADIUS = 60;'), 'Only nearby overview pins are grouped');
console.log(`PASS: ${pois.length} POIs, 8 categories, new pin/routes, credits, AVIF photos, AIRA bronze marker logo.`);
console.log(`Photo coverage: ${photoCount}/${all.length}. Payload: ${(totalBytes / 1024).toFixed(0)} KiB total, ${(totalBytes / photoCount / 1024).toFixed(1)} KiB average.`);
console.log('PASS: 99 places, duplicate lake landmark removed, park retained, 12 categories enabled by default.');
