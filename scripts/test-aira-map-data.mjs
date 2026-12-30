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
const selection = await json('aira-poi-selection.json');
const relocation = await json('aira-map-relocation.json');
const all = [...pois, ...mapped];
assert.equal(all.length, 99, 'Keep the requested POI total after relocating');
assert.equal(new Set(all.map(poi => poi.id)).size, 99);
assert(!all.some(poi => poi.id === 458607082), 'Duplicate Sheelavathana Kere landmark stays removed');
assert.equal(new Set(all.map(poi => poi.category)).size, 12);
for (const item of relocation.newPhotoVenues) {
  const [type, id] = item.osm.split('/');
  assert(all.some(poi => poi.id === Number(id) * 10 + ({ node: 1, way: 2, relation: 3 })[type]), `Missing new venue: ${item.name}`);
}
assert.equal(selection.selectionMode, 'nearby-first');
assert.equal(relocation.photosReviewed, true);
const counts = all.reduce((result, poi) => { result[poi.category] = (result[poi.category] || 0) + 1; return result; }, {});
assert.deepEqual(counts, relocation.categoryCounts);
for (const id of [3084686691, 1447683202, 24735147681, 15827408231, 18725842541, 1243861542, 3084658571, 3084688621, 10929418952]) {
  assert(all.some(p => p.id === id), `Essential local stop, service or lake missing: ${id}`);
}
for (const [radius, minimum] of Object.entries(relocation.minimumWithinMeters)) {
  const count = all.filter(p => p.distanceMeters <= Number(radius)).length;
  assert(count >= minimum, `Photo preference must not displace genuinely nearby POIs within ${radius} m`);
  assert.equal(coverage.proximity.withinMeters[radius], count);
}
assert(!all.some(p => p.id >= 301 && p.id <= 320 && p.id !== 304), 'Do not silently retain the old distant curated destinations');
assert.equal(all.find(p => p.id === 44469381971)?.website, undefined, 'Do not publish the compromised hospital domain');
const directDistance = (a, b) => {
  const r = Math.PI / 180;
  const h = Math.sin((b.lat - a.lat) * r / 2) ** 2 + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin((b.lng - a.lng) * r / 2) ** 2;
  return Math.round(12742000 * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h)));
};
for (const poi of all) {
  assert.equal(poi.distanceMeters, directDistance(location, poi), `${poi.name}: distance must use the corrected origin, not a translated point or old route`);
  assert(poi.distanceMeters > 0 && poi.distanceMeters <= relocation.maxDistanceMeters, poi.name);
  assert.equal(poi.distanceKind, 'straight-line');
  assert.equal(poi.timeLabel, 'Route on selection');
}
const raw = await json('aira-osm-source.json');
for (const poi of mapped) {
  assert(poi.source.startsWith('https://www.openstreetmap.org/'));
  const [type, id] = poi.source.split('/').slice(-2);
  const feature = raw.elements.find(e => e.type === type && e.id === Number(id));
  assert(feature, `Missing location evidence for ${poi.name}`);
  assert.equal(poi.lat, feature.lat ?? feature.center.lat, 'Never translate a venue toward the new origin');
  assert.equal(poi.lng, feature.lon ?? feature.center.lon, 'Never translate a venue toward the new origin');
  assert(relocation.additionalByCategory[poi.category].includes(poi.id), 'Selection category agrees with source classification');
  assert.equal(poi.distanceKind, 'straight-line');
}
assert.equal(location.lat, 12.9893224);
assert.equal(location.lng, 77.7875641);
assert.equal(location.source, 'https://maps.app.goo.gl/wrFVGSBmcFvJe4t67');
assert.equal(coverage.origin.lat, location.lat);
assert.equal(coverage.origin.lng, location.lng);
assert.equal(coverage.total, 99);
assert.equal(pois.length, relocation.existingPhotoVenueIds.length + relocation.newPhotoVenues.length);
assert.equal(new Set(pois.map(poi => poi.id)).size, pois.length);
let totalBytes = 0;
for (const poi of pois) {
  assert(poi.image.startsWith('/images/poi/aira-') && poi.image.endsWith('.avif'));
  const file = path.join(root, 'public', poi.image);
  const metadata = await sharp(file).metadata();
  assert.equal(metadata.compression, 'av1');
  assert(metadata.width <= 960 && metadata.height <= 640);
  await sharp(file).raw().toBuffer();
  totalBytes += (await stat(file)).size;
  const source = sources.find(item => item.id === poi.id);
  assert(source?.sourcePage && source?.locationSource && source?.license);
  assert(source.distanceSource.includes(`${location.lng},${location.lat};${poi.lng},${poi.lat}`));
  assert(source.distanceMeters > 0 && source.durationSeconds > 0);
  assert.equal(source.directDistanceMeters, poi.distanceMeters);
  assert.equal(poi.imageSource, source.sourcePage);
  if (source.license.startsWith('CC ')) assert.equal(poi.imageLicenseUrl, source.licenseUrl);
}
for (const poi of mapped) {
  const source = additionalPhotos.find(item => item.id === poi.id && item.reviewed);
  if (!poi.image) {
    assert(!source, `A reviewed photograph should be used when available: ${poi.name}`);
    assert(coverage.missingPhotos.some(p => p.id === poi.id), 'Missing photos are explicitly recorded');
    continue;
  }
  assert(source, `Missing reviewed photo source: ${poi.name}`);
  assert.equal(poi.image, `/images/poi/${source.filename}`);
  assert.equal(poi.imageSource, source.sourcePage);
  assert.equal(poi.imageCredit, source.credit);
  const file = path.join(root, 'public', poi.image);
  const metadata = await sharp(file).metadata();
  assert.equal(metadata.compression, 'av1');
  assert(metadata.width <= 960 && metadata.height <= 640);
  await sharp(file).raw().toBuffer();
  totalBytes += (await stat(file)).size;
  if (source.license.startsWith('CC ')) assert.equal(poi.imageLicenseUrl, source.licenseUrl);
}
const photoCount = all.filter(poi => poi.image).length;
assert.equal(coverage.photographedPlaces, photoCount);
assert(photoCount >= 20 && photoCount < 99, 'Real nearby venues take priority over unrelated or fabricated photographs');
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
assert(component.includes('aira-poi-routes-v2:${centerPlace.lat},${centerPlace.lng}'), 'Previously cached routes must not survive the origin change');
assert(component.includes('/images/poi/credits.html'), 'Public photo attribution remains accessible without card captions');
const credits = await readFile(path.join(root, 'public/images/poi/credits.html'), 'utf8');
for (const poi of all) {
  if (!poi.image) continue;
  assert(credits.includes(`id="poi-${poi.id}"`), `Missing public credit: ${poi.name}`);
  if (poi.imageLicenseUrl) assert(credits.includes(poi.imageLicenseUrl), `Missing public licence: ${poi.name}`);
}
console.log(`PASS: ${pois.length} photo venues + ${mapped.length} mapped places, corrected pin/routes, public credits and decoded AVIFs.`);
console.log(`Photo coverage: ${photoCount}/${all.length}. Payload: ${(totalBytes / 1024).toFixed(0)} KiB total, ${(totalBytes / photoCount / 1024).toFixed(1)} KiB average.`);
console.log('PASS: 99 nearby-first places at their actual source coordinates, all 12 categories retained.', coverage.proximity);
