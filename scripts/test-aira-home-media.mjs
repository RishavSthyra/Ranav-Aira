// Exercise the real homepage with playback, then with its video blocked.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdtemp, readFile, mkdir, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";

const output = "output/aira-home";
await mkdir(output, { recursive: true });
const profile = await mkdtemp(path.join(tmpdir(), "aira-home-media-"));
const chrome = spawn("C:/Program Files/Google/Chrome/Application/chrome.exe", [
  "--headless=new", "--no-first-run", "--remote-debugging-port=0",
  `--user-data-dir=${profile}`, "about:blank",
], { windowsHide: true, stdio: "ignore" });
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
let socket;
try {
  let port;
  for (let i = 0; i < 60; i++) {
    try { port = (await readFile(path.join(profile, "DevToolsActivePort"), "utf8")).split("\n")[0]; break; }
    catch { await sleep(200); }
  }
  assert(port);
  const targets = await (await fetch(`http://127.0.0.1:${port}/json`)).json();
  socket = new WebSocket(targets.find(target => target.type === "page").webSocketDebuggerUrl);
  await new Promise(resolve => socket.addEventListener("open", resolve, { once: true }));
  let id = 0;
  const pending = new Map(), errors = [];
  socket.addEventListener("message", event => {
    const message = JSON.parse(event.data);
    if (message.id) { pending.get(message.id)?.(message); pending.delete(message.id); }
    if (message.method === "Runtime.exceptionThrown") errors.push(message.params.exceptionDetails.exception?.description || message.params.exceptionDetails.text);
  });
  const send = (method, params = {}) => new Promise((resolve, reject) => {
    const current = ++id, timer = setTimeout(() => reject(Error(`Timeout ${method}`)), 30000);
    pending.set(current, message => { clearTimeout(timer); if (message.error) reject(Error(JSON.stringify(message.error))); else resolve(message.result); });
    socket.send(JSON.stringify({ id: current, method, params }));
  });
  const evaluate = async expression => {
    const result = await send("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true });
    if (result.exceptionDetails) throw Error(result.exceptionDetails.exception?.description || "Evaluation failed");
    return result.result.value;
  };
  const wait = async (expression, label) => {
    for (let i = 0; i < 120; i++) { if (await evaluate(`Boolean(${expression})`)) return; await sleep(500); }
    throw Error(`Timeout ${label}: ${JSON.stringify(errors)}`);
  };
  await send("Page.enable"); await send("Runtime.enable"); await send("Network.enable");
  await send("Emulation.setFocusEmulationEnabled", { enabled: true });
  await send("Emulation.setDeviceMetricsOverride", { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
  // Keep this test scoped to the homepage; no speculative masterplan download.
  await send("Page.addScriptToEvaluateOnNewDocument", { source: "Object.defineProperty(navigator,'connection',{configurable:true,value:{saveData:true,effectiveType:'4g',downlink:10}});" });
  await send("Page.navigate", { url: "http://localhost:3000/" });
  await wait("!document.querySelector('[data-home-preloader]') && document.querySelector('main[aria-hidden=\"false\"]')", "home intro complete");
  await wait("document.querySelector('[data-home-hero]')?.dataset.videoVisible === 'true'", "presented video frame");
  const playback = await evaluate(`(()=>{const v=document.querySelector('[data-home-hero-video]'),i=document.querySelector('[data-home-hero-preview]');return {src:v.getAttribute('src'),poster:v.getAttribute('poster'),width:v.videoWidth,height:v.videoHeight,duration:v.duration,paused:v.paused,time:v.currentTime,preview:i.getAttribute('src'),previewWidth:i.naturalWidth,preload:v.preload};})()`);
  assert.equal(playback.src, "/aira-home/day-night-cycle-hevc-v1.mp4");
  assert.equal(playback.poster, "/aira-home/day-night-cycle-preview-v1.avif");
  assert.equal(playback.preview, playback.poster);
  assert.equal(playback.width, 4096); assert.equal(playback.height, 2304);
  assert.equal(playback.duration, 18.4); assert.equal(playback.previewWidth, 4096);
  assert.equal(playback.paused, false); assert.equal(playback.preload, "auto");
  await sleep(500);
  assert(await evaluate("document.querySelector('[data-home-hero-video]').currentTime") > playback.time);
  assert.equal(await evaluate("document.querySelectorAll('video').length"), 1);
  await evaluate(`(()=>{
    const v=document.querySelector('[data-home-hero-video]');
    window.__homeCycle={wraps:0,firstJoin:false,secondJoin:false,emptied:0,stalled:0,waiting:0};
    v.addEventListener('emptied',()=>window.__homeCycle.emptied++);
    v.addEventListener('stalled',()=>window.__homeCycle.stalled++);
    v.addEventListener('waiting',()=>window.__homeCycle.waiting++);
    let previous=v.currentTime;
    const frame=()=>{const t=v.currentTime,s=window.__homeCycle;
      if(t<previous-1)s.wraps++;
      if(t>=14.4&&t<14.7)s.firstJoin=true;
      if(t>=18.1)s.secondJoin=true;
      previous=t;v.requestVideoFrameCallback(frame);
    };
    v.requestVideoFrameCallback(frame);return true;
  })()`);
  await wait("window.__homeCycle.wraps >= 2", "two natural full cycles without a source swap");
  const cycle = await evaluate("({...window.__homeCycle})");
  assert.equal(cycle.firstJoin, true); assert.equal(cycle.secondJoin, true);
  assert.equal(cycle.emptied, 0); assert.equal(cycle.stalled, 0);
  assert.equal(await evaluate("document.querySelector('[data-home-hero-video]').getAttribute('src')"), playback.src);
  await send("Network.setBlockedURLs", { urls: ["*day-night-cycle-hevc-v1.mp4*"] });
  await evaluate("window.__homeMediaOldDocument = true");
  await send("Page.reload", { ignoreCache: true });
  await wait("!window.__homeMediaOldDocument && document.querySelector('[data-home-hero-preview]')?.complete", "new fallback document and preview");
  await wait("!document.querySelector('[data-home-preloader]') && document.querySelector('main[aria-hidden=\"false\"]')", "fallback intro complete");
  const fallback = await evaluate(`(()=>{const h=document.querySelector('[data-home-hero]'),i=document.querySelector('[data-home-hero-preview]');return {visible:h.dataset.videoVisible,src:i.getAttribute('src'),complete:i.complete,width:i.naturalWidth};})()`);
  assert.equal(fallback.visible, "false"); assert.equal(fallback.src, playback.poster);
  assert.equal(fallback.complete, true); assert.equal(fallback.width, 4096);
  const screenshot = await send("Page.captureScreenshot", { format: "png" });
  await writeFile(`${output}/fallback.png`, Buffer.from(screenshot.data, "base64"));
  assert.deepEqual(errors, []);
  const audit = { playback, advances: true, cycle, fallback, errors };
  await writeFile(`${output}/browser-audit.json`, JSON.stringify(audit, null, 2));
  console.log(JSON.stringify(audit, null, 2));
} finally { socket?.close(); chrome.kill(); }
