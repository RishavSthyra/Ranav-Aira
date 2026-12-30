import assert from "node:assert/strict";
import test from "node:test";
import { areBrochurePagesDecoded, waitForBrochurePages } from "./brochure-turn-readiness";

test("a page turn waits for the real image decode, not just the HTTP load event", async () => {
  let finish!: () => void;
  const image = { complete: true, naturalWidth: 1697, dataset: {} as Record<string, string>, decode: () => new Promise<void>(resolve => { finish = resolve; }) };
  const host = { querySelector: () => image } as unknown as HTMLElement;
  assert.equal(areBrochurePagesDecoded(host, [0]), false);
  let resolved = false;
  const pending = waitForBrochurePages(host, [0]).then(() => { resolved = true; });
  await Promise.resolve();
  assert.equal(resolved, false);
  finish(); await pending;
  assert.equal(areBrochurePagesDecoded(host, [0]), true);
});

test("failed or stalled images reject the turn instead of revealing a white page, and can be retried", async () => {
  let fail = true;
  const image = { complete: true, naturalWidth: 1697, dataset: {}, decode: async () => { if (fail) throw Error("decode failed"); } };
  const host = { querySelector: () => image } as unknown as HTMLElement;
  await assert.rejects(waitForBrochurePages(host, [1]), /decode failed/);
  fail = false;
  await waitForBrochurePages(host, [1]);
  assert(areBrochurePagesDecoded(host, [1]));
  image.decode = () => new Promise<void>(() => undefined);
  await assert.rejects(waitForBrochurePages(host, [1], 10), /timed out/);
});
