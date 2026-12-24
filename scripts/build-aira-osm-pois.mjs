import { readFile, writeFile, stat } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = async name => JSON.parse(await readFile(path.join(root, 'data', name), 'utf8'));
const raw = await read('aira-osm-source.json');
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
const selectedIds = new Set(Object.values(selection.additionalByCategory).flat());
const selected = output.filter(poi => selectedIds.has(poi.id));
for (const poi of selected) {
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
await writeFile(path.join(root, 'data/aira-osm-pois.json'), JSON.stringify(selected, null, 2) + '\n');
await writeFile(path.join(root, 'data/aira-poi-coverage.json'), JSON.stringify({
  radiusMeters: raw.radius, origin: raw.origin, fetchedAt: raw.fetchedAt,
  osmTimestamp: raw.osm3s.timestamp_osm_base, rawFeatures: raw.elements.length,
  candidatePlaces: output.length, importedPlaces: selected.length, curatedPlaces: curated.length, total: selected.length + curated.length,
  counts, aliases, attribution: raw.attribution, license: raw.license,
  photographedPlaces: [...curated, ...selected].filter(poi => poi.image).length,
  missingPhotos: selected.filter(poi => !poi.image).map(({ id, name, category }) => ({ id, name, category })),
  coverage: `${selected.length + curated.length} curated nearby POIs, selected from mapped features within 10 km. Includes screenshot examples; not an exhaustive directory. Images only where sourced; missing photos are explicitly indicated.`,
}, null, 2) + '\n');
console.log({ total: selected.length + curated.length, counts, candidates: output.length });
