import assert from "node:assert/strict";
import test from "node:test";
import { MasterplanVideoCache, startMasterplanVideoDownload } from "./masterplan-video-cache";
import { scheduleMasterplanWarmup, shouldWarmMasterplan } from "./masterplan-warmup";

const tick = () => new Promise(resolve => setTimeout(resolve, 5));
async function until(check: () => boolean) {
  for (let i = 0; i < 100 && !check(); i++) await tick();
  assert(check());
}
function harness() {
  const page = Object.assign(new EventTarget(), { hidden: false });
  const calls: string[] = [];
  const cache = new MasterplanVideoCache({
    url: "https://media.test/masterplan.mp4", bytes: 6, chunkBytes: 2,
    storage: async () => undefined, objectURL: () => "blob:complete",
    fetch: async (_input, init) => {
      assert.equal(init?.priority, "low");
      calls.push(new Headers(init?.headers).get("range")!);
      return new Response(new Uint8Array(2), { status: 206, headers: { "content-type": "video/mp4" } });
    },
  });
  let idle: (() => void) | undefined, idleCancelled = false;
  const scheduleIdle = (callback: () => void) => { idle = callback; return () => { idleCancelled = true; }; };
  return { cache, page, calls, scheduleIdle,
    idle: () => idle?.(), idleCancelled: () => idleCancelled };
}

test("home speculation skips Save-Data and slow connections", () => {
  for (const connection of [{saveData:true}, {effectiveType:"2g"}, {effectiveType:"slow-2g"}, {effectiveType:"3g"}, {downlink:1.5}]) {
    assert.equal(shouldWarmMasterplan(connection), false);
    const h = harness();
    scheduleMasterplanWarmup(h.cache, {...h, connection});
    h.idle();
    assert.equal(h.calls.length, 0);
  }
  assert(shouldWarmMasterplan({effectiveType:"4g", downlink:10}));
  assert(shouldWarmMasterplan());
});

test("idle warmup fills the real shared cache without fetching before idle or duplicating ready data", async () => {
  const h = harness(), stop = scheduleMasterplanWarmup(h.cache, h);
  try {
    assert.equal(h.calls.length, 0);
    h.idle();
    await until(() => !!h.cache.getStatus().objectURL);
    assert.deepEqual(h.calls, ["bytes=0-1", "bytes=2-3", "bytes=4-5"]);
    await h.cache.warm();
    assert.equal(h.calls.length, 3);
  } finally { stop(); }
});

test("leaving home before idle prevents all requests", async () => {
  const h = harness(), stop = scheduleMasterplanWarmup(h.cache, h);
  stop(); h.idle(); await tick();
  assert(h.idleCancelled()); assert.equal(h.calls.length, 0);
});

test("hidden tabs wait and resume only when visible", async () => {
  const h = harness(); h.page.hidden = true;
  const stop = scheduleMasterplanWarmup(h.cache, h);
  try {
    h.idle(); await tick(); assert.equal(h.calls.length, 0);
    h.page.hidden = false; h.page.dispatchEvent(new Event("visibilitychange"));
    await until(() => !!h.cache.getStatus().objectURL);
  } finally { stop(); }
});

test("real route entry resumes a cancelled speculative range immediately without repeating bytes", async () => {
  let release!: () => void, stopSpeculation = false, calls = 0;
  const gate = new Promise<void>(resolve => { release = resolve; });
  const page = Object.assign(new EventTarget(), { hidden: false });
  const cache = new MasterplanVideoCache({
    url:"https://media.test/masterplan.mp4", bytes:6, chunkBytes:2,
    storage:async()=>undefined, objectURL:()=>"blob:complete",
    fetch:async()=>{ if (++calls === 1) await gate; return new Response(new Uint8Array(2), {status:206,headers:{"content-type":"video/mp4"}}); },
  });
  const speculative = cache.warm(() => !stopSpeculation);
  await until(() => calls === 1);
  const stop = startMasterplanVideoDownload(cache, page as unknown as Document);
  try {
    stopSpeculation = true; release(); await speculative;
    await until(() => !!cache.getStatus().objectURL);
    assert.equal(calls, 3);
  } finally { stop(); }
});
