import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';

const output = await mkdtemp(path.join(tmpdir(), 'aira-clubhouse-pointer-'));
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
  const targets = await (await fetch(`http://127.0.0.1:${port}/json`)).json();
  socket = new WebSocket(targets.find(t => t.type === 'page').webSocketDebuggerUrl);
  await new Promise(resolve => socket.addEventListener('open', resolve, { once: true }));
  let id = 0;
  const pending = new Map(), errors = [], panoRequests = [], failedPanoResponses = [];
  socket.addEventListener('message', event => {
    const m = JSON.parse(event.data);
    if (m.id) { pending.get(m.id)?.(m); pending.delete(m.id); }
    if (m.method === 'Runtime.exceptionThrown') errors.push(m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text);
    if (m.method === 'Network.requestWillBeSent' && m.params.request.url.includes('/clubhouse-panos-v1/')) panoRequests.push(m.params.request.url);
    if (m.method === 'Network.responseReceived' && m.params.response.url.includes('/clubhouse-panos-v1/') && m.params.response.status >= 400) failedPanoResponses.push(m.params.response.url);
  });
  const send = (method, params = {}) => new Promise((resolve, reject) => {
    const requestId = ++id, timer = setTimeout(() => reject(new Error(method)), 60000);
    pending.set(requestId, m => { clearTimeout(timer); if (m.error) reject(new Error(JSON.stringify(m.error))); else resolve(m.result); });
    socket.send(JSON.stringify({ id: requestId, method, params }));
  });
  const evaluate = async expression => {
    const result = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
    if (result.exceptionDetails) throw new Error(JSON.stringify(result.exceptionDetails));
    return result.result.value;
  };
  const waitFor = async (expression, label) => {
    for (let i = 0; i < 160; i++) { if (await evaluate(expression)) return; await sleep(500); }
    throw new Error(`Timed out: ${label}; errors: ${JSON.stringify(errors)}`);
  };
  await send('Runtime.enable'); await send('Page.enable'); await send('Network.enable');
  await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
  await send('Page.navigate', { url: 'http://localhost:3000/exterior-walkthrough' });
  await waitFor(`!!document.querySelector('[data-exterior-navigation-ready="true"]') && !document.querySelector('[data-aira-exterior-preloader]')`, 'initial panorama');
  // Test-only inspection of the existing React viewer ref; no debug API is shipped.
  const captureViewer = () => evaluate(`(()=>{
    const host=document.querySelector('[data-exterior-navigation-ready]');
    let fiber=host[Object.keys(host).find(k=>k.startsWith('__reactFiber'))];
    for(;fiber;fiber=fiber.return) for(let hook=fiber.memoizedState;hook;hook=hook.next) {
      const value=hook.memoizedState?.current;
      if(value?.renderer && value?.getPosition) { window.testViewer=value; return true; }
    }
    throw new Error('Viewer ref not found');
  })()`);
  await captureViewer();
  await evaluate(`window.testViewer.getPlugin('autorotate').stop(); true`);
  assert.equal(await evaluate(`document.querySelectorAll('[data-clubhouse-entrance]').length`), 0);
  for(const [scene,yaw,pitch] of [[4,33.7845,-4.5758],[5,71.5325,-5.257],[48,147.8711,-6.2741],[49,-166.0866,-9.3088]]) {
    await evaluate(`document.querySelector('[data-pano-node="Exterior_PANO_Spline_F${String(scene-1).padStart(4,'0')}"]').click()`);
    await waitFor(`!!document.querySelector('[data-clubhouse-entrance="Exterior_PANO_Spline_F${String(scene-1).padStart(4,'0')}"]')`, `scene ${scene} marker`);
    await evaluate(`window.testViewer.getPlugin('autorotate').stop(); window.testViewer.rotate({yaw:${yaw}*Math.PI/180,pitch:${pitch}*Math.PI/180}); true`);
    await sleep(1800);
    assert.equal(await evaluate(`document.querySelectorAll('[data-clubhouse-entrance]').length`), 1);
    assert.equal(await evaluate(`document.querySelector('[data-clubhouse-entrance]').getAttribute('href')`), '/clubhouse-walkthrough');
    const rotation = await evaluate(`window.testViewer.renderer.scene.getObjectByName('rotating-clubhouse-arrow').rotation.y`);
    await sleep(300);
    assert.notEqual(await evaluate(`window.testViewer.renderer.scene.getObjectByName('rotating-clubhouse-arrow').rotation.y`), rotation, 'Arrow rotates');
    await writeFile(path.join(output,`scene-${scene}.png`), Buffer.from((await send('Page.captureScreenshot',{format:'png'})).data,'base64'));
    await send('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'reduce'}]});
    await sleep(150);
    assert.equal(await evaluate(`window.testViewer.renderer.scene.getObjectByName('rotating-clubhouse-arrow').rotation.y`), 0);
    await send('Emulation.setEmulatedMedia',{features:[]});
    await evaluate(`window.testViewer.getPlugin('autorotate').stop(); window.testViewer.rotate({yaw:(${yaw}+180)*Math.PI/180,pitch:0}); true`);
    await sleep(150);
    const offscreenRotation = await evaluate(`window.testViewer.renderer.scene.getObjectByName('rotating-clubhouse-arrow').rotation.y`);
    await sleep(150);
    assert.equal(await evaluate(`window.testViewer.renderer.scene.getObjectByName('rotating-clubhouse-arrow').rotation.y`), offscreenRotation, 'Off-screen arrow does not animate');
    console.log('PASS scene',scene);
  }
  await evaluate(`document.querySelector('[data-pano-node="Exterior_PANO_Spline_F0049"]').click()`);
  await waitFor(`!document.querySelector('[data-clubhouse-entrance]')`, 'marker cleanup');
  assert.equal(await evaluate(`!!window.testViewer.renderer.scene.getObjectByName('aira-clubhouse-entrance')`), false);
  await waitFor(`document.querySelector('[data-exterior-pano-devtool]').innerText.includes('exterior panos.00049') && document.querySelector('[data-flythrough-phase]').dataset.flythroughPhase==='idle'`, 'scene 50 settled');
  await evaluate(`document.querySelector('[data-pano-node="Exterior_PANO_Spline_F0048"]').click()`);
  await waitFor(`!!document.querySelector('[data-clubhouse-entrance]')`, 'clickable entrance');
  await evaluate(`window.testViewer.getPlugin('autorotate').stop(); window.testViewer.rotate({yaw:-166.0866*Math.PI/180,pitch:-9.3088*Math.PI/180}); true`);
  await sleep(300);
  const entrance = await evaluate(`(()=>{const r=document.querySelector('[data-clubhouse-entrance]').getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2};})()`);
  await evaluate(`window.preloaderFlashes=0; window.handoffCovers=0; window.handoffObserver=new MutationObserver(records=>{
    for(const record of records) for(const node of record.addedNodes) if(node instanceof Element) {
      if(node.matches('[data-aira-exterior-preloader]') || node.querySelector('[data-aira-exterior-preloader]')) window.preloaderFlashes++;
      if(node.matches('[data-walkthrough-handoff]')) window.handoffCovers++;
    }
  }); window.handoffObserver.observe(document.body,{childList:true,subtree:true}); true`);
  await send('Input.dispatchMouseEvent',{type:'mouseMoved',...entrance});
  await send('Input.dispatchMouseEvent',{type:'mousePressed',button:'left',clickCount:1,...entrance});
  await send('Input.dispatchMouseEvent',{type:'mouseReleased',button:'left',clickCount:1,...entrance});
  await waitFor(`location.pathname==='/clubhouse-walkthrough' && !!document.querySelector('[data-exterior-navigation-ready="true"]') && !document.querySelector('[data-aira-exterior-preloader]')`, 'clubhouse entry');
  await captureViewer();
  assert.equal(await evaluate(`!!document.querySelector('[data-site-navigation]')`), false, 'Clubhouse uses the top nav');
  assert.equal(await evaluate(`getComputedStyle(document.querySelector('#site-navigation')).visibility`), 'visible');
  assert(await evaluate(`document.querySelector('[data-exterior-pano-devtool]').innerText.includes('CLUBHOUSE PANO.00001')`));
  assert.equal(await evaluate(`document.querySelectorAll('[data-pano-node="CLUBHOUSE_PANO_01_F0000"]').length`), 0, 'Removed pano is absent from every scene list');
  assert.equal(await evaluate(`new Set([...document.querySelectorAll('[data-pano-node]')].map(element=>element.dataset.panoNode)).size`), 50, 'Exactly 50 navigable clubhouse scenes');
  const arrivalView = await evaluate(`window.testViewer.getPosition()`);
  assert(Math.abs(arrivalView.yaw * 180 / Math.PI - 17.9671) < 0.01, 'Requested clubhouse starting yaw');
  assert(Math.abs(arrivalView.pitch * 180 / Math.PI + 9.6122) < 0.01, 'Requested clubhouse starting pitch');
  await sleep(1000);
  assert(!panoRequests.some(url => /CLUBHOUSE(?:%20| )PANO\.00000\/(?:meta.json|tiles\/)/.test(url)), 'Frame 0 is excluded from startup and neighbor preloading');
  assert.equal(await evaluate('window.preloaderFlashes'), 0, 'No brand loading screen when entering clubhouse');
  assert.equal(await evaluate('window.handoffCovers'), 1, 'Previous pano covers route preparation');
  assert.equal(await evaluate(`!!document.querySelector('[data-walkthrough-handoff]')`), false, 'Cover fades out after arrival');
  await writeFile(path.join(output,'clubhouse-entry.png'), Buffer.from((await send('Page.captureScreenshot',{format:'png'})).data,'base64'));
  for(const [scene,yaw,pitch] of [[2,-178.795,-4.9518],[3,-120.6499,-8.0813],[5,64.5418,-15.1334],[17,171.7998,-12.4202],[18,177.0533,-12.2799]]) {
    await evaluate(`document.querySelector('[data-pano-node="CLUBHOUSE_PANO_01_F${String(scene-1).padStart(4,'0')}"]').click()`);
    await waitFor(`!!document.querySelector('[data-clubhouse-entrance="CLUBHOUSE_PANO_01_F${String(scene-1).padStart(4,'0')}"]')`, `exit in scene ${scene}`);
    await evaluate(`window.testViewer.getPlugin('autorotate').stop(); window.testViewer.rotate({yaw:${yaw}*Math.PI/180,pitch:${pitch}*Math.PI/180}); true`);
    await sleep(600);
    assert(await evaluate(`(()=>{const a=document.querySelector('[data-clubhouse-entrance]');const r=a.getBoundingClientRect();return a.getAttribute('href')==='/exterior-walkthrough'&&getComputedStyle(a).display!=='none'&&r.width>=44&&r.height>=44;})()`),'Visible accessible return arrow');
    await writeFile(path.join(output,`clubhouse-exit-${scene}.png`), Buffer.from((await send('Page.captureScreenshot',{format:'png'})).data,'base64'));
    console.log('PASS clubhouse exit',scene);
  }
  await evaluate(`document.querySelector('[data-clubhouse-entrance]').click()`);
  await waitFor(`location.pathname==='/exterior-walkthrough' && !!document.querySelector('[data-exterior-navigation-ready="true"]') && !document.querySelector('[data-walkthrough-handoff]')`, 'exit pointer return');
  assert(await evaluate(`document.querySelector('[data-exterior-pano-devtool]').innerText.includes('exterior panos.00048')`), 'Return restores exterior origin');
  assert.equal(await evaluate('window.preloaderFlashes'), 0, 'No loader in either direction');
  await waitFor(`!!document.querySelector('[data-clubhouse-entrance]')`, 're-entry pointer');
  await evaluate(`document.querySelector('[data-clubhouse-entrance]').click()`);
  await waitFor(`location.pathname==='/clubhouse-walkthrough' && !!document.querySelector('[data-exterior-navigation-ready="true"]') && !document.querySelector('[data-walkthrough-handoff]')`, 're-entry');
  await evaluate(`document.querySelector('button[aria-label="Next pano"]').click()`);
  await waitFor(`document.querySelector('[data-exterior-pano-devtool]').innerText.includes('CLUBHOUSE PANO.00002')`, 'next clubhouse pano');
  await evaluate(`Array.from(document.querySelectorAll('button')).find(b=>b.innerText.trim()==='Scene 51').click()`);
  await waitFor(`document.querySelector('[data-exterior-pano-devtool]').innerText.includes('CLUBHOUSE PANO.00050')`, 'last clubhouse pano');
  await send('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:true});
  await sleep(700);
  assert(await evaluate(`document.documentElement.scrollWidth<=innerWidth`), 'Clubhouse fits mobile');
  await writeFile(path.join(output,'clubhouse-mobile.png'), Buffer.from((await send('Page.captureScreenshot',{format:'png'})).data,'base64'));
  await evaluate(`document.querySelector('#site-navigation a[href="/exterior-walkthrough"]').click()`);
  await waitFor(`location.pathname==='/exterior-walkthrough' && !!document.querySelector('[data-exterior-navigation-ready="true"]')`, 'return to exterior');
  assert.equal(await evaluate('window.preloaderFlashes'), 0, 'Top-nav transition also skips loading screen');
  assert.deepEqual(errors, []);
  assert(panoRequests.length > 0, 'Clubhouse panoramas requested');
  assert(panoRequests.every(url => url.startsWith('https://cdn.sthyra.com/RANAV/AIRA/Panos/clubhouse-panos-v1/')), 'Cloudflare-only clubhouse assets');
  for (const part of ['/meta.json', '/preview.jpg', '/tiles/']) assert(panoRequests.some(url => url.includes(part)), `CDN ${part} loaded`);
  assert.deepEqual(failedPanoResponses, [], 'No failed clubhouse CDN responses');
  assert(!panoRequests.some(url => /CLUBHOUSE(?:%20| )PANO\.00000\//.test(url)), 'Removed pano is never requested, including thumbnails');
  console.log(JSON.stringify({ status:'PASS', screenshots:output }));
} finally { socket?.close(); chrome.kill(); }
