import { readFile, writeFile, stat, mkdir } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = async name => JSON.parse(await readFile(path.join(root, 'data', name), 'utf8'));
const raw = await read('aira-osm-source.json');
const location = await read('map-location.json');
if (raw.origin.lat !== location.lat || raw.origin.lng !== location.lng) throw new Error('OSM snapshot has a different project origin; import it again before rebuilding');
const curated = await read('poi.json');
const photos = await read('aira-nearby-sources.json');
const additionalPhotos = await read('aira-extra-photo-sources.json');
const selection = await read('aira-poi-selection.json');
const distance = (a, b) => {
  const r = Math.PI / 180;
  const h = Math.sin((b.lat - a.lat) * r / 2) ** 2 + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin((b.lng - a.lng) * r / 2) ** 2;
  return 6371000 * 2 * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h));
};
const normalized = name => name.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
function category(t) {
  if ([t.amenity, t.shop, t.office, t.tourism, t.railway].some(v => ['disused', 'abandoned', 'vacant', 'construction', 'proposed', 'no'].includes(v))) return null;
  if (t.healthcare || /^(hospital|clinic|doctors|dentist|pharmacy|blood_bank|veterinary)$/.test(t.amenity) || t.social_facility === 'nursing_home') return 'hospital';
  if (/^(school|kindergarten|college|university|childcare|prep_school|music_school|art_school|dancing_school|driving_school)$/.test(t.amenity) || /^educational_institut/.test(t.office)) return 'school';
  if (/^(bus_stop|platform)$/.test(t.highway) || /^(station|halt|stop|subway_entrance|platform)$/.test(t.railway) || /^(station|platform|stop_position|stop_area)$/.test(t.public_transport) || /^(bus_station|taxi)$/.test(t.amenity)) return 'bus_stop';
  if (/^(restaurant|cafe|fast_food|bar|pub|food_court|ice_cream|juice_bar)$/.test(t.amenity)) return 'dining';
  if (/^(hotel|motel|hostel|guest_house|apartment|camp_site)$/.test(t.tourism) || t.leisure === 'resort' || t.amenity === 'student_accommodation') return 'hotel';
  if (/^(place_of_worship|monastery)$/.test(t.amenity)) return 'worship';
  if (t.shop || /^(mall|marketplace)$/.test(t.amenity)) return 'mall';
  if (/^(park|garden|dog_park|recreation_ground|nature_reserve)$/.test(t.leisure)) return 'park';
  if (t.leisure && t.leisure !== 'outdoor_seating' || t.amenity === 'dojo' || t.sport || t.landuse === 'recreation_ground') return 'sports';
  if (t.office) return t.office === 'government' ? 'services' : 'IT Company';
  if (t.tourism || t.historic || /^(water|wetland|peak|wood|tree)$/.test(t.natural) || /^(cinema|theatre|arts_centre|fountain|clock)$/.test(t.amenity)) return 'landmark';
  if (t.amenity && t.amenity !== 'fixme') return 'services';
  if (t.craft || t.club) return 'services';
  if (t.landuse === 'retail') return 'mall';
  if (t.landuse === 'commercial' || t.landuse === 'industrial') return 'IT Company';
  return null; // Roads, rail lines, unfinished projects and unnamed map geometry aren't POIs.
}
const output = [];
const groups = new Map();
const aliases = [];
for (const e of raw.elements) {
  const t = e.tags;
  const kind = category(t);
  if (!kind) continue;
  const point = { lat: e.lat ?? e.center?.lat, lng: e.lon ?? e.center?.lon };
  if (!Number.isFinite(point.lat) || !Number.isFinite(point.lng)) continue;
  const meters = distance(raw.origin, point);
  if (meters > raw.radius) continue;
  const name = t['name:en'] || t.name;
  const key = normalized(name);
  const source = `https://www.openstreetmap.org/${e.type}/${e.id}`;
  const curatedMatch = curated.find(p => {
    const photo = photos.find(s => s.id === p.id);
    const osmId = photo?.locationSource?.match(/mapcarta\.com\/(N|W|R)(\d+)/);
    if (osmId && ({ N: 'node', W: 'way', R: 'relation' })[osmId[1]] === e.type && Number(osmId[2]) === e.id) return true;
    const other = normalized(p.name);
    return p.category === kind && distance(p, point) < 200 && (key === other || Math.min(key.length, other.length) > 10 && (key.includes(other) || other.includes(key)));
  });
  if (curatedMatch) { aliases.push({ source, curatedId: curatedMatch.id }); continue; }
  // Merge node/building representations, but keep opposite-side transit stops and separate branches.
  const groupKey = `${kind}:${key}`;
  const duplicates = groups.get(groupKey) || [];
  const duplicate = duplicates.find(p => distance(p, point) < (kind === 'bus_stop' ? 12 : 45));
  if (duplicate) { aliases.push({ source, mergedInto: duplicate.id }); continue; }
  const id = e.id * 10 + ({ node: 1, way: 2, relation: 3 })[e.type];
  const poi = {
    id, name, category: kind, ...point,
    distanceLabel: `${(meters / 1000).toFixed(1)} km`, timeLabel: 'Route on selection',
    distanceMeters: Math.round(meters), distanceKind: 'straight-line',
    source, subtype: (t.amenity || t.shop || t.office || t.leisure || t.tourism || t.healthcare || t.public_transport || t.natural || t.historic || t.railway || t.highway || t.sport || t.craft || t.club || t.landuse).replaceAll('_', ' '),
    ...(t.access ? { access: t.access } : {}),
    ...((t.website || t['contact:website'])?.startsWith('https://') ? { website: t.website || t['contact:website'] } : {}),
  };
  output.push(poi);
  groups.set(groupKey, [...duplicates, poi]);
}
output.sort((a, b) => a.distanceMeters - b.distanceMeters || a.id - b.id);
if (process.argv.includes('--candidates')) {
  await mkdir(path.join(root, 'output/aira-map'), { recursive: true });
  await writeFile(path.join(root, 'output/aira-map/candidates.json'), JSON.stringify(output, null, 2) + '\n');
  console.log(`Prepared ${output.length} candidates around the current project pin; live selection unchanged.`);
  process.exit(0);
}
const selectedIds = new Set(Object.values(selection.additionalByCategory).flat());
const selected = output.filter(poi => selectedIds.has(poi.id));
for (const poi of selected) {
  poi.name = selection.nameOverrides?.[poi.id] || poi.name;
  if (selection.excludedWebsiteIds?.includes(poi.id)) delete poi.website;
  const photo = additionalPhotos.find(item => item.id === poi.id && item.reviewed);
  if (!photo) continue;
  // Never publish a broken image URL or an unreviewed search result.
  await stat(path.join(root, 'public/images/poi', photo.filename));
  poi.image = `/images/poi/${photo.filename}`;
  poi.imageCredit = photo.credit;
  poi.imageSource = photo.sourcePage;
  if (photo.licenseUrl) poi.imageLicenseUrl = photo.licenseUrl;
}
const missing = [...selectedIds].filter(id => !selected.some(poi => poi.id === id));
if (missing.length) throw new Error(`Selected places missing from source: ${missing.join(', ')}`);
if (selected.length + curated.length !== selection.limit) throw new Error('Curated POI limit mismatch');
const counts = {};
for (const p of [...curated, ...selected]) counts[p.category] = (counts[p.category] || 0) + 1;
for (const [category, expected] of Object.entries(selection.categoryCounts || {})) {
  if (counts[category] !== expected) throw new Error(`Category count mismatch for ${category}`);
}
if (selection.selectionMode === 'photo-first' && [...curated, ...selected].some(p => !p.image)) {
  throw new Error('The approved photo-first selection must have a verified image for every venue');
}
const all = [...curated, ...selected];
const distances = all.map(p => p.distanceMeters).sort((a, b) => a - b);
if (selection.maxDistanceMeters && distances.at(-1) > selection.maxDistanceMeters) throw new Error('Nearby selection includes an unnecessarily distant venue');
for (const [radius, minimum] of Object.entries(selection.minimumWithinMeters || {})) {
  if (all.filter(p => p.distanceMeters <= Number(radius)).length < minimum) throw new Error(`Not enough genuinely nearby places within ${radius} m`);
}
await writeFile(path.join(root, 'data/aira-osm-pois.json'), JSON.stringify(selected, null, 2) + '\n');
await writeFile(path.join(root, 'data/aira-poi-coverage.json'), JSON.stringify({
  radiusMeters: raw.radius, origin: raw.origin, fetchedAt: raw.fetchedAt,
  osmTimestamp: raw.osm3s.timestamp_osm_base, rawFeatures: raw.elements.length,
  candidatePlaces: output.length, importedPlaces: selected.length, curatedPlaces: curated.length, total: selected.length + curated.length,
  counts, aliases, attribution: raw.attribution, license: raw.license,
  photographedPlaces: [...curated, ...selected].filter(poi => poi.image).length,
  proximity: {
    maximumDistanceMeters: distances.at(-1), medianDistanceMeters: distances[Math.floor(distances.length / 2)],
    withinMeters: Object.fromEntries([1000, 2000, 3000, 4000, 5000].map(radius => [radius, all.filter(p => p.distanceMeters <= radius).length])),
  },
  missingPhotos: selected.filter(poi => !poi.image).map(({ id, name, category }) => ({ id, name, category })),
  coverage: `${all.length} nearby-first POIs around the corrected Koraluru/Soukya Road project pin, all within ${selection.maxDistanceMeters || raw.radius} m direct distance. Local stops and services are included even without photos. Sparse categories expand only as far as needed. Not an exhaustive directory; distances are not road travel distances. Images only where sourced for the exact venue; missing photos are explicitly indicated.`,
}, null, 2) + '\n');
const escapeHtml = value => String(value || '').replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');
const photoSources = [...photos, ...additionalPhotos];
const credits = [...curated, ...selected].filter(p => p.image).sort((a, b) => a.name.localeCompare(b.name)).map(poi => {
  const source = photoSources.find(item => item.id === poi.id);
  return `<li id="poi-${poi.id}"><h2>${escapeHtml(poi.name)}</h2><p>${escapeHtml(poi.imageCredit)}</p><p><a href="${escapeHtml(poi.imageSource)}" target="_blank" rel="noopener noreferrer">Original photograph / source</a>${poi.imageLicenseUrl ? ` · <a href="${escapeHtml(poi.imageLicenseUrl)}" target="_blank" rel="noopener noreferrer">${escapeHtml(source?.license || 'Photo licence')}</a>` : ''}</p><p>${escapeHtml(source?.license)}</p>${source?.photoNote ? `<p>${escapeHtml(source.photoNote)}</p>` : ''}</li>`;
}).join('\n');
await writeFile(path.join(root, 'public/images/poi/credits.html'), `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>AIRA nearby-place photo credits</title><style>body{margin:0;background:#f4f0e7;color:#493b2c;font:16px/1.6 system-ui,sans-serif}main{max-width:850px;margin:auto;padding:40px 24px}h1{font:36px Georgia,serif}h2{font-size:20px}li{margin:28px 0;border-top:1px solid #d9ccbc;padding-top:12px}a{color:#5d492f}p{margin:8px 0}</style></head><body><main><a href="/area-map">Back to the area map</a><h1>Nearby-place photo credits</h1><p>Photographs remain the property of their credited authors. These local AVIF derivatives are resized without cropping or upscaling, with compression and no retouching. CC BY-SA derivatives retain their source licence. Public availability is not permission to republish copyright-retained images; obtain the stated permissions before public use. Historic photographs do not establish current opening hours or venue condition.</p><ol>${credits}</ol></main></body></html>\n`);
console.log({ total: selected.length + curated.length, counts, candidates: output.length });
