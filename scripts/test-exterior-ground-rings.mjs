// Real panorama/browser placement audit. All artifacts stay under ignored output/.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtemp, mkdir, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import sharp from 'sharp';

const source = JSON.parse(await readFile('data/Whitefield_5km_Landscape_2026_03_VantageFixed_pano_walkthrough_data.json', 'utf8'));
const output = path.resolve('output/aira-exterior-v3/ground-rings');
await mkdir(output, { recursive: true });
const profile = await mkdtemp(path.join(tmpdir(), 'aira-ground-rings-'));
const chrome = spawn('C:/Program Files/Google/Chrome/Application/chrome.exe', [
  '--headless=new', '--no-first-run', '--remote-debugging-port=0', `--user-data-dir=${profile}`,
  '--enable-unsafe-swiftshader', 'about:blank',
], { windowsHide: true, stdio: 'ignore' });
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
let socket;
try {
  let port;
  for (let i = 0; i < 50; i++) {
    try { port = (await readFile(path.join(profile, 'DevToolsActivePort'), 'utf8')).split('\n')[0]; break; }
    catch { await sleep(200); }
  }
  assert(port, 'Chrome started');
  const targets = await (await fetch(`http://127.0.0.1:${port}/json`)).json();
  socket = new WebSocket(targets.find(t => t.type === 'page').webSocketDebuggerUrl);
  await new Promise(resolve => socket.addEventListener('open', resolve, { once: true }));
  let sequence = 0;
  const pending = new Map(), errors = [], failedAssets = [], panoRequests = [];
  socket.addEventListener('message', event => {
    const m = JSON.parse(event.data);
    if (m.id) { pending.get(m.id)?.(m); pending.delete(m.id); }
    if (m.method === 'Runtime.exceptionThrown') errors.push(m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text);
    if (m.method === 'Network.requestWillBeSent' && /\/exterior-panos-v\d\//.test(m.params.request.url)) panoRequests.push(m.params.request.url);
    if (m.method === 'Network.responseReceived' && /\/exterior-panos-v\d\//.test(m.params.response.url)) {
      if (m.params.response.status >= 400 || !m.params.response.url.startsWith('https://cdn.sthyra.com/RANAV/AIRA/Panos/exterior-panos-v3/')) failedAssets.push(m.params.response.url);
    }
  });
  const send = (method, params = {}) => new Promise((resolve, reject) => {
    const id = ++sequence, timer = setTimeout(() => reject(new Error(`CDP timeout: ${method}`)), 30000);
    pending.set(id, m => { clearTimeout(timer); if (m.error) reject(new Error(JSON.stringify(m.error))); else resolve(m.result); });
    socket.send(JSON.stringify({ id, method, params }));
  });
  const evaluate = async expression => {
    const result = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
    if (result.exceptionDetails) throw new Error(result.exceptionDetails.exception?.description || 'Browser evaluation failed');
    return result.result.value;
  };
  const waitFor = async (expression, label) => {
    for (let i = 0; i < 160; i++) { if (await evaluate(`Boolean(${expression})`)) return; await sleep(500); }
    throw new Error(`Timed out: ${label}; errors=${JSON.stringify(errors)}`);
  };
  await send('Runtime.enable'); await send('Page.enable'); await send('Network.enable');
  // Prove the tour has no dependency on the local upload copies.
  await send('Network.setBlockedURLs', { urls: ['http://localhost:3000/exterior-panos-*', 'http://localhost:3000/api/exterior-pano/*'] });
  await send('Emulation.setFocusEmulationEnabled', { enabled: true });
  await send('Emulation.setDeviceMetricsOverride', { width: 1200, height: 800, deviceScaleFactor: 1, mobile: false });
  await send('Page.navigate', { url: 'http://localhost:3000/exterior-walkthrough' });
  await waitFor(`!!document.querySelector('[data-exterior-jump-hotspots]') && !document.querySelector('[data-aira-exterior-preloader]')`, 'first ground ring');
  await evaluate(`(() => {
    const host = document.querySelector('[data-exterior-navigation-ready]');
    for (let fiber = host[Object.keys(host).find(k => k.startsWith('__reactFiber'))]; fiber; fiber = fiber.return)
      for (let hook = fiber.memoizedState; hook; hook = hook.next) {
        const viewer = hook.memoizedState?.current;
        if (viewer?.renderer && viewer?.getPosition) { window.testViewer = viewer; viewer.getPlugin('autorotate')?.stop(); return true; }
      }
    throw new Error('Viewer ref not found');
  })()`);
  const frameId = frame => `Exterior_PANO_Spline_F${String(frame).padStart(4, '0')}`;
  const go = async frame => {
    const id = frameId(frame);
    await evaluate(`document.querySelector('[data-pano-node="${id}"]').click()`);
    await waitFor(`document.querySelector('[data-exterior-jump-source="${id}"]') && document.querySelector('[data-flythrough-phase="idle"]')`, `scene ${frame}`);
    await sleep(200);
  };
  const face = async target => {
    await evaluate(`(() => {
      const v = window.testViewer, group = v.renderer.scene.getObjectByName('exterior-ground-ring:${target}');
      v.getPlugin('autorotate')?.stop(); v.zoom(35);
      const groundPitch = Math.atan2(group.position.y, Math.hypot(group.position.x, group.position.z));
      v.rotate({ yaw: Math.atan2(-group.position.x, group.position.z), pitch: Math.min(-10 * Math.PI / 180, groundPitch + 18 * Math.PI / 180) });
      v.needsUpdate();
    })()`);
    await sleep(150);
  };
  // A real pointer click must make a multi-stop jump, without double activation.
  if (!process.argv.includes('--calibrate') && !process.argv.includes('--pois-only') && !process.argv.includes('--junctions-only')) {
  const first = await evaluate(`({...document.querySelector('[data-exterior-jump-target]').dataset})`);
  assert(Number(first.exteriorJumpSteps) >= 1);
  await face(first.exteriorJumpTarget);
  assert.equal(await evaluate(`(() => { const b=document.querySelector('[data-exterior-jump-target]'),r=b.getBoundingClientRect();return document.elementFromPoint(r.x+r.width/2,r.y+r.height/2)?.dataset.exteriorJumpTarget;})()`), first.exteriorJumpTarget, 'Ring visual and real pointer target coincide');
  await writeFile(path.join(output, 'initial.png'), Buffer.from((await send('Page.captureScreenshot', { format: 'png' })).data, 'base64'));
  const click = await evaluate(`(() => { const b=document.querySelector('[data-exterior-jump-target]'), r=b.getBoundingClientRect(); return {x:r.x+r.width/2,y:r.y+r.height/2}; })()`);
  await send('Input.dispatchMouseEvent', { type: 'mouseMoved', ...click });
  await send('Input.dispatchMouseEvent', { type: 'mousePressed', button: 'left', clickCount: 1, ...click });
  await send('Input.dispatchMouseEvent', { type: 'mouseReleased', button: 'left', clickCount: 1, ...click });
  await waitFor(`document.querySelector('[data-exterior-jump-source="${first.exteriorJumpTarget}"]')`, 'multi-stop ring click');
  assert.equal(await evaluate(`!!document.querySelector('[data-exterior-jump-source="${first.exteriorJumpSource}"]')`), false, 'Old hit targets cleaned up');
  }

  const startFrame = Number(process.argv.find(arg => arg.startsWith('--start='))?.split('=')[1] || 0);
  const explicitFrames = process.argv.find(arg => arg.startsWith('--frames='))?.split('=')[1].split(',').map(Number);
  const frames = (explicitFrames || (process.argv.includes('--pois-only') || process.argv.includes('--junctions-only') ? [] : process.argv.includes('--all') ? source.map(n => n.frame) : [0, 1, 3, 5, 7, 9, 10, 12, 15, 18, 20, 24, 25, 27])).filter(frame => frame >= startFrame);
  const captures = [];
  for (const frame of frames) {
    await go(frame);
    const buttons = await evaluate(`Array.from(document.querySelectorAll('[data-exterior-jump-target]')).map(b => ({...b.dataset, title:b.getAttribute('title')}))`);
    assert.equal(buttons.length, frame === 0 || frame === source.length - 1 ? 1 : 2);
    for (const b of buttons) {
      assert.equal(b.title, null, 'No hover tooltip');
      await face(b.exteriorJumpTarget);
      const state = await evaluate(`(() => {
        const v=window.testViewer, g=v.renderer.scene.getObjectByName('exterior-ground-ring:${b.exteriorJumpTarget}');
        const button=document.querySelector('[data-exterior-jump-target="${b.exteriorJumpTarget}"]');
        const r=button.getBoundingClientRect();
        return { visible:g.visible&&!button.hidden, y:g.position.y, width:r.width,height:r.height,
          normalX:g.children[0].rotation.x, meshes:v.renderer.scene.children.filter(o=>o.name.startsWith('exterior-ground-ring:')).length };
      })()`);
      assert(state.visible && state.width >= 48 && state.height >= 48, 'Ground cue has a visible accessible hit target');
      assert(Math.abs(state.y - (-source[frame].z / 100 + 0.008)) < 1e-9 && state.normalX === -Math.PI/2, 'Ground height/orientation is stable');
      assert.equal(state.meshes, buttons.length, 'No stale mesh leak');
      const name = `frame-${String(frame).padStart(2, '0')}-to-${b.exteriorJumpTarget.slice(-4)}.png`;
      const screenshot = Buffer.from((await send('Page.captureScreenshot', { format: 'png' })).data, 'base64');
      await writeFile(path.join(output, name), screenshot);
      captures.push({ frame, target: b.exteriorJumpTarget, anchor: b.exteriorJumpAnchor, steps: Number(b.exteriorJumpSteps), file: name });
    }
    console.log(`Audited frame ${frame}: ${buttons.map(b=>`${b.exteriorJumpSteps} stops / anchor ${b.exteriorJumpAnchor.slice(-4)}`).join(', ')}`);
    await writeFile(path.join(output, 'progress.json'), JSON.stringify({ captures }, null, 2));
    if (process.argv.includes('--calibrate')) {
      for (const yaw of [0, 45, 90, 135, 180, 225, 270, 315]) {
        await evaluate(`window.testViewer.rotate({yaw:${yaw}*Math.PI/180,pitch:-30*Math.PI/180});window.testViewer.needsUpdate();true`);
        await sleep(120);
        await writeFile(path.join(output, `calibrate-${frame}-${yaw}.png`), Buffer.from((await send('Page.captureScreenshot', {format:'png'})).data, 'base64'));
      }
    }
  }
  if (process.argv.includes('--junctions-only')) {
    for (const [from, to] of [[3,11], [3,10], [10,3], [11,3], [2,24], [24,2]]) {
      await go(from);
      const a = source[from], b = source[to];
      const world = from === 3 && to === 11 ? Math.PI : Math.atan2(b.y - a.y, b.x - a.x);
      const yaw = world - Math.atan2(a.forward_vector.y, a.forward_vector.x);
      await evaluate(`window.testViewer.getPlugin('autorotate')?.stop();window.testViewer.rotate({yaw:${yaw},pitch:0});window.testViewer.needsUpdate();true`);
      await sleep(300);
      if (from === 3 && to === 11) await writeFile(path.join(output, 'driveway-before.png'), Buffer.from((await send('Page.captureScreenshot', {format:'png'})).data, 'base64'));
      const button = await evaluate(`(() => {const b=document.querySelector('button[aria-label="Move forward"]'),r=b.getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2,disabled:b.disabled};})()`);
      assert.equal(button.disabled, false, `Forward is enabled at road junction ${from}`);
      await send('Input.dispatchMouseEvent', {type:'mouseMoved',x:button.x,y:button.y});
      await send('Input.dispatchMouseEvent', {type:'mousePressed',x:button.x,y:button.y,button:'left',clickCount:1});
      await send('Input.dispatchMouseEvent', {type:'mouseReleased',x:button.x,y:button.y,button:'left',clickCount:1});
      await waitFor(`document.querySelector('[data-exterior-jump-source="${frameId(to)}"]') && document.querySelector('[data-flythrough-phase="idle"]')`, `road junction ${from} to ${to}`);
      if (from === 3 && to === 11) await writeFile(path.join(output, 'driveway-after.png'), Buffer.from((await send('Page.captureScreenshot', {format:'png'})).data, 'base64'));
      console.log(`PASS: real forward click ${from} -> ${to}`);
    }
  }
  if (process.argv.includes('--navigation') || process.argv.includes('--pois-only')) {
    await go(0);
    if (process.argv.includes('--navigation')) {
    for (let frame = 0; frame < source.length - 1; frame++) {
      const from = source[frame], to = source[frame + 1];
      const yaw = Math.atan2(to.y - from.y, to.x - from.x) - Math.atan2(from.forward_vector.y, from.forward_vector.x);
      await evaluate(`window.testViewer.rotate({yaw:${yaw},pitch:0});window.testViewer.needsUpdate();true`);
      await sleep(150);
      await evaluate(`document.querySelector('button[aria-label="Move forward"]').click()`);
      await waitFor(`document.querySelector('[data-exterior-jump-source="${frameId(frame + 1)}"]') && document.querySelector('[data-flythrough-phase="idle"]')`, `forward arrow ${frame} to ${frame + 1}`);
      console.log(`Arrow ${frame} -> ${frame + 1}: route-adjacent`);
    }
    }
    const pois = [['entrance',0], ['clubhouse',2], ['security',1], ['visitor-parking',23], ['basement-entry',20], ['basement-exit',22], ['play-area',15], ['court',8], ['pergola',5]];
    for (const [id, frame] of pois) {
      await evaluate(`document.querySelector('[data-aira-exterior-minimap]').click();true`);
      await waitFor(`document.querySelector('[data-aira-map-poi="${id}"]') && !document.querySelector('[data-aira-map-poi="${id}"]').disabled`, `map POI ${id}`);
      await evaluate(`document.querySelector('[data-aira-map-poi="${id}"]').click();true`);
      await waitFor(`!document.querySelector('dialog[open]') && document.querySelector('[data-exterior-jump-source="${frameId(frame)}"]') && document.querySelector('[data-flythrough-phase="idle"]')`, `POI ${id} reaches new frame ${frame}`);
      await sleep(300);
      await writeFile(path.join(output, `poi-${id}.png`), Buffer.from((await send('Page.captureScreenshot', {format:'png'})).data, 'base64'));
      console.log(`Minimap ${id}: frame ${frame}`);
    }
  }
  // Mobile uses the same actual ground plane, not a second CSS placement rule.
  await go(17);
  const mobileTarget = await evaluate(`document.querySelector('[data-exterior-jump-target]').dataset.exteriorJumpTarget`);
  await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
  await face(mobileTarget);
  const mobile = await evaluate(`(() => {const b=document.querySelector('[data-exterior-jump-target="${mobileTarget}"]'),r=b.getBoundingClientRect();return {hidden:b.hidden,width:r.width,height:r.height};})()`);
  assert(!mobile.hidden && mobile.width >= 48 && mobile.height >= 48);
  await writeFile(path.join(output, 'mobile.png'), Buffer.from((await send('Page.captureScreenshot', { format: 'png' })).data, 'base64'));
  const touch = await evaluate(`(() => {const b=document.querySelector('[data-exterior-jump-target="${mobileTarget}"]'),r=b.getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2,hit:document.elementFromPoint(r.x+r.width/2,r.y+r.height/2)?.dataset.exteriorJumpTarget};})()`);
  assert.equal(touch.hit, mobileTarget, 'Mobile ring is not covered by another control');
  await send('Input.dispatchTouchEvent', {type:'touchStart',touchPoints:[{x:touch.x,y:touch.y}]});
  await send('Input.dispatchTouchEvent', {type:'touchEnd',touchPoints:[]});
  await waitFor(`document.querySelector('[data-exterior-jump-source="${mobileTarget}"]')`, 'real mobile ring tap');
  for (const label of ['Move forward', 'Move left', 'Move right', 'Move back']) assert(await evaluate(`!!document.querySelector('button[aria-label="${label}"]')`));
  assert.deepEqual(errors, []); assert.deepEqual(failedAssets, []);
  assert(panoRequests.some(url => url.includes('/tiles/')), 'Real high-resolution CDN tiles were requested');
  assert(panoRequests.every(url => url.startsWith('https://cdn.sthyra.com/RANAV/AIRA/Panos/exterior-panos-v3/')), 'No local or old-batch pano requests');
  const audit = JSON.stringify({ captures, errors, failedAssets, mobile,
    cloudOnly: true, panoRequestCount: panoRequests.length,
    forwardArrowSteps: process.argv.includes('--navigation') ? source.length - 1 : 0,
    minimapDestinations: process.argv.includes('--navigation') || process.argv.includes('--pois-only') ? 9 : 0,
    drivewayConnections: process.argv.includes('--junctions-only') ? 6 : 0,
  }, null, 2);
  await writeFile(path.join(output, 'audit.json'), audit);
  if (process.argv.includes('--all')) await writeFile(path.join(output, 'audit-full.json'), audit);
  if (process.argv.includes('--pois-only')) await writeFile(path.join(output, 'audit-pois.json'), audit);
  if (process.argv.includes('--junctions-only')) await writeFile(path.join(output, 'audit-junctions.json'), audit);
  // Contact sheets for visual road/grass/structure placement review.
  for (let start = 0; start < captures.length; start += 12) {
    const composites = await Promise.all(captures.slice(start, start + 12).map(async (item, i) => {
      const buffer = await sharp(path.join(output, item.file)).resize(400, 267).toBuffer();
      const label = Buffer.from(`<svg width="400" height="24"><rect width="400" height="24" fill="#202823"/><text x="8" y="17" font-family="sans-serif" font-size="13" fill="white">Frame ${item.frame} → ${item.target.slice(-4)} (${item.steps} stops)</text></svg>`);
      return [{ input: buffer, left: i % 3 * 400, top: Math.floor(i / 3) * 291 }, { input: label, left: i % 3 * 400, top: Math.floor(i / 3) * 291 + 267 }];
    }));
    await sharp({ create: { width: 1200, height: 1164, channels: 3, background: '#202823' } }).composite(composites.flat()).jpeg({ quality: 86 }).toFile(path.join(output, `sheet-${start / 12 + 1}.jpg`));
  }
  console.log(`PASS: ${captures.length} ground-ring views, ${process.argv.includes('--junctions-only') ? 'six real driveway arrow clicks' : process.argv.includes('--pois-only') ? 'nine minimap destination clicks' : process.argv.includes('--calibrate') ? 'placement calibration' : 'multi-stop pointer click'}, real mobile tap, arrows, cleanup; ${output}`);
} finally { socket?.close(); chrome.kill(); }
