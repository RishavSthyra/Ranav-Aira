import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const location = JSON.parse(await readFile(path.join(root, 'data/map-location.json'), 'utf8'));
const radius = 10000;
const query = `[out:json][timeout:90];(nwr(around:${radius},${location.lat},${location.lng})[name][~"^(amenity|shop|office|leisure|tourism|historic|healthcare|public_transport|railway|highway|natural|sport|craft|club)$"~"."];nwr(around:${radius},${location.lat},${location.lng})[name][landuse~"^(recreation_ground|retail|commercial|industrial)$"];);out center tags;`;
const endpoint = 'https://ovp.dresel.systems/api-as/interpreter';
const response = await fetch(`${endpoint}?${new URLSearchParams({ data: query })}`, {
  headers: { 'User-Agent': 'AIRA-AreaMap-POI-Import/1.0 (one-time local project map data import)' },
  signal: AbortSignal.timeout(120000),
});
if (!response.ok) throw new Error(`Overpass HTTP ${response.status}; retry-after: ${response.headers.get('retry-after')}`);
const result = await response.json();
if (result.remark || !result.elements?.length) throw new Error(result.remark || 'Empty response');
await writeFile(path.join(root, 'data/aira-osm-source.json'), JSON.stringify({
  endpoint, query, radius, origin: location, fetchedAt: new Date().toISOString(),
  license: 'https://opendatacommons.org/licenses/odbl/1-0/',
  attribution: '© OpenStreetMap contributors', ...result,
}, null, 2) + '\n');
console.log(`Downloaded ${result.elements.length} named mapped features within ${radius / 1000} km.`);
