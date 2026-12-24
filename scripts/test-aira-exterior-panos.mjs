import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';

const output = await mkdtemp(path.join(tmpdir(), 'aira-exterior-panos-'));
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
    if (message.method === 'Runtime.exceptionThrown') errors.push(message.params.exceptionDetails.exception?.description || message.params.exceptionDetails.text);
  });
  const send = (method, params = {}) => new Promise((resolve, reject) => {
    const requestId = ++id;
    const timer = setTimeout(() => reject(new Error(`CDP timeout: ${method}`)), method === 'Page.navigate' ? 120000 : 30000);
    pending.set(requestId, message => {
      clearTimeout(timer);
      if (message.error) reject(new Error(JSON.stringify(message.error)));
      else resolve(message.result);
    });
    socket.send(JSON.stringify({ id: requestId, method, params }));
  });
  const evaluate = async expression => {
    const result = await send('Runtime.evaluate', {expression, returnByValue:true, awaitPromise:true});
    if (result.exceptionDetails) throw new Error(result.exceptionDetails.exception?.description || 'Evaluation failed');
    return result.result.value;
  };
  await send('Runtime.enable');
  await send('Page.enable');
  await send('Page.bringToFront');
  await send('Emulation.setFocusEmulationEnabled', {enabled:true});
  await send('Emulation.setDeviceMetricsOverride', {width:1366,height:768,deviceScaleFactor:1,mobile:false});
  const requests = [];
  const failedAssets = [];
  socket.addEventListener('message', event => {
    const message = JSON.parse(event.data);
    if (message.method === 'Network.requestWillBeSent') {
      const url = decodeURIComponent(message.params.request.url);
      if (/exterior-pano|exterior-masterplan/.test(url)) requests.push(url);
    }
    if (message.method === 'Network.responseReceived') {
      const {url,status} = message.params.response;
      if (/exterior-pano/.test(url) && status >= 400) failedAssets.push({url,status});
    }
  });
  await send('Network.enable');
  if (process.env.TEST_EXTERIOR_PERF) {
    await send('Page.addScriptToEvaluateOnNewDocument', {source: `
      window.__panoDraws = 0;
      for (const context of [WebGLRenderingContext, WebGL2RenderingContext]) {
        for (const name of ['drawArrays', 'drawElements']) {
          const original = context.prototype[name];
          context.prototype[name] = function (...args) {
            window.__panoDraws++;
            return original.apply(this, args);
          };
        }
      }
    `});
  }
  const waitFor = async (expression, label) => {
    for (let i=0;i<180;i++) {
      if (await evaluate(expression)) return;
      await sleep(500);
    }
    throw new Error('Timed out: ' + label + '\n' + await evaluate('document.body.innerText.slice(-5000)'));
  };
  const pausedMetadata = [];
  if (process.env.TEST_EXTERIOR_LOADER) {
    socket.addEventListener('message', event => {
      const message = JSON.parse(event.data);
      if (message.method === 'Fetch.requestPaused') pausedMetadata.push(message.params.requestId);
    });
    await send('Fetch.enable', {patterns:[{urlPattern:'https://cdn.sthyra.com/RANAV/AIRA/Panos/exterior-panos-v1/*/meta.json',requestStage:'Request'}]});
  }
  await send('Page.navigate', {url:'http://localhost:3000/exterior-walkthrough'});
  if (process.env.TEST_EXTERIOR_LOADER) {
    await waitFor(`document.querySelector('[data-aira-exterior-preloader] video')?.readyState >= 2`, 'AIRA loader video');
    await sleep(700);
    for (const [width,height] of [[1366,768],[390,844]]) {
      await send('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1,mobile:width < 600});
      await sleep(300);
      assert(await evaluate(`(() => {
        const loader = document.querySelector('[data-aira-exterior-preloader]');
        const logo = loader.querySelector('video');
        const flowers = loader.querySelectorAll('[aria-hidden="true"] span');
        const r = logo.getBoundingClientRect();
        const expectedWidth = innerWidth < 600 ? Math.min(innerWidth * .32, innerHeight * .155) : Math.min(innerWidth * .19, innerHeight * .275, 280);
        return logo.videoWidth > 0 && logo.src.includes('aira-logo-reveal-premium-v5.mp4')
          && logo.muted && logo.autoplay && logo.playsInline
          && flowers.length === 2
          && getComputedStyle(flowers[0]).backgroundImage.includes('flowerUI.png')
          && getComputedStyle(flowers[1]).backgroundImage.includes('aira-magnolia-sketch.webp')
          && Math.abs(flowers[0].getBoundingClientRect().width - expectedWidth) < 1
          && loader.querySelector('[role="progressbar"]') === null && loader.innerText.trim() === ''
          && Math.abs(r.top + r.height / 2 - innerHeight / 2) < 1
          && r.left > 0 && r.right < innerWidth && document.documentElement.scrollWidth <= innerWidth
          && !document.querySelector('[data-tula-brand-preloader]');
      })()`), 'Centered logo video only, two distinct flowers, half-size top-right flower, responsive layout');
      await writeFile(path.join(output, 'aira-loader-' + width + '.png'),Buffer.from((await send('Page.captureScreenshot',{format:'png'})).data,'base64'));
    }
    await send('Emulation.setDeviceMetricsOverride',{width:1366,height:768,deviceScaleFactor:1,mobile:false});
    for (const requestId of pausedMetadata) await send('Fetch.continueRequest',{requestId});
    await send('Fetch.disable');
  }
  const counter = number => `document.querySelector('[data-exterior-pano-node]')?.dataset.exteriorPanoNode === 'Exterior_PANO_Spline_F${String(number - 1).padStart(4, '0')}'`;
  await waitFor(`!!document.querySelector('.psv-canvas-container canvas') && ${counter(1)}`, 'initial AIRA panorama');
  await sleep(1800);
  await waitFor(`!document.querySelector('[data-aira-exterior-preloader]')`, 'Loader leaves when panorama and logo are ready');
  assert(await evaluate(`!document.querySelector('[data-exterior-pano-devtool]')`), 'Pano debug screen is not displayed');
  assert.equal(await evaluate(`document.querySelectorAll('button[aria-label="Expand minimap"]').length`), 0, 'Uncalibrated old minimap is not displayed');
  assert(await evaluate(`!!document.querySelector('link[rel="preload"][href^="https://cdn.sthyra.com/RANAV/AIRA/Panos/exterior-panos-v1/"]')`), 'Initial preview preload uses Cloudflare V1');
  assert(requests.some(url=>decodeURI(url).startsWith('https://cdn.sthyra.com/RANAV/AIRA/Panos/exterior-panos-v1/exterior panos.00000/tiles/')), 'Initial full-resolution tiles load from Cloudflare');
  if (process.env.TEST_EXTERIOR_PERF) {
    await sleep(2000);
    await evaluate(`(() => {
      window.__panoSample = {frames: [], longTasks: 0, start: performance.now(), draws: window.__panoDraws};
      const sample = window.__panoSample;
      const tasks = new PerformanceObserver(list => sample.longTasks += list.getEntries().length);
      tasks.observe({type:'longtask'});
      let last = performance.now();
      const tick = now => { sample.frames.push(now - last); last = now; sample.frame = requestAnimationFrame(tick); };
      sample.frame = requestAnimationFrame(tick);
      sample.stop = () => { cancelAnimationFrame(sample.frame); tasks.disconnect(); };
    })()`);
    await send('Input.dispatchMouseEvent', {type:'mousePressed',x:650,y:220,button:'left',buttons:1,clickCount:1});
    for (let step=0; step<48; step++) {
      await send('Input.dispatchMouseEvent', {type:'mouseMoved',x:650 + Math.sin(step / 8) * 320,y:220,buttons:1});
      await sleep(60);
    }
    await send('Input.dispatchMouseEvent', {type:'mouseReleased',x:550,y:220,button:'left',buttons:0,clickCount:1});
    const metrics = await evaluate(`(() => {
      const s = window.__panoSample; s.stop();
      const sorted = [...s.frames].sort((a,b)=>a-b);
      return {elapsedMs:Math.round(performance.now()-s.start),frames:s.frames.length,
        medianFrameMs:sorted[Math.floor(sorted.length*.5)],p95FrameMs:sorted[Math.floor(sorted.length*.95)],
        drawCalls:window.__panoDraws-s.draws,longTasks:s.longTasks};
    })()`);
    console.log(JSON.stringify({status:'PERF',metrics,errors},null,2));
    if (process.env.TEST_EXTERIOR_PERF === 'only') process.exitCode = errors.length ? 1 : 0;
    if (process.env.TEST_EXTERIOR_PERF === 'only') { socket.close(); chrome.kill(); process.exit(process.exitCode); }
  }
  await evaluate(`document.querySelector('button[aria-label="Next pano"]').click()`);
  await waitFor(counter(2), 'next scene');
  await waitFor(`!document.querySelector('button[aria-label="Next pano"]').disabled`, 'transition complete');
  await evaluate(`document.querySelector('button[aria-label="Go back to previous pano"]').click()`);
  await waitFor(counter(1), 'back to first scene');
  await waitFor(`!document.querySelector('button[aria-label="Next pano"]').disabled`, 'back transition complete');
  await evaluate(`document.querySelector('button[aria-label="Open amenities menu"]').click()`);
  await sleep(400);
  await evaluate(`document.querySelector('[data-pano-node="Exterior_PANO_Spline_F0050"]').click()`);
  await waitFor(counter(51), 'last supplied scene');
  await waitFor(`!document.querySelector('button[aria-label="Next pano"]').disabled`, 'last scene transition complete');
  await sleep(800);
  assert(requests.some(url=>decodeURI(url).startsWith('https://cdn.sthyra.com/RANAV/AIRA/Panos/exterior-panos-v1/exterior panos.00050/tiles/')), 'Final frame tiles load from Cloudflare');
  await writeFile(path.join(output,'aira-exterior-last-scene.png'),Buffer.from((await send('Page.captureScreenshot',{format:'png'})).data,'base64'));
  await evaluate(`document.querySelector('button[aria-label="Next pano"]').click()`);
  await waitFor(counter(1), 'trail loops from last to first without missing frames');
  assert(requests.filter(url=>url.includes('exterior-pano')).every(url=>url.startsWith('https://cdn.sthyra.com/RANAV/AIRA/Panos/exterior-panos-v1/')), 'Only Cloudflare V1 tour assets are requested; no local fallback');
  assert(!requests.some(url=>url.includes('exterior-masterplan')), 'Old minimap is not downloaded');
  assert.deepEqual(failedAssets, []);
  assert.deepEqual(errors, []);
  await send('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:true});
  await sleep(600);
  assert(await evaluate(`document.documentElement.scrollWidth <= innerWidth`), 'No mobile horizontal overflow');
  await writeFile(path.join(output,'aira-exterior-mobile.png'),Buffer.from((await send('Page.captureScreenshot',{format:'png'})).data,'base64'));
  console.log(JSON.stringify({status:'PASS',navigation:'1 → 2 → 1 → 51 → 1',assetRequests:requests.length,failedAssets,errors,screenshots:output},null,2));
} finally {
  socket?.close();
  chrome.kill();
}
