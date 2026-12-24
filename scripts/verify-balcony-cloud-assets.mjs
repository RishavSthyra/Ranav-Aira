import assert from 'node:assert/strict';
import fs from 'node:fs';

const origin = process.env.TEST_ORIGIN || 'http://localhost:3000';
const manifest = JSON.parse(fs.readFileSync('data/interior-balcony-units-v1/manifest.json', 'utf8'));
const bareShell = process.argv.includes('--bare-shell');
const bareManifest = bareShell ? JSON.parse(fs.readFileSync('data/interior-bareshell-48-plans-v2/manifest.json', 'utf8')) : null;
const entries = bareShell ? bareManifest.plans.flatMap(record => {
  const plan = JSON.parse(fs.readFileSync('data/interior-bareshell-48-plans-v2/' + record.manifest, 'utf8'));
  const folder = decodeURIComponent(record.assetKeyPrefix.replace('/interior-bareshell-48-plans-v2/', ''));
  return plan.panos.map(pano => ({ folder: folder + pano.panoFolder }));
}) : Object.values(manifest.units).flat();
const prefix = 'TULA/Panos/' + (bareShell ? 'interior-bareshell-48-plans-v2/' : 'interior-balcony-units-v1/');
let cursor = 0, passed = 0;
const failures = [];

async function request(url, options = {}) {
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const response = await fetch(url, { ...options, signal: AbortSignal.timeout(30000) });
      if (!response.ok) throw new Error('HTTP ' + response.status);
      return response;
    } catch (error) {
      if (attempt === 2) throw new Error(error.message.replace(/https?:\/\/\S+/g, '[URL]'));
      await new Promise(resolve => setTimeout(resolve, 500 * (attempt + 1)));
    }
  }
}

async function verify(entry) {
  const base = prefix + entry.folder + '/';
  const signed = await request(origin + '/api/sign-asset', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ keys: [base + 'meta.json', base + 'preview.jpg',
      base + 'tiles/tile_0_0.jpg', base + 'tiles/tile_15_7.jpg'] }),
  }).then(response => response.json());
  const keys = Object.keys(signed.urls);
  assert.equal(keys.length, 4);
  const headers = { Origin: origin, Referer: origin + '/' };
  for (const key of keys) {
    const url = signed.urls[key];
    assert.equal(new URL(url).protocol, 'https:');
    assert(new URL(url).pathname.startsWith('/' + prefix));
    const isMeta = key.endsWith('/meta.json');
    const response = await request(url, { method: isMeta ? 'GET' : 'HEAD', headers });
    assert([origin, '*'].includes(response.headers.get('access-control-allow-origin')), 'CORS mismatch');
    if (isMeta) {
      const meta = await response.json();
      assert.equal(meta.width, 8192);
      assert.equal(meta.height, 4096);
      assert.equal(meta.cols, 16);
      assert.equal(meta.rows, 8);
      assert.equal(meta.preview, 'preview.jpg');
      assert.equal(meta.tileUrl, 'tiles/tile_{col}_{row}.jpg');
    } else {
      assert(response.headers.get('content-type')?.startsWith('image/'), 'Invalid image content type');
      // This Worker omits Content-Length on HEAD, though GET returns the bytes.
      const length = response.headers.get('content-length');
      if (length !== null) assert(Number(length) > 0, 'Empty image');
    }
  }
}

await Promise.all(Array.from({ length: 16 }, async () => {
  while (cursor < entries.length) {
    const entry = entries[cursor++];
    try { await verify(entry); passed++; }
    catch (error) { failures.push({ folder: entry.folder, error: error.message }); }
    if ((passed + failures.length) % 50 === 0) console.log('Checked ' + (passed + failures.length) + '/' + entries.length + '; passed=' + passed + '; failed=' + failures.length);
  }
}));
fs.mkdirSync('tmp/unit-balconies', { recursive: true });
fs.writeFileSync('tmp/unit-balconies/' + (bareShell ? 'bareshell-cloud-verification.json' : 'cloud-verification.json'), JSON.stringify({
  checkedAt: new Date().toISOString(), origin, prefix, panoramas: entries.length, passed,
  checksPerPano: 'GET metadata; HEAD preview and first/last tiles; CORS on every response', failures,
}, null, 2));
console.log(JSON.stringify({ panoramas: entries.length, passed, failureCount: failures.length, firstFailures: failures.slice(0, 5) }));
if (failures.length || passed !== (bareShell ? 960 : 630)) process.exitCode = 1;
