import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdtemp, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";

const catalog = JSON.parse(await readFile("data/amenitiesPage.json", "utf8"));
const output = await mkdtemp(path.join(tmpdir(), "aira-amenities-"));
const chrome = spawn("C:/Program Files/Google/Chrome/Application/chrome.exe", ["--headless=new", "--no-first-run", "--autoplay-policy=no-user-gesture-required", "--remote-debugging-port=0", `--user-data-dir=${output}`, "about:blank"], { windowsHide: true, stdio: "ignore" });
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
let socket;
try {
  let port;
  for (let i = 0; i < 50; i++) { try { port = (await readFile(path.join(output, "DevToolsActivePort"), "utf8")).split("\n")[0]; break; } catch { await sleep(200); } }
  const targets = await (await fetch(`http://127.0.0.1:${port}/json`)).json();
  socket = new WebSocket(targets.find(target => target.type === "page").webSocketDebuggerUrl);
  await new Promise(resolve => socket.addEventListener("open", resolve, { once: true }));
  let id = 0;
  const pending = new Map(), errors = [], mediaRequests = [];
  socket.addEventListener("message", event => {
    const message = JSON.parse(event.data);
    if (message.id) { pending.get(message.id)?.(message); pending.delete(message.id); }
    if (message.method === "Runtime.exceptionThrown") errors.push(message.params.exceptionDetails.text);
    if (message.method === "Network.requestWillBeSent" && /\.(mp4|avif)(\?|$)/.test(message.params.request.url)) mediaRequests.push(message.params.request.url);
  });
  const send = (method, params = {}) => new Promise((resolve, reject) => {
    const request = ++id;
    const timer = setTimeout(() => reject(new Error(method)), 60000);
    pending.set(request, message => { clearTimeout(timer); if (message.error) reject(new Error(JSON.stringify(message.error))); else resolve(message.result); });
    socket.send(JSON.stringify({ id: request, method, params }));
  });
  const evaluate = async expression => {
    const response = await send("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true });
    if (response.exceptionDetails) throw new Error(JSON.stringify(response.exceptionDetails));
    return response.result.value;
  };
  const wait = async (expression, label) => {
    for (let i = 0; i < 100; i++) { if (await evaluate(expression)) return; await sleep(300); }
    throw new Error(`Timeout ${label}: ${await evaluate(`JSON.stringify([...document.querySelectorAll('video')].map(v=>({src:v.currentSrc,error:v.error?.message,ready:v.readyState})))`)}`);
  };
  const screenshot = async name => writeFile(path.join(output, `${name}.png`), Buffer.from((await send("Page.captureScreenshot", { format: "png" })).data, "base64"));
  await send("Runtime.enable"); await send("Page.enable"); await send("Network.enable");
  await send("Emulation.setDeviceMetricsOverride", { width: 1366, height: 768, deviceScaleFactor: 1, mobile: false });
  await send("Page.navigate", { url: "http://localhost:3000/amenities" });
  await wait(`!!document.querySelector('[aria-label="Amenity carousel"]')`, "gallery");
  for (const item of catalog.items) {
    // Respect the gallery's 580 ms transition lock between selections.
    await sleep(650);
    await evaluate(`(()=>{document.querySelector('main').dispatchEvent(new PointerEvent('pointermove',{bubbles:true}));const b=[...document.querySelectorAll('button')].find(b=>b.getAttribute('aria-label')===${JSON.stringify(`Open ${item.title}`)});b.click();})()`);
    await wait(`(()=>{const v=document.querySelector('main video');return v?.getAttribute('src')===${JSON.stringify(item.videoSrc)}&&v.readyState>=2&&v.videoWidth===3840&&!v.error;})()`, item.id);
    await evaluate(`document.querySelector('main video').pause()`);
    assert(await evaluate(`document.querySelector('main video').poster.endsWith(${JSON.stringify(item.thumbnailSrc)})`));
    await evaluate(`document.querySelector('main video').play()`);
    await wait(`document.querySelector('main video').currentTime>0.1`, `${item.id} playback`);
    await evaluate(`document.querySelector('main video').pause()`);
    console.log(`Playback verified: ${item.title}`);
    if (item.id === "swimming-pool") { await sleep(800); await screenshot("desktop"); }
  }
  await send("Emulation.setDeviceMetricsOverride", { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
  await evaluate(`document.querySelector('main').dispatchEvent(new PointerEvent('pointermove',{bubbles:true}))`);
  await sleep(900); await screenshot("mobile");
  assert(await evaluate(`document.documentElement.scrollWidth<=innerWidth`));
  assert.equal(mediaRequests.filter(url => /TULA\/Videos|TULA\/Images\/Amenities/.test(url)).length, 0);
  assert.equal(mediaRequests.filter(url => new URL(url).pathname.startsWith('/aira-amenities/')).length, 0, "No local amenity fallback or warmup requests");
  for (const item of catalog.items) {
    assert(mediaRequests.includes(item.videoSrc), `Cloud video requested: ${item.id}`);
    assert(mediaRequests.includes(item.thumbnailSrc), `Cloud preview requested: ${item.id}`);
  }
  assert.deepEqual(errors, []);
  const first = await fetch(catalog.items[0].videoSrc, { headers: { Range: "bytes=0-1023" }, signal: AbortSignal.timeout(30000) });
  assert.equal(first.status, 206);
  assert.match(first.headers.get("content-type"), /video\/mp4/);
  console.log(JSON.stringify({ status: "PASS", screenshots: output, clips: catalog.items.length }));
} finally { socket?.close(); chrome.kill(); }
