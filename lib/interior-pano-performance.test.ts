import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { EquirectangularTilesAdapter } from "@photo-sphere-viewer/equirectangular-tiles-adapter";
import type { Viewer } from "@photo-sphere-viewer/core";
import { createIdlePanoWarmup, createInteriorViewStore, getVerifiedInteriorNodeIds } from "./interior-pano-performance";

function manualScheduler() {
  const tasks: Array<{ callback: () => void; cancelled: boolean }> = [];
  return {
    tasks,
    schedule(callback: () => void) {
      const task = { callback, cancelled: false };
      tasks.push(task);
      return () => { task.cancelled = true; };
    },
    pending: () => tasks.filter(task => !task.cancelled).length,
    fire() {
      const task = tasks.find(task => !task.cancelled);
      assert(task, "An idle/update tick must be scheduled");
      task.cancelled = true;
      task.callback();
    },
  };
}
const settle = () => new Promise<void>(resolve => setImmediate(resolve));

test("600 camera events coalesce into one control update with the latest exact yaw/pitch", () => {
  const clock = manualScheduler();
  const store = createInteriorViewStore(clock.schedule);
  let notifications = 0;
  store.subscribe(() => { notifications++; });
  for (let frame = 1; frame <= 600; frame++) store.update({ yaw: frame / 100, pitch: frame / 1000 });
  assert.equal(clock.pending(), 1);
  assert.equal(notifications, 0);
  clock.fire();
  assert.equal(notifications, 1);
  assert.deepEqual(store.getSnapshot(), { yaw: 6, pitch: 0.6 });
  const snapshot = store.getSnapshot();
  store.update({ yaw: 6, pitch: 0.6 });
  assert.equal(clock.pending(), 0);
  assert.equal(store.getSnapshot(), snapshot);
});

test("room arrivals publish immediately and invalidate an old room's queued camera tick", () => {
  const clock = manualScheduler();
  const store = createInteriorViewStore(clock.schedule);
  store.update({ yaw: 1, pitch: 0.2 });
  const stale = clock.tasks[0];
  store.update({ yaw: -1.7, pitch: 0 }, true);
  stale.callback();
  assert.deepEqual(store.getSnapshot(), { yaw: -1.7, pitch: 0 });
  assert.equal(clock.pending(), 0);
  assert.deepEqual(store.getServerSnapshot(), { yaw: 0, pitch: 0 });
});

test("invalid views are ignored and unmount cleanup cannot publish a pending update", () => {
  const clock = manualScheduler();
  const store = createInteriorViewStore(clock.schedule);
  let notifications = 0;
  const unsubscribe = store.subscribe(() => { notifications++; });
  store.update({ yaw: NaN, pitch: 1 });
  store.update({ yaw: 1, pitch: Infinity });
  assert.equal(clock.pending(), 0);
  store.update({ yaw: 1, pitch: 0 });
  store.cancel(); unsubscribe();
  clock.tasks[0].callback();
  assert.equal(notifications, 0);
  assert.deepEqual(store.getSnapshot(), { yaw: 0, pitch: 0 });
  store.update({ yaw: 2, pitch: 0 }); clock.fire();
  assert.equal(store.getSnapshot().yaw, 2, "A Strict Mode setup after cleanup can reuse the store");
});

test("only a complete explicit upload manifest bypasses the initial availability scan", () => {
  const nodes = [{ id: "entry" }, { id: "kitchen" }, { id: "balcony" }];
  assert.equal(getVerifiedInteriorNodeIds(nodes), null);
  assert.equal(getVerifiedInteriorNodeIds(nodes, ["entry", "kitchen"]), null);
  assert.equal(getVerifiedInteriorNodeIds([], []), null);
  const verified = getVerifiedInteriorNodeIds(nodes, ["entry", "kitchen", "balcony", "other-unit"]);
  assert.deepEqual([...verified!], ["entry", "kitchen", "balcony"]);
});

test("movement replaces idle work; hidden tabs and disposed viewers start no prefetch", async () => {
  const clock = manualScheduler();
  let visible = true, runs = 0;
  const warmup = createIdlePanoWarmup({ schedule: clock.schedule, canRun: () => visible,
    run: async () => { runs++; } });
  for (let frame = 0; frame < 100; frame++) warmup.request();
  assert.equal(clock.pending(), 1);
  assert.equal(runs, 0);
  visible = false; warmup.request();
  assert.equal(clock.pending(), 0);
  visible = true; warmup.request(); clock.fire(); await settle();
  assert.equal(runs, 1);
  warmup.request(); warmup.cancel();
  clock.tasks.at(-1)!.callback(); await settle();
  assert.equal(runs, 1);
});

