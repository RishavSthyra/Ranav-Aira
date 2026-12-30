// Real flipbook turns, cold decode delays, covers, mobile taps and cache headers.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdtemp, mkdir, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";

const base = process.env.BROCHURE_TEST_ORIGIN || "http://localhost:3000";
const output = "output/pdf/aira-midnight-v5-browser";
await mkdir(output, { recursive: true });
const profile = await mkdtemp(path.join(tmpdir(), "aira-brochure-v5-"));
const chrome = spawn("C:/Program Files/Google/Chrome/Application/chrome.exe", ["--headless=new", "--no-first-run", "--disable-gpu", "--window-size=1366,768", "--disable-features=CalculateNativeWinOcclusion", "--disable-backgrounding-occluded-windows", "--disable-renderer-backgrounding", "--remote-debugging-port=0", `--user-data-dir=${profile}`, "about:blank"], { windowsHide: true, stdio: "ignore" });
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
let socket;
try {
  let port;
  for (let index = 0; index < 60; index++) {
    try { port = (await readFile(path.join(profile, "DevToolsActivePort"), "utf8")).split("\n")[0]; break; }
    catch { await sleep(200); }
  }
  assert(port);
  const targets = await (await fetch(`http://127.0.0.1:${port}/json`)).json();
  socket = new WebSocket(targets.find(target => target.type === "page").webSocketDebuggerUrl);
  await new Promise(resolve => socket.addEventListener("open", resolve, { once: true }));
  let sequence = 0;
  const pending = new Map(), errors = [], failures = [], requests = [];
  socket.addEventListener("message", event => {
    const message = JSON.parse(event.data);
    if (message.id) { pending.get(message.id)?.(message); pending.delete(message.id); }
    if (message.method === "Runtime.exceptionThrown") errors.push(message.params.exceptionDetails.exception?.description || message.params.exceptionDetails.text);
    if (message.method === "Network.requestWillBeSent" && /\/brochures\//.test(message.params.request.url)) requests.push(message.params.request.url);
    if (message.method === "Network.responseReceived" && /\/brochures\//.test(message.params.response.url) && message.params.response.status >= 400) failures.push(message.params.response.url);
  });
  const send = (method, params = {}) => new Promise((resolve, reject) => {
    const id = ++sequence, timer = setTimeout(() => reject(Error(`Timeout ${method}`)), 30000);
    pending.set(id, message => { clearTimeout(timer); if (message.error) reject(Error(JSON.stringify(message.error))); else resolve(message.result); });
    socket.send(JSON.stringify({ id, method, params }));
  });
  const evaluate = async expression => {
    const result = await send("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true });
    if (result.exceptionDetails) throw Error(result.exceptionDetails.exception?.description || "Evaluation failed");
    return result.result.value;
  };
  const wait = async (expression, label) => {
    for (let index = 0; index < 160; index++) { if (await evaluate(`Boolean(${expression})`)) return; await sleep(150); }
    throw Error(`Timeout ${label}: ${JSON.stringify(errors)}`);
  };
  const waitSpread = async expected => {
    await wait(`document.querySelector('[data-brochure-spread="${expected}"]') && document.querySelector('[data-brochure-ready="true"][data-brochure-state="read"][data-brochure-preparing="false"]')`, `spread ${expected}`);
  };
  const key = async value => { await send("Input.dispatchKeyEvent", { type: "keyDown", key: value }); await send("Input.dispatchKeyEvent", { type: "keyUp", key: value }); };
  const capture = async name => {
    console.log(`Checking ${name}`);
    await sleep(450); // Finish the existing cover/spread centering transition.
    const result = await send("Page.captureScreenshot", { format: "png", fromSurface: true, captureBeyondViewport: false });
    await writeFile(`${output}/${name}.png`, Buffer.from(result.data, "base64"));
  };
  await send("Page.enable"); await send("Runtime.enable"); await send("Network.enable");
  await send("Emulation.setFocusEmulationEnabled", { enabled: true });
  await send("Emulation.setDeviceMetricsOverride", { width: 1366, height: 768, deviceScaleFactor: 1, mobile: false });
  await send("Page.addScriptToEvaluateOnNewDocument", { source: `
    const originalDecode=HTMLImageElement.prototype.decode;
    HTMLImageElement.prototype.decode=function(){const result=originalDecode.call(this);return this.src.includes('/brochures/')?result.then(()=>new Promise(resolve=>setTimeout(resolve,this.src.includes('page-040.avif')?700:35))):result;};
  ` });
  const started = Date.now();
  await send("Page.navigate", { url: `${base}/project-overview` });
  await waitSpread("1");
  const initialMs = Date.now() - started;
  await capture("cover");
  const initialImages = await evaluate("document.querySelectorAll('img[data-brochure-image-index]:not([data-brochure-image-index=\"-1\"])').length");
  assert(initialImages <= 9, "Hidden deck pages do not all decode at startup");
  await evaluate(`(()=>{
    window.__brochureAudit={blank:[],maxMounted:0};
    const inspect=()=>{
      const root=document.querySelector('[data-brochure-ready="true"]');
      if(root){
        const count=root.querySelectorAll('img[data-brochure-image-index]').length;
        window.__brochureAudit.maxMounted=Math.max(window.__brochureAudit.maxMounted,count);
        for(const page of root.querySelectorAll('.stf__item')){
          if(getComputedStyle(page).display==='none'||getComputedStyle(page).visibility==='hidden')continue;
          const image=page.querySelector('img'),r=page.getBoundingClientRect();
          const exposed=[.15,.5,.85].some(x=>[.15,.5,.85].some(y=>{const hit=document.elementFromPoint(r.x+r.width*x,r.y+r.height*y);return hit&&page.contains(hit);}));
          if(exposed&&r.width>1&&r.height>1&&(!image||!image.complete||!image.naturalWidth||image.dataset.brochureDecoded!=='true'))
            window.__brochureAudit.blank.push({page:page.dataset.brochurePageIndex,state:root.dataset.brochureState,spread:root.querySelector('[data-brochure-spread]')?.dataset.brochureSpread});
        }
      }
      requestAnimationFrame(inspect);
    };requestAnimationFrame(inspect);return true;
  })()`);
  await key("End");
  await wait("document.querySelector('[data-brochure-preparing=\"true\"]')", "cold far-page preparation");
  assert.equal(await evaluate("document.querySelector('[data-brochure-spread]').dataset.brochureSpread"), "1", "The current page stays painted during a delayed decode");
  await waitSpread("40"); await capture("back-cover");
  await key("Home"); await waitSpread("1");
  await sleep(500); // Cover recentering must settle before a physical hit test.
  // Native click on the page, not just an artificial button invocation.
  const point = await evaluate("(()=>{const r=document.querySelector('img[data-brochure-image-index=\"0\"]').getBoundingClientRect();return {x:r.x+r.width*.7,y:r.y+r.height*.5};})()");
  console.log("Page hit", await evaluate(`document.elementFromPoint(${point.x},${point.y})?.outerHTML.slice(0,160)`));
  await send("Input.dispatchMouseEvent", { type: "mousePressed", button: "left", clickCount: 1, ...point });
  await send("Input.dispatchMouseEvent", { type: "mouseReleased", button: "left", clickCount: 1, ...point });
  await waitSpread("2-3"); await capture("inside-spread");
  const turns = [];
  for (let page = 3; page <= 39; page += 2) {
    const expected = page === 39 ? "40" : `${page + 1}-${page + 2}`;
    const before = Date.now();
    await evaluate("document.querySelector('button[aria-label=\"Next brochure pages\"]').click();true");
    await waitSpread(expected);
    turns.push({ spread: expected, ms: Date.now() - before });
    if (page === 29) await capture("floor-plans");
  }
  await evaluate("document.querySelector('button[aria-label=\"Previous brochure pages\"]').click();true");
  await waitSpread("38-39");
  await send("Emulation.setDeviceMetricsOverride", { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
  await wait("document.querySelector('[data-brochure-layout=\"single\"]') && document.querySelector('[data-brochure-ready=\"true\"]')", "mobile single-page layout decoded");
  await key("Home"); await waitSpread("1");
  await capture("mobile-cover");
  const touch = await evaluate("(()=>{const r=document.querySelector('img[data-brochure-image-index=\"0\"]').getBoundingClientRect();return {x:r.x+r.width*.7,y:r.y+r.height*.5};})()");
  await send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [touch] });
  await sleep(300);
  await send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  await waitSpread("2"); await capture("mobile-page");
  const audit = await evaluate("({...window.__brochureAudit})");
  assert.deepEqual(audit.blank, [], "No visible or turning page exposes an undecoded/missing image");
  assert(audit.maxMounted <= 18, "The browser never mounts the entire 40-image deck");
  assert(requests.every(url => url.includes("/aira-midnight-v5-updated-renders/")), "No old brochure artwork requests");
  assert.deepEqual(failures, []); assert.deepEqual(errors, []);
  const header = await fetch(`${base}/brochures/aira-midnight-v5-updated-renders/page-001.avif`);
  assert.equal(header.status, 200);
  const report = { initialMs, initialImages, desktopSpreads: 21, turns, coldDecodeHeldCurrentPage: true, nativePageClick: true, mobileTap: true,
    blankFrames: audit.blank, maxMountedImages: audit.maxMounted, cacheControl: header.headers.get("cache-control"), failures, errors };
  await writeFile(`${output}/audit.json`, JSON.stringify(report, null, 2));
  console.log(JSON.stringify(report, null, 2));
} finally { socket?.close(); chrome.kill(); }
