import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtemp, readFile, mkdir, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';

const output = 'output/masterplan-warmup';
await mkdir(output, { recursive: true });
const profile = await mkdtemp(path.join(tmpdir(), 'aira-video-warmup-'));
const chrome = spawn('C:/Program Files/Google/Chrome/Application/chrome.exe', [
  '--headless=new', '--no-first-run', '--remote-debugging-port=0', `--user-data-dir=${profile}`,
  '--enable-unsafe-swiftshader', 'about:blank',
], { windowsHide: true, stdio: 'ignore' });
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
let socket;
try {
  let port;
  for (let i = 0; i < 60; i++) {
    try { port = (await readFile(path.join(profile, 'DevToolsActivePort'), 'utf8')).split('\n')[0]; break; }
    catch { await sleep(200); }
  }
  assert(port);
  const targets = await (await fetch(`http://127.0.0.1:${port}/json`)).json();
  socket = new WebSocket(targets.find(t => t.type === 'page').webSocketDebuggerUrl);
  await new Promise(resolve => socket.addEventListener('open', resolve, { once: true }));
  let id = 0;
  const pending = new Map(), requests = [], errors = [];
  socket.addEventListener('message', event => {
    const m = JSON.parse(event.data);
    if (m.id) { pending.get(m.id)?.(m); pending.delete(m.id); }
    if (m.method === 'Runtime.exceptionThrown') errors.push(m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text);
    if (m.method === 'Network.requestWillBeSent' && /AIRA_360_.*_v4\.mp4/.test(m.params.request.url)) requests.push(m.params.request);
  });
  const send = (method, params = {}) => new Promise((resolve, reject) => {
    const current = ++id, timer = setTimeout(() => reject(Error(`Timeout ${method}`)), 30000);
    pending.set(current, m => { clearTimeout(timer); if (m.error) reject(Error(JSON.stringify(m.error))); else resolve(m.result); });
    socket.send(JSON.stringify({ id: current, method, params }));
  });
  const evaluate = async expression => {
    const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
    if (r.exceptionDetails) throw Error(r.exceptionDetails.exception?.description || 'Evaluation failed');
    return r.result.value;
  };
  const wait = async (expression, label) => {
    for (let i = 0; i < 240; i++) { if (await evaluate(`(async()=>Boolean(await (${expression})))()`)) return; await sleep(500); }
    throw Error(`Timeout ${label}: ${JSON.stringify(errors)}`);
  };
  await send('Page.enable'); await send('Runtime.enable'); await send('Network.enable');
  await send('Emulation.setFocusEmulationEnabled', { enabled: true });
  await send('Emulation.setDeviceMetricsOverride', { width: 1200, height: 800, deviceScaleFactor: 1, mobile: false });
  let override = await send('Page.addScriptToEvaluateOnNewDocument', { source: `Object.defineProperty(navigator,'connection',{configurable:true,value:{saveData:false,effectiveType:'4g',downlink:10}});` });
  await send('Page.navigate', { url: 'http://localhost:3000/' });
  await wait(`!document.querySelector('[data-home-preloader]') && document.querySelector('main[aria-hidden="false"]')`, 'home ready');
  for (let i = 0; i < 240 && !requests.length; i++) await sleep(250);
  assert(requests.length > 0, 'The homepage starts warming the current video');
  assert.equal(await evaluate(`!!document.querySelector('[data-home-preloader]')`), false);
  assert.equal(await evaluate(`document.querySelectorAll('video').length`), 1, 'Only the real homepage video, no hidden masterplan decoder');
  console.log(`Home warmup started with ${requests[0].headers.Range || requests[0].headers.range}`);
  const url = requests[0].url;
  await wait(`(async()=>{const c=await caches.open('aira-masterplan-video-v1');return !!(await c.match(${JSON.stringify(url)}));})()`, 'complete warm cache');
  const ranges = requests.map(r => r.headers.Range || r.headers.range);
  assert(ranges.length >= 1 && ranges.length <= 17, 'Ranges or a validated full-file CDN response warm the complete video');
  assert.equal(ranges[0], 'bytes=0-4194303');
  assert.equal(await evaluate(`(async()=>{const c=await caches.open('aira-masterplan-video-v1');return (await c.match(${JSON.stringify(url)})).headers.get('content-length');})()`), '67361533');
  const before = requests.length;
  await evaluate(`document.querySelector('a[href="/master-plan"]').click();true`);
  await wait(`document.querySelector('video[data-full-video-cache="ready"]')?.src.startsWith('blob:') && document.querySelector('video[data-full-video-cache="ready"]').readyState >= 2`, 'cached masterplan first frame');
  assert.equal(requests.length, before, 'Masterplan reuses the homepage cache without another CDN video request');
  console.log('Masterplan first frame decoded from the shared warm Blob without another CDN video request');
  await send('Page.removeScriptToEvaluateOnNewDocument', { identifier: override.identifier });
  override = await send('Page.addScriptToEvaluateOnNewDocument', { source: `Object.defineProperty(navigator,'connection',{configurable:true,value:{saveData:true,effectiveType:'4g',downlink:10}});` });
  await send('Storage.clearDataForOrigin', { origin: 'http://localhost:3000', storageTypes: 'cache_storage' });
  requests.length = 0;
  await send('Page.navigate', { url: 'http://localhost:3000/' });
  await wait(`!document.querySelector('[data-home-preloader]') && document.querySelector('main[aria-hidden="false"]')`, 'data-saving home ready');
  await sleep(4500);
  assert.equal(requests.length, 0, 'Save-Data blocks speculative video downloads');
  assert.deepEqual(errors, []);
  const result = { ranges, homeWarmup: true, noExtraDecoder: true, cachedMasterplanDecoded: true, noVideoRefetchOnEntry: true, saveDataRespected: true, errors };
  await writeFile(`${output}/audit.json`, JSON.stringify(result, null, 2));
  console.log(JSON.stringify(result, null, 2));
} finally { socket?.close(); chrome.kill(); }
