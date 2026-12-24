import assert from "node:assert/strict";
import test from "node:test";
import { preloadBrochureImageSet, scheduleBrochureImageWarmup } from "./brochure-image-preload";

test("cache-only warmup is bounded, deduplicates, retries failures, and never decodes the whole deck", async () => {
  const originalWindow = Object.getOwnPropertyDescriptor(globalThis, "window");
  const originalDocument = Object.getOwnPropertyDescriptor(globalThis, "document");
  const originalFetch = globalThis.fetch;
  const requests: string[] = [];
  const decoded: string[] = [];
  let active = 0;
  let maxActive = 0;
  let fail = true;
  class FakeImage {
    complete = false;
    naturalWidth = 100;
    onload: (() => void) | null = null;
    onerror: (() => void) | null = null;
    set src(url: string) { decoded.push(url); queueMicrotask(() => this.onload?.()); }
  }
  Object.defineProperty(globalThis, "window", { configurable: true, value: {
    Image: FakeImage, setTimeout, clearTimeout,
    requestIdleCallback: (fn: () => void) => setTimeout(fn, 0),
    cancelIdleCallback: clearTimeout,
  } });
  Object.defineProperty(globalThis, "document", { configurable: true, value: {
    createElement: () => ({ remove() {} }), head: { appendChild() {} },
  } });
  globalThis.fetch = (async (url: string, init: RequestInit) => {
    assert.equal(init.cache, "force-cache");
    requests.push(url);
    maxActive = Math.max(maxActive, ++active);
    await new Promise(resolve => setTimeout(resolve, 5));
    active--;
    return { ok: !(url === "/retry.avif" && fail), arrayBuffer: async () => new ArrayBuffer(1) };
  }) as typeof fetch;
  const waitFor = async (condition: () => boolean) => {
    for (let i = 0; i < 100 && !condition(); i++) await new Promise(resolve => setTimeout(resolve, 5));
    assert(condition(), "warmup did not complete");
  };
  const cleanups: (() => void)[] = [];
  try {
    const urls = ["/a.avif", "/b.avif", "/c.avif", "/retry.avif"];
    cleanups.push(scheduleBrochureImageWarmup([...urls, ...urls], { cacheOnly: true, concurrency: 2 }));
    await waitFor(() => requests.length === 4 && active === 0);
    assert.equal(maxActive, 2);
    assert.equal(decoded.length, 0);
    fail = false;
    cleanups.push(scheduleBrochureImageWarmup(urls, { cacheOnly: true, concurrency: 2 }));
    await waitFor(() => requests.length === 5 && active === 0);
    assert.equal(requests.at(-1), "/retry.avif");
    await Promise.all([preloadBrochureImageSet(["/a.avif"]), preloadBrochureImageSet(["/a.avif"])]);
    assert.deepEqual(decoded, ["/a.avif"]);
    const cancel = scheduleBrochureImageWarmup(["/cancel1.avif", "/cancel2.avif"], { cacheOnly: true, concurrency: 1 });
    cancel();
    await waitFor(() => active === 0);
    await new Promise(resolve => setTimeout(resolve, 10));
    assert(!requests.includes("/cancel2.avif"));
  } finally {
    cleanups.forEach(cleanup => cleanup());
    globalThis.fetch = originalFetch;
    if (originalWindow) Object.defineProperty(globalThis, "window", originalWindow);
    else Reflect.deleteProperty(globalThis, "window");
    if (originalDocument) Object.defineProperty(globalThis, "document", originalDocument);
    else Reflect.deleteProperty(globalThis, "document");
  }
});
