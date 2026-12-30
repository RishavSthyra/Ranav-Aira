// Real CDN panorama/navigation audit, using an isolated hidden browser profile.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtemp, mkdir, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import sharp from 'sharp';

const output = path.resolve('output/clubhouse-room-rings/browser');
await mkdir(output, { recursive: true });
const profile = await mkdtemp(path.join(tmpdir(), 'aira-clubhouse-rings-'));
const chrome = spawn('C:/Program Files/Google/Chrome/Application/chrome.exe', [
  '--headless=new', '--no-first-run', '--disable-gpu', '--window-size=1280,800',
  '--disable-features=CalculateNativeWinOcclusion', '--disable-backgrounding-occluded-windows',
  '--disable-renderer-backgrounding', '--enable-unsafe-swiftshader',
  '--remote-debugging-port=0', `--user-data-dir=${profile}`, 'about:blank',
], { windowsHide: true, stdio: 'ignore' });
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
let socket;
try {
  let port;
  for (let i = 0; i < 80; i++) {
    try { port = (await readFile(path.join(profile, 'DevToolsActivePort'), 'utf8')).split('\n')[0]; break; }
    catch { await sleep(200); }
  }
  assert(port, 'Chrome started');
  const targets = await (await fetch(`http://127.0.0.1:${port}/json`)).json();
  socket = new WebSocket(targets.find(t => t.type === 'page').webSocketDebuggerUrl);
  await new Promise(resolve => socket.addEventListener('open', resolve, { once: true }));
  let sequence = 0;
  const pending = new Map(), errors = [], failedAssets = [], requests = [], captures = [];
  socket.addEventListener('message', event => {
    const m = JSON.parse(event.data);
    if (m.id) { pending.get(m.id)?.(m); pending.delete(m.id); }
    if (m.method === 'Runtime.exceptionThrown') errors.push(m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text);
    if (m.method === 'Network.requestWillBeSent' && /clubhouse-panos-v\d\//.test(m.params.request.url)) requests.push(m.params.request.url);
    if (m.method === 'Network.responseReceived' && /clubhouse-panos-v\d\//.test(m.params.response.url) && m.params.response.status >= 400) failedAssets.push(m.params.response.url);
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
    for (let i = 0; i < 180; i++) { if (await evaluate(`Boolean(${expression})`)) return; await sleep(350); }
    throw new Error(`Timed out: ${label}; errors=${JSON.stringify(errors)}`);
  };
  await send('Runtime.enable'); await send('Page.enable'); await send('Network.enable');
  await send('Network.setBlockedURLs', { urls: ['http://localhost:3000/clubhouse-panos-*'] });
  await send('Emulation.setFocusEmulationEnabled', { enabled: true });
  await send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 800, deviceScaleFactor: 1, mobile: false });
  await send('Page.navigate', { url: 'http://localhost:3000/clubhouse-walkthrough' });
  await waitFor(`document.querySelector('[data-exterior-jump-hotspots]') && !document.querySelector('[data-aira-exterior-preloader]')`, 'clubhouse room rings ready');
  await evaluate(`(() => {
    const host = document.querySelector('[data-exterior-navigation-ready]');
    for (let fiber = host[Object.keys(host).find(k => k.startsWith('__reactFiber'))]; fiber; fiber = fiber.return)
      for (let hook = fiber.memoizedState; hook; hook = hook.next) {
        const viewer = hook.memoizedState?.current;
        if (viewer?.renderer && viewer?.getPosition) { window.testViewer = viewer; return; }
      }
    throw new Error('Viewer ref not found');
  })()`);
  const id = frame => `CLUBHOUSE_PANO_01_F${String(frame).padStart(4, '0')}`;
  const go = async frame => {
    await evaluate(`document.querySelector('[data-pano-node="${id(frame)}"]').click()`);
    await waitFor(`document.querySelector('[data-exterior-jump-source="${id(frame)}"]') && document.querySelector('[data-flythrough-phase="idle"]')`, `scene ${frame}`);
    await sleep(200);
  };
  const face = async target => {
    await evaluate(`(() => {
      const v = window.testViewer, g = v.renderer.scene.getObjectByName('exterior-ground-ring:${target}');
      v.zoom(0);
      v.rotate({ yaw: Math.atan2(-g.position.x, g.position.z), pitch: Math.max(-.65, Math.atan2(g.position.y, Math.hypot(g.position.x,g.position.z)) + .30) });
      v.needsUpdate();
    })()`);
    await sleep(160);
  };
  const clickRing = async target => {
    await face(target);
    const point = await evaluate(`(() => {
      const b = document.querySelector('[data-exterior-jump-target="${target}"]'), r = b.getBoundingClientRect();
      if (b.hidden || document.elementFromPoint(r.x+r.width/2,r.y+r.height/2) !== b) throw new Error('Ring not hittable');
      return {x:r.x+r.width/2, y:r.y+r.height/2};
    })()`);
    await send('Input.dispatchMouseEvent', {type:'mousePressed',button:'left',clickCount:1,...point});
    await send('Input.dispatchMouseEvent', {type:'mouseReleased',button:'left',clickCount:1,...point});
    await waitFor(`document.querySelector('[data-exterior-jump-source="${target}"]') && document.querySelector('[data-flythrough-phase="idle"]')`, `ring click to ${target}`);
  };
  for (let frame = 1; frame <= 14; frame++) {
    await go(frame);
    const buttons = await evaluate(`Array.from(document.querySelectorAll('[data-exterior-jump-target]')).map(b => ({target:b.dataset.exteriorJumpTarget,label:b.getAttribute('aria-label'),title:b.getAttribute('title')}))`);
    assert(buttons.length >= 1 && buttons.length <= 4);
    for (const b of buttons) {
      assert.equal(b.title, null);
      assert(!b.label.includes('metres'), 'Room label does not claim a scene-export distance');
      await face(b.target);
      const state = await evaluate(`(() => {
        const g=window.testViewer.renderer.scene.getObjectByName('exterior-ground-ring:${b.target}');
        const b=document.querySelector('[data-exterior-jump-target="${b.target}"]'),r=b.getBoundingClientRect();
        return {y:g.position.y,visible:g.visible,hidden:b.hidden,hit:document.elementFromPoint(r.x+r.width/2,r.y+r.height/2)===b,
          layers:document.querySelectorAll('[data-exterior-jump-hotspots]').length,
          rings:window.testViewer.renderer.scene.children.filter(c=>c.name.startsWith('exterior-ground-ring:')).length};
      })()`);
      assert(state.y < -1.6 && state.y > -1.7);
      assert(state.visible && !state.hidden && state.hit, `${frame} -> ${b.target}: ring and hit target coincide`);
      assert.equal(state.layers, 1, 'Old marker layer cleaned up');
      assert.equal(state.rings, buttons.length, 'No orphaned meshes');
      const file = `${frame}-to-${Number(b.target.slice(-4))}.png`;
      await writeFile(path.join(output, file), Buffer.from((await send('Page.captureScreenshot', {format:'png',fromSurface:true})).data, 'base64'));
      captures.push({frame,target:b.target,label:b.label,file});
      if (process.argv.includes('--all-clicks')) {
        await clickRing(b.target);
        await go(frame);
      }
    }
    // Exercise a real click from every pano, not just programmatic scene picking.
    await clickRing(buttons[0].target);
    console.log(`Checked clubhouse ${frame}: ${buttons.length} room ring(s), real click passed`);
  }
  // Every independent arrival choice works, including the non-sequential hall/kids jumps.
  for (const target of [2,3,10,5]) { await go(1); await clickRing(id(target)); }
  await go(4);
  await send('Emulation.setDeviceMetricsOverride', {width:390,height:844,deviceScaleFactor:1,mobile:true});
  await send('Emulation.setTouchEmulationEnabled',{enabled:true});
  await face(id(5));
  const tap = await evaluate(`(() => {const r=document.querySelector('[data-exterior-jump-target="${id(5)}"]').getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2};})()`);
  await send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[tap]});
  await send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
  await waitFor(`document.querySelector('[data-exterior-jump-source="${id(5)}"]')`, 'mobile room ring tap');
  assert(await evaluate(`document.documentElement.scrollWidth<=innerWidth`));
  assert.equal(await evaluate(`document.querySelectorAll('button[aria-label^="Go forward"],button[aria-label="Move forward"]').length > 0`), true, 'Existing arrow controls retained');
  assert.deepEqual(errors, []);
  assert.deepEqual(failedAssets, []);
  assert(requests.length > 0);
  assert(requests.every(url=>url.startsWith('https://cdn.sthyra.com/RANAV/AIRA/Panos/clubhouse-panos-v2/')));
  for (let start=0;start<captures.length;start+=6) {
    const group=captures.slice(start,start+6);
    const tiles=await Promise.all(group.map(async(c,i)=>({
      input:await sharp(path.join(output,c.file)).resize(640,400).extend({top:28,bottom:0,left:0,right:0,background:'#111'})
        .composite([{input:Buffer.from(`<svg width="640" height="28"><text x="8" y="20" font-size="17" fill="white">${c.frame} → ${Number(c.target.slice(-4))}: ${c.label.replace(/&/g,'&amp;')}</text></svg>`),top:0,left:0}]).toBuffer(),
      left:(i%2)*640,top:Math.floor(i/2)*428,
    })));
    await sharp({create:{width:1280,height:Math.ceil(group.length/2)*428,channels:3,background:'#111'}}).composite(tiles).jpeg({quality:88}).toFile(path.join(output,`review-${Math.floor(start/6)+1}.jpg`));
  }
  const report={status:'PASS',scenes:14,rings:captures.length,
    realRoomClicks:18 + (process.argv.includes('--all-clicks') ? captures.length : 0),
    mobileTap:true,errors,failedAssets,captures};
  await writeFile(path.join(output,'audit.json'),JSON.stringify(report,null,2));
  console.log(JSON.stringify({...report,captures:undefined}));
} finally { socket?.close(); chrome.kill(); }
