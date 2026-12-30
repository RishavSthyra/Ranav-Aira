// Reproducible venue-photo conversion and driving estimates for the supplied AIRA pin.
// Sources are curated in data/aira-nearby-sources.json; no generated/generic venue photos.
import sharp from 'sharp';
import { readFile, mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const readJson = async (name) => JSON.parse(await readFile(path.join(root, 'data', name), 'utf8'));
const project = await readJson('map-location.json');
const sources = await readJson('aira-nearby-sources.json');
// Refresh a reviewed source without deleting other downloaded photos.
const refreshIds = new Set(process.argv.slice(2).map(Number));
const output = path.join(root, 'public/images/poi');
await mkdir(output, { recursive: true });
const pois = [];
const provenance = [];
const directDistance = (a, b) => {
  const r = Math.PI / 180;
  const h = Math.sin((b.lat - a.lat) * r / 2) ** 2 + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin((b.lng - a.lng) * r / 2) ** 2;
  return Math.round(12742000 * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h)));
};
for (const source of sources) {
  const target = path.join(output, source.filename);
  try {
    if (refreshIds.has(source.id)) throw Object.assign(new Error('Refresh requested'), { code: 'ENOENT' });
    const meta = await sharp(await readFile(target)).metadata();
    if (meta.format !== 'heif' || meta.compression !== 'av1') throw new Error('Not AVIF');
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
    const response = await fetch(source.sourceImage, { signal: AbortSignal.timeout(30000) });
    if (!response.ok) throw new Error(`${source.name}: photo HTTP ${response.status}`);
    const buffer = Buffer.from(await response.arrayBuffer());
    await sharp(buffer).rotate().resize({ width: 960, height: 640, fit: 'inside', withoutEnlargement: true })
      .avif({ quality: 55, effort: 5 }).toFile(target);
  }

  const endpoint = `https://router.project-osrm.org/route/v1/driving/${project.lng},${project.lat};${source.lng},${source.lat}?overview=false`;
  const response = await fetch(endpoint, { signal: AbortSignal.timeout(20000) });
  if (!response.ok) throw new Error(`${source.name}: route HTTP ${response.status}`);
  const result = await response.json();
  const route = result.routes?.[0];
  if (result.code !== 'Ok' || !Number.isFinite(route?.distance) || !Number.isFinite(route?.duration)) {
    throw new Error(`${source.name}: no verified driving estimate`);
  }
  const distanceLabel = route.distance < 1000 ? `${Math.round(route.distance / 10) * 10} m` : `${(route.distance / 1000).toFixed(1)} km`;
  const timeLabel = `~${Math.max(1, Math.round(route.duration / 60))} min`;
  const meters = directDistance(project, source);
  pois.push({ id: source.id, name: source.name, category: source.category,
    lng: source.lng, lat: source.lat,
    distanceLabel: meters < 1000 ? `${Math.round(meters / 10) * 10} m` : `${(meters / 1000).toFixed(1)} km`,
    timeLabel: 'Route on selection', distanceMeters: meters, distanceKind: 'straight-line',
    image: `/images/poi/${source.filename}`, imageCredit: source.credit, imageSource: source.sourcePage,
    ...(source.licenseUrl ? { imageLicenseUrl: source.licenseUrl } : {}),
  });
  provenance.push({ ...source, conversion: 'Resized to fit 960×640 without cropping; converted to AVIF quality 55. No retouching.',
    distanceSource: endpoint, distanceMeters: route.distance, durationSeconds: route.duration,
    directDistanceMeters: meters,
    routeNote: 'OSRM driving estimate; no live traffic. Directory filters/labels use direct distances consistently for all 99 places; a driving route is fetched on selection. Snaps to nearby mapped roads; campus entrances can differ.',
    routeSnaps: result.waypoints?.map(({ location, distance }) => ({ location, distance })),
  });
  console.log(`${source.name}: ${distanceLabel}, ${timeLabel}; AVIF ready`);
}
// Publish the data only when every photo and route has passed validation.
await writeFile(path.join(root, 'data/poi.json'), JSON.stringify(pois, null, 2) + '\n');
await writeFile(path.join(root, 'data/poi-image-sources.json'), JSON.stringify(provenance, null, 2) + '\n');
console.log(`Updated ${pois.length} POIs around ${project.lat}, ${project.lng}.`);
