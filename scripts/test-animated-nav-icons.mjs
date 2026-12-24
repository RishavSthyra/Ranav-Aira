import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';

const output = await mkdtemp(path.join(tmpdir(), 'aira-nav-motion-'));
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
  const pending = new Map(), errors = [];
  socket.addEventListener('message', event => {
    const message = JSON.parse(event.data);
    if (message.id) { pending.get(message.id)?.(message); pending.delete(message.id); }
    if (message.method === 'Runtime.exceptionThrown') errors.push(message.params.exceptionDetails.exception?.description || message.params.exceptionDetails.text);
  });
  const send = (method, params = {}) => new Promise((resolve, reject) => {
    const requestId = ++id;
    const timer = setTimeout(() => reject(new Error(`CDP timeout: ${method}`)), 30000);
    pending.set(requestId, message => {
      clearTimeout(timer);
      if (message.error) reject(new Error(JSON.stringify(message.error))); else resolve(message.result);
    });
    socket.send(JSON.stringify({ id: requestId, method, params }));
  });
  const evaluate = async expression => {
    const result = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
    if (result.exceptionDetails) throw new Error(result.exceptionDetails.exception?.description || 'Evaluation failed');
    return result.result.value;
  };
  const wait = async (expression, label, attempts = 160) => {
    for (let i = 0; i < attempts; i++) { if (await evaluate(expression)) return; await sleep(100); }
    throw new Error(`Timed out: ${label}; ${errors.join('\n')}`);
  };
  const icons = `#site-navigation [data-animated-nav-icon]`;
  const select = href => `document.querySelector('[data-animated-nav-icon="${href}"]')`;
  const snapshot = href => `JSON.stringify([...${select(href)}.children].map(p=>({style:p.getAttribute('style'),dash:p.getAttribute('stroke-dashoffset'),opacity:p.getAttribute('opacity')})))`;
  await send('Runtime.enable'); await send('Page.enable');
  await send('Emulation.setFocusEmulationEnabled', { enabled: true });
  await send('Emulation.setDeviceMetricsOverride', { width: 1366, height: 768, deviceScaleFactor: 1, mobile: false });
  await send('Page.navigate', { url: 'http://localhost:3000/' });
  await wait(`!!document.querySelector('main[aria-hidden="false"]') && document.querySelectorAll('${icons}').length===6`, 'home icons', 900);
  const routes = await evaluate(`[...document.querySelectorAll('${icons}')].map(i=>i.dataset.animatedNavIcon)`);
  assert.equal(new Set(routes).size, 6);
  assert(await evaluate(`[...document.querySelectorAll('${icons}')].every(i=>i.dataset.motionState==='resting' && i.getAttribute('aria-hidden')==='true' && i.getAttribute('focusable')==='false')`));
  for (const href of routes) {
    await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 700, y: 100 });
    const before = await evaluate(snapshot(href));
    const point = await evaluate(`(()=>{const r=${select(href)}.closest('a').getBoundingClientRect();return {x:r.left+3,y:r.top+r.height/2};})()`);
    await send('Input.dispatchMouseEvent', { type: 'mouseMoved', ...point });
    await wait(`${select(href)}.dataset.motionState==='drawing'`, `hover ${href}`, 20);
    await sleep(100);
    assert.notEqual(await evaluate(snapshot(href)), before, `SVG geometry actually animates: ${href}`);
    await wait(`${select(href)}.dataset.motionState==='resting'`, `settle ${href}`, 25);
    await sleep(250);
    assert.equal(await evaluate(`${select(href)}.dataset.motionState`), 'resting', 'No looping while hovered');
    await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 700, y: 100 });
    await evaluate(`${select(href)}.closest('a').focus()`);
    await wait(`${select(href)}.dataset.motionState==='drawing'`, `keyboard focus ${href}`, 20);
    await wait(`${select(href)}.dataset.motionState==='resting'`, `focus settle ${href}`, 25);
    await evaluate(`document.activeElement.blur()`);
  }
  await writeFile(path.join(output, 'desktop.png'), Buffer.from((await send('Page.captureScreenshot', { format: 'png' })).data, 'base64'));
  await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
  await evaluate(`${select('/amenities')}.closest('a').dispatchEvent(new PointerEvent('pointerdown',{pointerType:'touch',bubbles:true}))`);
  await wait(`${select('/amenities')}.dataset.motionState==='drawing'`, 'touch animation');
  await wait(`${select('/amenities')}.dataset.motionState==='resting'`, 'touch settled');
  await send('Emulation.setDeviceMetricsOverride', { width: 1366, height: 768, deviceScaleFactor: 1, mobile: false });
  await evaluate(`${select('/project-overview')}.closest('a').click()`);
  await wait(`location.pathname==='/project-overview' && !!document.querySelector('[data-top-navigation]') && document.querySelectorAll('${icons}').length===6`, 'top nav', 900);
  await evaluate(`${select('/amenities')}.closest('a').focus()`);
  await wait(`${select('/amenities')}.dataset.motionState==='drawing'`, 'top nav keyboard');
  await wait(`${select('/amenities')}.dataset.motionState==='resting'`, 'top nav settled');
  await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
  await send('Page.navigate', { url: 'http://localhost:3000/' });
  await wait(`!!document.querySelector('main[aria-hidden="false"]') && document.querySelectorAll('${icons}').length===6`, 'reduced motion', 900);
  for (const href of routes) {
    const before = await evaluate(snapshot(href));
    await evaluate(`${select(href)}.closest('a').focus(); ${select(href)}.closest('a').dispatchEvent(new MouseEvent('mouseenter'))`);
    await sleep(180);
    assert.equal(await evaluate(snapshot(href)), before, `Reduced motion remains static: ${href}`);
    assert.equal(await evaluate(`${select(href)}.dataset.motionState`), 'resting');
  }
  assert.deepEqual(errors.filter(e => !e.startsWith('AbortError:')), []);
  console.log('PASS: all six animated icons, whole-link hover, keyboard focus, one-shot settling, touch, top navigation, reduced motion. Screenshots:', output);
} finally { socket?.close(); chrome.kill(); }
