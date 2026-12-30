// Publish the reviewed relocation selection from real, source-indexed map features.
// Photos themselves are prepared by prepare-aira-map/prepare-aira-extra-photos.
import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = async name => JSON.parse(await readFile(path.join(root, 'data', name), 'utf8'));
const spec = await read('aira-map-relocation.json');
const origin = await read('map-location.json');
const raw = await read('aira-osm-source.json');
const retained = await read('aira-map-existing-photo-venues.json');
const additions = await read('aira-map-photo-additions.json');
assert.equal(origin.lat, spec.origin.lat);
assert.equal(origin.lng, spec.origin.lng);
assert.equal(raw.origin.lat, origin.lat);
assert.equal(raw.origin.lng, origin.lng);
const copyright = 'Copyright retained by source; public listing is not a reuse licence. Confirm permission before public launch.';
const sources = spec.existingPhotoVenueIds.map(id => {
  const source = retained.find(item => item.poi.id === id)?.source;
  assert(source, `Missing retained venue source ${id}`);
  return { ...source, ...spec.existingPhotoOverrides?.[id], checkedOn: spec.checkedOn };
});
const resolvePhoto = item => {
  const [type, id] = item.osm.split('/');
  const feature = raw.elements.find(e => e.type === type && e.id === Number(id));
  assert(feature, `Missing mapped venue ${item.osm}`);
  const { osm, ...photo } = item;
  return { ...photo, id: Number(id) * 10 + ({ node: 1, way: 2, relation: 3 })[type],
    lat: feature.lat ?? feature.center.lat, lng: feature.lon ?? feature.center.lon,
    filename: item.filename || `aira-relocated-${Number(id)}.avif`,
    locationSource: `https://www.openstreetmap.org/${osm}`,
    license: item.license || copyright, checkedOn: spec.checkedOn,
  };
};
for (const item of spec.newPhotoVenues) sources.push(resolvePhoto(item));
const photoLibrary = [
  ...retained.filter(item => !item.curated).map(item => ({ ...item.source, name: item.poi.name, category: item.poi.category, reviewed: true })),
  ...additions.map(item => ({ ...resolvePhoto(item), reviewed: Boolean(spec.photosReviewed) })),
];
// The explicit geographic selection controls the inventory. Having a photograph
// must never automatically retain a distant venue from the old Whitefield map.
const additionalByCategory = spec.additionalByCategory;
const selectedMappedIds = new Set(Object.values(additionalByCategory).flat());
const additionalPhotos = photoLibrary.filter(photo => selectedMappedIds.has(photo.id));
const ids = [...sources.map(p => p.id), ...Object.values(additionalByCategory).flat()];
assert.equal(ids.length, spec.limit);
assert.equal(new Set(ids).size, spec.limit, 'No duplicate venues between photo and mapped selections');
const counts = {};
for (const source of sources) counts[source.category] = (counts[source.category] || 0) + 1;
for (const [category, list] of Object.entries(additionalByCategory)) counts[category] = (counts[category] || 0) + list.length;
assert.deepEqual(counts, spec.categoryCounts, 'Preserve category totals as well as the 99-place total');
await writeFile(path.join(root, 'data/aira-nearby-sources.json'), JSON.stringify(sources, null, 2) + '\n');
await writeFile(path.join(root, 'data/aira-poi-selection.json'), JSON.stringify({
  limit: spec.limit, origin: spec.origin, checkedOn: spec.checkedOn,
  selectionMode: spec.selectionMode,
  note: '99 nearby-first destinations around the corrected Koraluru/Soukya Road pin, including local bus stops, services and lakes. Proximity and useful category coverage take precedence over photos. Never translate a venue or substitute another branch photograph.',
  maxDistanceMeters: spec.maxDistanceMeters,
  minimumWithinMeters: spec.minimumWithinMeters,
  excludedWebsiteIds: [44469381971],
  categoryCounts: spec.categoryCounts,
  nameOverrides: { ...Object.fromEntries(additionalPhotos.map(p => [p.id, p.name])), ...spec.nameOverrides }, additionalByCategory,
}, null, 2) + '\n');
await writeFile(path.join(root, 'data/aira-extra-photo-sources.json'), JSON.stringify(additionalPhotos, null, 2) + '\n');
const reviews = await read('aira-poi-reviews.json');
reviews.places = reviews.places.filter(place => ids.includes(place.poiId));
await writeFile(path.join(root, 'data/aira-poi-reviews.json'), JSON.stringify(reviews, null, 2) + '\n');
console.log(`Prepared ${sources.length} photo venues + ${spec.limit - sources.length} mapped places around the corrected pin.`);