test("prefetch is serialized and movement/navigation stops an in-flight worker before its next request", async () => {
  const clock = manualScheduler();
  let release: () => void = () => {};
  const blockedRequest = new Promise<void>(resolve => { release = resolve; });
  let started = 0, additionalRequests = 0;
  const warmup = createIdlePanoWarmup({ schedule: clock.schedule, canRun: () => true,
    run: async isCurrent => {
      started++;
      await blockedRequest;
      if (isCurrent()) additionalRequests++;
    } });
  warmup.request(); clock.fire(); await settle();
  warmup.request(); warmup.request();
  assert.equal(clock.pending(), 0, "Do not launch overlapping speculative workers");
  assert.equal(started, 1);
  release(); await settle();
  assert.equal(additionalRequests, 0);
  assert.equal(clock.pending(), 1, "Resume only after the new view's idle delay");
  warmup.cancel();
});

test("a rejected speculative request never prevents a later warmup or explicit navigation", async () => {
  const clock = manualScheduler();
  let runs = 0;
  const warmup = createIdlePanoWarmup({ schedule: clock.schedule, canRun: () => true,
    run: async () => { runs++; throw new Error("Speculative image unavailable"); } });
  warmup.request(); clock.fire(); await settle();
  warmup.request(); clock.fire(); await settle();
  assert.equal(runs, 2);
  warmup.cancel();
});

test("late cancelled idle ticks cannot discard the cancellation handle for newer work", async () => {
  const clock = manualScheduler();
  let runs = 0;
  const warmup = createIdlePanoWarmup({ schedule: clock.schedule, canRun: () => true,
    run: async () => { runs++; } });
  warmup.request();
  const stale = clock.tasks[0];
  warmup.request(); stale.callback();
  warmup.cancel();
  assert.equal(clock.pending(), 0);
  await settle();
  assert.equal(runs, 0);
});

test("the actual tiled adapter uses four times fewer material groups at standard geometry resolution", () => {
  const source = readFileSync("components/tour/InteriorPanoWalkthrough.tsx", "utf8");
  const resolution = Number(source.match(/const INTERIOR_SPHERE_RESOLUTION = (\d+);/)![1]);
  assert.equal(resolution, 64);
  assert.equal(resolution % 16, 0);
  assert.equal((resolution / 2) % 8, 0, "The full 16x8 source tile grid is retained");
  const viewer = { config: {}, addEventListener() {}, removeEventListener() {} } as unknown as Viewer;
  const measure = (value?: number) => {
    const adapter = new EquirectangularTilesAdapter(viewer, value ? { resolution: value } : {});
    const mesh = adapter.createMesh({ baseData: null } as never);
    const geometry = (mesh.children[1] as import("three").Mesh).geometry;
    const groups = geometry.groups.length;
    adapter.disposeMesh(mesh); adapter.destroy();
    return groups;
  };
  assert.equal(measure(128), 8192);
  assert.equal(measure(resolution), 2048);
  assert.equal(measure(), 2048, "This is the installed adapter's standard geometry setting");
  assert.match(source, /antialias: true/);
});

test("camera changes are isolated from tour/minimap React state and device changes keep the viewer", () => {
  const viewer = readFileSync("components/tour/InteriorPanoWalkthrough.tsx", "utf8");
  assert.match(viewer, /useSyncExternalStore\(viewStore.subscribe, viewStore.getSnapshot/);
  assert.doesNotMatch(viewer, /setViewYaw|setViewPitch|positionUpdateTimer/);
  assert.match(viewer, /viewer\.setOptions\(\{ moveSpeed:/);
  assert.match(viewer, /viewStore\.update\(viewer\.getPosition\(\), true\)/);
  assert.match(viewer, /getDoorwayForwardLink\(doorwayNavigation,\s*sourceNode\?\.id/);
  const setup = viewer.slice(viewer.indexOf("const initializeViewer = async"), viewer.indexOf("if (availableNodeIds === null)"));
  const dependencies = setup.slice(setup.lastIndexOf("}, ["));
  assert.doesNotMatch(dependencies, /isMobileTouchViewport|isSlowNetwork|interiorViewerMove/);
  assert.match(viewer, /document\.removeEventListener\("visibilitychange", warmup.request\)/);
  const page = readFileSync("components/tour/AiraInteriorWalkthroughPage.tsx", "utf8");
  assert.match(page, /verifiedNodeIds=\{/);
  assert.match(page, /rel="preload" as="image" href=\{preview\}/);
});
