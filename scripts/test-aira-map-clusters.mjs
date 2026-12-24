import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';

const output = await mkdtemp(path.join(tmpdir(), 'aira-map-clusters-'));
const chrome = spawn('C:/Program Files/Google/Chrome/Application/chrome.exe', [
  '--headless=new', '--no-first-run', '--remote-debugging-port=0',
  `--user-data-dir=${output}`, '--enable-unsafe-swiftshader', 'about:blank',
], { windowsHide: true, stdio: 'ignore' });
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
let socket;
try {
  let port;
  for (let i = 0; i < 50; i++) {
    try { port = (await readFile(path.join(output, 'DevToolsActivePort'), 'utf8')).split('\n')[0]; break; }
    catch { await sleep(200); }
  }
  assert(port, 'Chrome started');
  const targets = await (await fetch(`http://127.0.0.1:${port}/json`)).json();
  socket = new WebSocket(targets.find(t => t.type === 'page').webSocketDebuggerUrl);
  await new Promise(resolve => socket.addEventListener('open', resolve, { once: true }));
  let id = 0;
  const pending = new Map();
  const errors = [];
  socket.addEventListener('message', event => {
    const message = JSON.parse(event.data);
    if (message.id) { pending.get(message.id)?.(message); pending.delete(message.id); }
    if (message.method === 'Runtime.exceptionThrown') errors.push(message.params.exceptionDetails.text);
  });
  const send = (method, params = {}) => new Promise((resolve, reject) => {
    const requestId = ++id;
    const timer = setTimeout(() => reject(new Error(`CDP timeout: ${method}`)), 30000);
    pending.set(requestId, message => {
      clearTimeout(timer);
      if (message.error) reject(new Error(JSON.stringify(message.error)));
      else resolve(message.result);
    });
    socket.send(JSON.stringify({ id: requestId, method, params }));
  });
  const evaluate = async expression => {
    const result = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
    if (result.exceptionDetails) throw new Error(result.exceptionDetails.exception?.description || 'Evaluation failed');
    return result.result.value;
  };
  await send('Runtime.enable');
  await send('Page.enable');
  await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 1000, deviceScaleFactor: Number(process.env.MAP_TEST_DPR || 1), mobile: false });
  await send('Page.navigate', { url: 'http://localhost:3000/area-map' });
  for (let i = 0; i < 60; i++) {
    if (await evaluate('!!document.querySelector(".maplibregl-map")')) break;
    await sleep(500);
  }
  await sleep(6500);
  const categories = await evaluate(`(() => {
    const grid = document.querySelector('[data-map-panel="filters"] [aria-label="Place categories"]');
    const badge = grid.querySelector('button > span');
    const header = document.querySelector('[data-map-panel="filters"] h2');
    const rect = badge.getBoundingClientRect();
    return { columns: getComputedStyle(grid).gridTemplateColumns.split(' ').length,
      count: grid.querySelectorAll('button[aria-pressed="true"]').length,
      transition: getComputedStyle(badge).transitionDuration,
      headerBackground: getComputedStyle(header).backgroundColor,
      x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 };
  })()`);
  assert.equal(categories.columns, 4, 'Leaf categories use four columns');
  assert.equal(categories.count, 12, 'All categories are enabled initially');
  assert.equal(categories.transition, '0s', 'Leaf categories have no transition');
  assert.equal(categories.headerBackground, 'rgba(0, 0, 0, 0)', 'Original heading has no pill background');
  await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: categories.x, y: categories.y });
  assert.equal(await evaluate(`getComputedStyle(document.querySelector('[data-map-panel="filters"] [aria-label="Place categories"] button > span')).transform`), 'none', 'Leaves do not move on hover');
  const inspectDirectory = () => evaluate(`(() => {
    const panel = document.querySelector('[data-map-panel="places"]');
    const photos = Array.from(panel.querySelectorAll('button img')).map(img => !img.src.endsWith('/photo-unavailable.svg'));
    return { text: panel.textContent, search: !!panel.querySelector('input'), photos };
  })()`);
  const directory = await inspectDirectory();
  assert.equal(directory.search, false, 'Directory has no search field');
  assert(!/Explore Nearby|selected nearby places|View all|All matches remain/.test(directory.text), 'Directory has only place rows, not helper copy');
  assert.equal(directory.photos.length, 99, 'All non-duplicate places remain in the directory');
  assert.equal(directory.photos.filter(Boolean).length, 68, 'Photo-backed places retained');
  assert(!directory.text.includes('Sheelavathana Kere'), 'Duplicate lake landmark is absent');
  assert(directory.text.includes('Sheelavanthana Kere Park'), 'Park listing is retained');
  assert.deepEqual(directory.photos, [...directory.photos].sort((a, b) => Number(b) - Number(a)), 'Every photo-backed location precedes placeholders');
  await writeFile(path.join(output, 'places-list.png'), Buffer.from((await send('Page.captureScreenshot', { format: 'png' })).data, 'base64'));
  for (const [width, height] of [[1366, 768], [1920, 1080]]) {
    await send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false });
    await sleep(450);
    const layout = await evaluate(`(() => {
      const panel = document.querySelector('aside[aria-label="Explore the neighbourhood"]');
      const list = document.querySelector('[data-map-panel="places"]');
      const rect = panel.getBoundingClientRect();
      return { width: rect.width, top: rect.top, bottom: rect.bottom, listHeight: list.clientHeight, overflow: document.documentElement.scrollWidth > innerWidth };
    })()`);
    assert(layout.width <= 448 && layout.top >= 16 && layout.bottom <= height - 16, 'Panel stays bounded at each desktop size');
    assert(layout.listHeight >= 180 && !layout.overflow, 'Place list remains usable without page overflow');
    await writeFile(path.join(output, `guide-${width}.png`), Buffer.from((await send('Page.captureScreenshot', { format: 'png' })).data, 'base64'));
  }
  await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 1000, deviceScaleFactor: 1, mobile: false });
  await evaluate(`document.querySelector('[data-map-panel="filters"] button[aria-pressed="true"]').click()`);
  await sleep(300);
  assert.equal((await inspectDirectory()).photos.length, 92, 'Parks category toggles off');
  await evaluate(`document.querySelector('[data-map-panel="filters"] button[aria-pressed="false"]').click()`);
  await sleep(300);
  assert.equal((await inspectDirectory()).photos.length, 99, 'Parks category toggles back on');
  await evaluate(`document.querySelector('button[aria-label="Collapse map categories"]').click()`);
  await sleep(200);
  assert.equal(await evaluate(`document.querySelectorAll('[data-map-panel="filters"] button[aria-pressed]').length`), 0, 'Category panel collapses');
  await evaluate(`document.querySelector('button[aria-label="Expand map categories"]').click()`);
  await sleep(200);
  assert.equal(await evaluate(`document.querySelectorAll('[data-map-panel="filters"] button[aria-pressed="true"]').length`), 12, 'Expanding preserves category selections');
  // Read the existing React map ref; no production debug globals required.
  await evaluate(`(() => {
    const el = document.querySelector('.maplibregl-map');
    let fiber = el[Object.keys(el).find(key => key.startsWith('__reactFiber'))];
    for (; fiber; fiber = fiber.return) {
      for (let hook = fiber.memoizedState; hook; hook = hook.next) {
        const ref = hook.memoizedState?.current;
        if (ref && typeof ref.getZoom === 'function') { window.__testMap = ref; return; }
      }
    }
    throw new Error('Map ref not found');
  })()`);
  const inspect = () => evaluate(`(() => {
    const map = window.__testMap;
    const sources = Object.entries(map.getStyle().sources).filter(([, s]) => s.cluster);
    const features = map.queryRenderedFeatures().filter(f => sources.some(([id]) => id === f.source));
    return { zoom: map.getZoom(), sources: sources.map(([, s]) => ({ maxZoom: s.clusterMaxZoom, radius: s.clusterRadius })), clusters: features.filter(f => f.properties.point_count).length, markers: document.querySelectorAll('.maplibregl-marker').length };
  })()`);
  const arrival = await evaluate(`(() => {
    const map = window.__testMap;
    return {zoom:map.getZoom(), pitch:map.getPitch(), bearing:map.getBearing(),
      buildings:!!map.getLayer('openfreemap-3d-buildings-layer'),
      mode:document.querySelector('select[aria-label="Change map style"]').value};
  })()`);
  assert.equal(arrival.zoom, 16.8, 'Map opens at the close neighbourhood zoom');
  assert(Math.abs(arrival.pitch - 55) < .01, 'Map starts tilted, without requiring a mode toggle');
  assert(Math.abs(arrival.bearing) < .01, 'Initial camera uses the neighbourhood orientation');
  assert.equal(arrival.mode, '3d', '3D is selected on arrival');
  assert(arrival.buildings, '3D building layer is installed on arrival');
  for (const [mode, pitch] of [['normal',0], ['3d',55]]) {
    await evaluate(`(() => {
      const select = document.querySelector('select[aria-label="Change map style"]');
      select.value = '${mode}'; select.dispatchEvent(new Event('change', {bubbles:true}));
    })()`);
    await sleep(1200);
    assert(Math.abs(await evaluate('window.__testMap.getPitch()') - pitch) < .01, 'Map mode control still updates the camera');
  }
  if (process.env.PROFILE_MAP) {
    await evaluate('void window.__testMap.jumpTo({zoom:14.8})');
    await sleep(700);
    const profile = await evaluate(`(async () => {
      const map = window.__testMap;
      const counts = { paintUpdates: 0, projectionUpdates: 0, renders: 0 };
      const originals = {};
      for (const [method, counter] of [['setPaintProperty', 'paintUpdates'], ['setProjection', 'projectionUpdates']]) {
        originals[method] = map[method];
        map[method] = function(...args) { counts[counter]++; return originals[method].apply(this, args); };
      }
      const render = () => counts.renders++;
      map.on('render', render);
      await new Promise(resolve => setTimeout(resolve, 1200));
      const idle = {...counts};
      Object.keys(counts).forEach(key => counts[key] = 0);
      map.easeTo({zoom:14.1, duration:1200});
      await new Promise(resolve => setTimeout(resolve, 1600));
      const zoom = {...counts};
      map.off('render', render);
      for (const method of Object.keys(originals)) map[method] = originals[method];
      return {idle, zoom, pixelRatio: map.getPixelRatio(), devicePixelRatio, markers: document.querySelectorAll('.maplibregl-marker').length};
    })()`);
    console.log('Map performance counters:', JSON.stringify(profile));
    assert.equal(profile.zoom.paintUpdates, 0, 'Zoom does not rewrite cluster styles');
    assert(profile.pixelRatio <= 1.5, 'Map raster workload is capped on high-DPI screens');
  }
  await evaluate('void window.__testMap.jumpTo({center:[77.7478,12.971],zoom:14.5})');
  for (let i = 0; i < 40; i++) {
    if ((await inspect()).clusters > 0) break;
    await sleep(500);
  }
  const clustered = await inspect();
  console.log('Area overview zoom:', clustered);
  assert(clustered.clusters > 0, 'Zoomed-out overview has clusters');
  assert(clustered.markers < 10, 'No overlapping wall of category markers');
  assert.equal(clustered.sources[0].radius, 60);
  assert.equal(clustered.sources[0].maxZoom, 15);
  await writeFile(path.join(output, 'desktop-clusters.png'), Buffer.from((await send('Page.captureScreenshot', { format: 'png' })).data, 'base64'));
  const target = await evaluate(`(() => {
    const m = window.__testMap;
    const f = m.queryRenderedFeatures().find(f => {
      if (!f.properties.cluster || f.layer.type !== 'circle') return false;
      const p = m.project(f.geometry.coordinates);
      return !!document.elementFromPoint(p.x, p.y)?.closest('.maplibregl-canvas-container');
    });
    if (!f) throw new Error('No unobstructed cluster available to click');
    const p = m.project(f.geometry.coordinates); return {x:p.x,y:p.y};
  })()`);
  await send('Input.dispatchMouseEvent', { type: 'mousePressed', ...target, button: 'left', clickCount: 1 });
  await send('Input.dispatchMouseEvent', { type: 'mouseReleased', ...target, button: 'left', clickCount: 1 });
  await sleep(1800);
  const expanded = await inspect();
  assert(expanded.zoom > clustered.zoom, 'Click cluster zooms to its contents');
  await evaluate('void window.__testMap.jumpTo({center:[77.7478,12.971],zoom:15.5})');
  await sleep(1000);
  const close = await inspect();
  assert.equal(close.sources.length, 0, 'Individual pins replace clusters at close zoom');
  assert(close.markers > 1, 'Close zoom has individual category pins');
  await evaluate('void window.__testMap.jumpTo({center:[77.7418,12.969],zoom:16.8})');
  await sleep(1000);
  assert.equal((await inspect()).clusters, 0, 'No clusters at the close street view from the user screenshot');
  await writeFile(path.join(output, 'desktop-individual-pins.png'), Buffer.from((await send('Page.captureScreenshot', { format: 'png' })).data, 'base64'));
  if (process.env.PROFILE_MAP) {
    // Test-only routing fixture: no dependency on OSRM uptime for animation checks.
    await evaluate(`(() => {
      window.__originalFetch = window.fetch;
      window.fetch = (input, init) => {
        if (String(input).includes('/route/v1/driving/')) {
          return Promise.resolve(new Response(JSON.stringify({code:'Ok', routes:[{
            duration:120, distance:700, geometry:{type:'LineString', coordinates:
              Array.from({length:60}, (_,i) => [77.7424932 + i * .00001, 12.9676728 + i * .00002])}
          }]}), {status:200, headers:{'Content-Type':'application/json'}}));
        }
        return window.__originalFetch(input, init);
      };
    })()`);
  }
  await evaluate('document.querySelector(\'button[aria-label="Pushpa Nursing Home"]\').click()');
  for (let i = 0; i < 30; i++) {
    if (await evaluate(`Array.from(document.images).some(img => img.src.endsWith('/aira-128603999331.avif') && img.complete && img.naturalWidth > 0)`)) break;
    await sleep(300);
  }
  console.log('Selected venue images:', await evaluate('Array.from(document.images).map(img => ({src:img.getAttribute("src"),width:img.naturalWidth,alt:img.alt}))'));
  assert(await evaluate(`Array.from(document.images).some(img => img.src.endsWith('/aira-128603999331.avif') && img.complete && img.naturalWidth > 0)`), 'New venue photo loads in selected details');
  assert(await evaluate(`!document.querySelector('[data-map-panel="details"]').textContent.includes('Resized / AVIF')`), 'Photo processing captions are not displayed');
  for (const [width, height] of [[1366,768], [1920,1080], [1024,768], [390,844], [820,1180]]) {
    await send('Emulation.setDeviceMetricsOverride', {width, height, deviceScaleFactor:1, mobile:width < 1024});
    await sleep(350);
    const detail = await evaluate(`(() => {
      const panel = document.querySelector('[data-map-panel="details"]');
      const rect = panel.getBoundingClientRect();
      const button = Array.from(panel.querySelectorAll('button')).find(b => b.textContent.trim() === 'Get Directions');
      return {left:rect.left,right:rect.right,top:rect.top,bottom:rect.bottom,
        position:getComputedStyle(panel).position, heading:getComputedStyle(panel.querySelector('h2')).color,
        buttonBackground:getComputedStyle(button).backgroundImage};
    })()`);
    assert.equal(detail.position, 'absolute', 'Selected-place card is floating, not in document flow');
    assert(detail.left >= 8 && detail.right <= width - 8 && detail.top >= 8 && detail.bottom <= height - 8, `Selected-place card stays on screen at ${width}x${height}`);
    if (width >= 1024) assert(detail.left > width / 2 && width - detail.right <= 32, 'Desktop card is on the right, clear of the navigation rail');
    assert.equal(detail.heading, 'rgb(60, 48, 40)', 'Selected-place heading uses warm brown');
    assert(detail.buttonBackground.includes('153, 95, 61'), 'Directions button uses copper, not green');
    await writeFile(path.join(output, `detail-${width}.png`), Buffer.from((await send('Page.captureScreenshot', {format:'png'})).data, 'base64'));
  }
  await send('Emulation.setDeviceMetricsOverride', {width:1440,height:1000,deviceScaleFactor:1,mobile:false});
  await sleep(300);
  await writeFile(path.join(output, 'venue-photo.png'), Buffer.from((await send('Page.captureScreenshot', { format: 'png' })).data, 'base64'));
  if (process.env.PROFILE_MAP) {
    await evaluate(`Array.from(document.querySelectorAll('button')).find(button => button.textContent.trim() === 'Get Directions').click()`);
    await sleep(1800);
    assert(await evaluate(`!!window.__testMap.getLayer('route-layer-poi-route-animated')`), 'Directions still have an animated route');
    await evaluate(`(() => {
      const source = window.__testMap.getSource('route-source-poi-route-animated');
      const original = source.setData;
      window.__routeTicks = 0;
      source.setData = function(...args) { window.__routeTicks++; return original.apply(this, args); };
    })()`);
    await sleep(1000);
    const ticks = await evaluate('window.__routeTicks');
    assert(ticks > 0 && ticks <= 31, 'Route animation is active but capped at 30 updates/second');
    await send('Emulation.setEmulatedMedia', {features:[{name:'prefers-reduced-motion',value:'reduce'}]});
    await sleep(150);
    await evaluate('window.__routeTicks = 0');
    await sleep(350);
    assert.equal(await evaluate('window.__routeTicks'), 0, 'Reduced-motion disables route animation');
    await send('Emulation.setEmulatedMedia', {features:[]});
    await evaluate(`window.fetch = window.__originalFetch; document.querySelector('button[aria-label="AIRA"]').click()`);
  } else {
    await evaluate('document.querySelector(\'button[aria-label="Close selected place details"]\').click()');
  }
  assert(await evaluate('document.documentElement.scrollWidth <= innerWidth'));
  await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
  await evaluate('void window.__testMap.jumpTo({center:[77.7478,12.971],zoom:14.5})');
  await sleep(1500);
  await evaluate(`document.querySelector('button[aria-label="Expand nearby places"]')?.click()`);
  await sleep(300);
  const mobileDirectory = await inspectDirectory();
  assert.equal(mobileDirectory.search, false);
  assert.equal(mobileDirectory.photos.length, 99);
  assert.deepEqual(mobileDirectory.photos, directory.photos, 'Mobile shares photo-first ordering');
  assert((await inspect()).clusters > 0, 'Mobile has clusters too');
  await writeFile(path.join(output, 'mobile-clusters.png'), Buffer.from((await send('Page.captureScreenshot', { format: 'png' })).data, 'base64'));
  await evaluate('void window.__testMap.jumpTo({center:[77.7418,12.969],zoom:15.5})');
  await sleep(1000);
  const mobileClose = await inspect();
  assert.equal(mobileClose.sources.length, 0, 'Mobile also stops clustering at 15.5');
  assert(mobileClose.markers > 1, 'Mobile shows individual pins when closer');
  assert.deepEqual(errors, []);
  console.log('PASS: desktop/mobile clustering, cluster click, close-up pins, venue photo, detail layout, no page exceptions. Screenshots:', output);
} finally {
  socket?.close();
  chrome.kill();
}
