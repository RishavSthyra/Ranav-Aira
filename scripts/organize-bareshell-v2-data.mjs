import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';

// Run after prepare-bareshell-plan-panos.mjs with PANO_PACKAGE_VERSION=v2.
// Produces app-ready local data; never uploads or modifies source/v1 assets.
const project = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const packageName = 'interior-bareshell-48-plans-v2';
const media = path.join(project, 'public', packageName);
const output = path.join(project, 'data', packageName);
const oldRoot = path.join(project, 'data/interior-bareshell-48-plans-v1');
const read = file => JSON.parse(fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, ''));
const bytes = value => Buffer.from(JSON.stringify(value, null, 2) + '\n');
const sha = value => createHash('sha256').update(value).digest('hex');
const index = read(path.join(media, 'manifest.json'));
const verification = read(path.join(media, 'verification.json'));
assert(index.complete && index.planCount === 48 && index.panoramaCount === 960);
assert(verification.status === 'complete' && verification.verifiedPanoramas === 960);
const outputs = new Map();
function queue(relative, contents) {
  const target = path.resolve(output, relative);
  assert(target.startsWith(output + path.sep), 'Output escapes v2 data');
  for(let part=target;part!==project;part=path.dirname(part)) {
    if(fs.existsSync(part))assert(!fs.lstatSync(part).isSymbolicLink(), 'Refusing output junction');
  }
  outputs.set(target, Buffer.from(contents));
}
const plans = [], comparisons = [];
for(const record of index.plans) {
  const plan = read(path.join(media, record.manifest));
  assert(plan.complete && plan.planId === record.planId);
  const coordinateBytes = fs.readFileSync(path.join(media, record.coordinates));
  const original = JSON.parse(coordinateBytes.toString('utf8').replace(/^\uFEFF/, ''));
  assert.equal(sha(coordinateBytes), plan.coordinateSha256);
  const previous = read(path.join(oldRoot, record.coordinates));
  const changedNodes = original.flatMap((node, i) => {
    const changedFields = [...new Set([...Object.keys(node), ...Object.keys(previous[i] || {})])]
      .filter(key => JSON.stringify(node[key]) !== JSON.stringify(previous[i]?.[key]));
    return changedFields.length ? [{id:node.id, changedFields}] : [];
  });
  comparisons.push({planId:record.planId, matchesV1:!changedNodes.length && previous.length === original.length,
    oldCount:previous.length, newCount:original.length, changedNodes});
  for(const file of plan.originalMetadataFiles) {
    assert(/^[^/\\]+\.(json|csv)$/.test(file.name));
    const content = fs.readFileSync(path.join(media, record.folder, file.name));
    assert.equal(sha(content), file.sha256);
    queue(`${record.folder}/${file.name}`, content);
  }
  const assetKeyPrefix = `/${packageName}/${encodeURIComponent(record.folder)}/`;
  const panos = plan.panos.map((pano, i) => {
    const {sourceImage,panoFolder,meta,preview,coordinates,tileUrl,...node} = pano;
    assert.deepEqual(node, JSON.parse(JSON.stringify(original[i])));
    assert(/^PANO\.\d{5}$/.test(panoFolder));
    return {...node,sourceImage,panoFolder,meta,preview,tileUrl};
  });
  const tileLayout = read(path.join(media,record.folder,panos[0].meta));
  assert.equal(tileLayout.width,8192); assert.equal(tileLayout.height,4096);
  const appPlan = {...plan, assetKeyPrefix, assetBaseUrl:assetKeyPrefix, tileLayout, panos};
  queue(record.manifest, bytes(appPlan));
  plans.push({planId:plan.planId,configuration:plan.configuration,representativeUnit:plan.representativeUnit,
    floorVariant:plan.floorVariant,panoramaCount:panos.length,manifest:record.manifest,
    coordinates:record.coordinates,assetKeyPrefix,assetBaseUrl:assetKeyPrefix});
}
queue('manifest.json',bytes({schemaVersion:2,packageName,planCount:48,panoramaCount:960,
  dataLocation:'local-project-data',mediaLocation:'public',publicBasePath:`/${packageName}/`,
  tileSettings:index.tileSettings,plans}));
queue('coordinate-comparison.json',bytes({source:'TULA_48_4K_Continuous_Window_Surrounds_8k',
  matchedPlans:comparisons.filter(p=>p.matchesV1).length,changedPlans:comparisons.filter(p=>!p.matchesV1),
  authoritativeCoordinates:'New per-plan source JSON, copied byte-for-byte for all 48 layouts.'}));
queue('README.txt',Buffer.from([
  'TULA bare-shell v2 — continuous window surrounds', '',
  '960 source images at 8192 x 4096. Full-resolution 16 x 8 JPEG tile grids (512 x 512), quality 95, 4:4:4.',
  'Small previews: 2000 x 1000 JPEG. No additional panorama downscaling or upscaling.',
  'Media is served from public/interior-bareshell-48-plans-v2. Include that folder when deploying/copying the app.',
  'Large generated media is excluded from Git; copying code alone does not deploy these assets.',
  'Plan data and original per-plan JSON/CSV live here. PANO folder numbering comes from image filenames, never timeline frames.',
  'See coordinate-comparison.json: 47 plans match v1; P07 uses the updated source positions and yaw.',
  'All 294 apartments use their matching v2 bare-shell plan, including C-03/C-04 even floors (P33). Furnished sets are unchanged.',
  'v1 data/media and the Y: source are retained, not overwritten or deleted.', '',
  'Generate: set PANO_PACKAGE_VERSION=v2, PANO_INPUT_ROOT and PANO_COORDINATES_ROOT to the source folder,',
  'then run node scripts/prepare-bareshell-plan-panos.mjs',
  'Prepare app data: node scripts/organize-bareshell-v2-data.mjs', ''
].join('\n')));
// Validate every target before writing. Do not silently replace an existing v2 package.
for(const [file,content] of outputs) if(fs.existsSync(file))assert(fs.readFileSync(file).equals(content),`Existing v2 data differs: ${file}`);
for(const [file,content] of outputs) if(!fs.existsSync(file)) {
  fs.mkdirSync(path.dirname(file),{recursive:true}); fs.writeFileSync(file,content,{flag:'wx'});
}
console.log(JSON.stringify({plans:plans.length,panoramas:960,matchedCoordinatePlans:comparisons.filter(p=>p.matchesV1).length,
  changedCoordinatePlans:comparisons.filter(p=>!p.matchesV1).map(p=>p.planId),dataRoot:output,mediaRoot:media}));
