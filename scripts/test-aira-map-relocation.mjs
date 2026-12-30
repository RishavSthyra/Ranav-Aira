// Focused browser regression for the corrected pin and nearby-first data.
// Does not impose a historical sidebar design on the current UI.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { readFile, writeFile, mkdir, mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';

const origin = JSON.parse(await readFile('data/map-location.json', 'utf8'));
const pois = [...JSON.parse(await readFile('data/poi.json', 'utf8')), ...JSON.parse(await readFile('data/aira-osm-pois.json', 'utf8'))];
const output = path.resolve('output/aira-map/browser');
await mkdir(output, { recursive: true });
// Request every active image, not just currently visible lazy thumbnails.
const urls = [...new Set(pois.map(p => p.image).filter(Boolean))];
let cursor = 0;
await Promise.all(Array.from({ length: 6 }, async () => {
  while (cursor < urls.length) {
    const url = urls[cursor++];
    const response = await fetch(`http://localhost:3000${url}`, { signal: AbortSignal.timeout(20000) });
    assert.equal(response.status, 200, url);
    assert.match(response.headers.get('content-type'), /image\/avif/, url);
    assert((await response.arrayBuffer()).byteLength > 0, url);
  }
}));
const placeholder = await fetch('http://localhost:3000/images/poi/photo-unavailable.svg');
assert.equal(placeholder.status, 200, 'Unphotographed nearby places have a working honest placeholder');
assert.match(placeholder.headers.get('content-type'), /image\/svg\+xml/);
const profile = await mkdtemp(path.join(tmpdir(), 'aira-map-relocation-'));
const chrome = spawn('C:/Program Files/Google/Chrome/Application/chrome.exe', [
  '--headless=new', '--no-first-run', '--remote-debugging-port=0',
  `--user-data-dir=${profile}`, '--enable-unsafe-swiftshader', 'about:blank',
], { windowsHide: true, stdio: 'ignore' });
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
let socket;
try {
  let port;
  for (let i = 0; i < 50; i++) {
    try { port = (await readFile(path.join(profile, 'DevToolsActivePort'), 'utf8')).split('\n')[0]; break; }
    catch { await sleep(200); }
  }
  assert(port, 'Headless Chrome started');
  const targets = await (await fetch(`http://127.0.0.1:${port}/json`)).json();
  socket = new WebSocket(targets.find(t => t.type === 'page').webSocketDebuggerUrl);
  await new Promise(resolve => socket.addEventListener('open', resolve, { once: true }));
  let sequence = 0;
  const pending = new Map();
  const exceptions = [];
  socket.addEventListener('message', event => {
    const message = JSON.parse(event.data);
    if (message.id) { pending.get(message.id)?.(message); pending.delete(message.id); }
    if (message.method === 'Runtime.exceptionThrown') exceptions.push(message.params.exceptionDetails.exception?.description || message.params.exceptionDetails.text);
  });
  const send = (method, params = {}) => new Promise((resolve, reject) => {
    const id = ++sequence;
    const timer = setTimeout(() => reject(new Error(`CDP timeout: ${method}`)), 30000);
    pending.set(id, message => { clearTimeout(timer); if (message.error) reject(new Error(JSON.stringify(message.error))); else resolve(message.result); });
    socket.send(JSON.stringify({ id, method, params }));
  });
  const evaluate = async expression => {
    const response = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
    if (response.exceptionDetails) throw new Error(response.exceptionDetails.exception?.description || 'Browser evaluation failed');
    return response.result.value;
  };
  await send('Runtime.enable');
  await send('Page.enable');
  await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
  await send('Page.navigate', { url: 'http://localhost:3000/area-map' });
  let ready = false;
  for (let i = 0; i < 80; i++) {
    ready = await evaluate(`(() => {
      const el = document.querySelector('.maplibregl-map');
      if (!el) return false;
      for (let fiber = el[Object.keys(el).find(k => k.startsWith('__reactFiber'))]; fiber; fiber = fiber.return) {
        for (let hook = fiber.memoizedState; hook; hook = hook.next) {
          const map = hook.memoizedState?.current;
          if (map && typeof map.getCenter === 'function' && map.isStyleLoaded()) { window.__airaRelocationMap = map; return true; }
        }
      }
      return false;
    })()`);
    if (ready) break;
    await sleep(500);
  }
  assert(ready, 'Map initialized');
  const center = await evaluate('window.__airaRelocationMap.getCenter().toArray()');
  assert(Math.abs(center[0] - origin.lng) < 1e-7 && Math.abs(center[1] - origin.lat) < 1e-7, 'Initial camera uses the exact corrected pin');
  assert.equal(await evaluate('window.__airaRelocationMap.getZoom()'), 15.5, 'Arrival view provides local context rather than a building-only close-up');
  const visibleLocal = await evaluate(`(() => {
    const map = window.__airaRelocationMap;
    const box = map.getCanvas().getBoundingClientRect();
    return ${JSON.stringify(pois.filter(p => p.distanceMeters <= 2000))}.filter(p => {
      const pt = map.project([p.lng, p.lat]);
      return pt.x >= 0 && pt.x <= box.width && pt.y >= 0 && pt.y <= box.height;
    }).map(p => p.id);
  })()`);
  assert(visibleLocal.includes(3084686691), 'Nearest bus stop must be visible near the real project pin');
  assert(visibleLocal.length >= 7, 'Opening view must show nearby context, not just the project');
  assert.equal(await evaluate(`document.querySelectorAll('[data-map-panel="filters"] button[aria-pressed="true"]').length`), 12);
  await evaluate(`document.querySelector('button[aria-label="Explore nearby places"]').click()`);
  await sleep(250);
  const rows = () => evaluate(`Array.from(document.querySelectorAll('[data-map-panel="places"] button img')).map(img => ({src: new URL(img.src).pathname, alt: img.closest('button').getAttribute('aria-label').replace(/^View /, '')}))`);
  const directory = await rows();
  assert.equal(directory.length, 99, 'All 99 places are visible at the default direct-distance range');
  assert.deepEqual(directory.map(p => p.src).sort(), pois.map(p => p.image || '/images/poi/photo-unavailable.svg').sort());
  assert.deepEqual(directory.map(p => p.alt), [...pois].sort((a, b) => a.distanceMeters - b.distanceMeters).map(p => p.name), 'Nearest-first ordering must not be overridden by photograph availability');
  for (const name of ['SOUKYA International Holistic Health Centre', 'Bangalore International Academy, Whitefield', 'Sportonix Sports Arena']) assert(directory.some(p => p.alt === name), name);
  await evaluate(`document.querySelector('[data-map-panel="filters"] button[aria-pressed="true"]').click()`);
  await sleep(150);
  const afterToggle = await rows();
  assert.equal(afterToggle.length, 99 - pois.filter(p => p.category === 'park').length, 'Category filtering uses the new inventory');
  await evaluate(`document.querySelector('[data-map-panel="filters"] button[aria-pressed="false"]').click()`);
  await sleep(150);
  assert.equal((await rows()).length, 99);
  assert(await evaluate(`!!document.querySelector('a[href="/images/poi/credits.html"]')`), 'Photo credits are publicly linked');
  await writeFile(path.join(output, 'desktop.png'), Buffer.from((await send('Page.captureScreenshot', { format: 'png' })).data, 'base64'));
  await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
  await sleep(400);
  await evaluate(`document.querySelector('button[aria-label="Expand nearby places"]')?.click()`);
  await sleep(200);
  const mobile = await rows();
  assert.equal(mobile.length, 99, 'Mobile retains the same complete nearby inventory');
  assert.deepEqual(mobile.map(p => p.alt), directory.map(p => p.alt), 'Mobile preserves nearest-first ordering too');
  assert.equal(await evaluate('document.documentElement.scrollWidth > innerWidth'), false, 'No horizontal page overflow');
  await writeFile(path.join(output, 'mobile.png'), Buffer.from((await send('Page.captureScreenshot', { format: 'png' })).data, 'base64'));
  assert.deepEqual(exceptions, []);
  console.log(JSON.stringify({ desktopPlaces: directory.length, mobilePlaces: mobile.length, categories: 12, visibleLocalPlaces: visibleLocal.length, imageRequests: urls.length, imageResponses: '200 image/avif', correctedCenter: center, pageExceptions: exceptions, screenshots: output }));
} finally {
  socket?.close();
  chrome.kill();
}
