import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { createPanoArrivalMotion, getPanoArrivalPlan } from "./pano-arrival-motion";

test("every arrival retains the exact requested heading and pitch with no turn or zoom drift", () => {
  for (const yaw of [-Math.PI, -0.01, 0, 0.01, Math.PI, Math.PI * 4]) {
    const target = { yaw, pitch: -0.2 };
    const plan = getPanoArrivalPlan(target);
    assert.deepEqual(plan.target, target);
    assert.deepEqual(plan.start, target);
    assert.equal(plan.travelStrength, 0.16);
    assert.equal(plan.fadeMs, 560);
    assert(!("zoom" in plan.start));
    assert.deepEqual(getPanoArrivalPlan(plan.target), plan, "No accumulated heading offsets on repeated changes");
  }
  assert.throws(() => getPanoArrivalPlan({ yaw: NaN, pitch: 0 }), /finite/);
});

test("mobile travel is lighter, reduced motion and balcony boundaries never travel", () => {
  const target = { yaw: 0, pitch: 0 };
  const mobile = getPanoArrivalPlan(target, { compact: true });
  assert.deepEqual(mobile.start, target);
  assert.equal(mobile.travelStrength, 0.10);
  assert.equal(mobile.fadeMs, 420);
  const reduced = getPanoArrivalPlan(target, { reducedMotion: true });
  assert.deepEqual(reduced.start, target);
  assert.equal(reduced.travelStrength, 0);
  assert.equal(reduced.fadeMs, 120);
  const balcony = getPanoArrivalPlan(target, { allowTravel: false });
  assert.deepEqual(balcony.start, target);
  assert.equal(balcony.travelStrength, 0);
  assert.equal(balcony.fadeMs, 560, "The constrained image can fade without rotating through glass");
});

test("navigation completes without calling any camera animation API", () => {
  const motion = createPanoArrivalMotion();
  const viewer = { animate() { assert.fail("Never turn/zoom the camera on arrival"); } };
  const plan = motion.prepare({ yaw: 1, pitch: 0.1 });
  assert.equal(motion.play(viewer, plan), true);
  motion.cancel();
  assert.equal(motion.play(viewer, plan), false, "Cancelled completions cannot restart motion");
});

test("new requests, preference changes and unmount invalidate stale asynchronous arrivals", () => {
  const motion = createPanoArrivalMotion();
  const old = motion.prepare({ yaw: 0, pitch: 0 });
  const current = motion.prepare({ yaw: 2, pitch: 0.3 });
  assert.equal(motion.play({}, old), false);
  motion.setPreferences({ reducedMotion: true, compact: false });
  assert.equal(motion.play({}, current), false);
  const reduced = motion.prepare({ yaw: 3, pitch: 0.2 });
  assert.equal(reduced.travelStrength, 0);
  motion.play({}, reduced);
  motion.cancel();
  assert.equal(motion.play({}, reduced), false);
});

test("a failed reveal cannot fail pano navigation or leave a hidden image", () => {
  const motion = createPanoArrivalMotion();
  const host = { animate() { throw new Error("No Web Animations"); } } as unknown as HTMLElement;
  assert.doesNotThrow(() => motion.play({}, motion.prepare({ yaw: 0, pitch: 0 }), host));
});

test("first frames and constrained balcony arrivals reveal without a permanently hidden container", () => {
  const motion = createPanoArrivalMotion();
  let cancelled = 0;
  let options: unknown;
  const host = { animate(_frames: unknown, config: unknown) { options = config; return { cancel() { cancelled++; } }; } } as unknown as HTMLElement;
  motion.play({}, motion.prepare({ yaw: 0, pitch: 0 }, { allowTravel: false }), host);
  assert.deepEqual(options, { duration: 560, easing: "ease-out" });
  motion.cancel();
  assert.equal(cancelled, 1);
});

test("React viewers apply arrival motion to every navigation path, with no Google Maps or interval loop", () => {
  const exterior = readFileSync("components/tour/ExteriorPanoWalkthrough.tsx", "utf8");
  const interior = readFileSync("components/tour/InteriorPanoWalkthrough.tsx", "utf8");
  const hook = readFileSync("components/tour/usePanoArrivalMotion.ts", "utf8");
  const controller = readFileSync("lib/pano-arrival-motion.ts", "utf8");
  assert.equal((exterior.match(/arrivalMotion\.play\(/g) ?? []).length, 4, "Initial reveal, jumps, walking and preview fallback");
  assert.equal((exterior.match(/position: arrivalPlan\.start/g) ?? []).length, 3);
  assert.match(exterior, /hasCompletedInitialPano \|\| !hasCompletedLogoReveal/, "Arrival waits for the existing preloader");
  assert.match(interior, /rotateTo: arrivalPlan\.start/);
  assert.match(interior, /pendingArrivalRef\.current = null;\s*arrivalMotion\.play/);
  assert.match(interior, /allowTravel: !balconyBoundary/);
  assert.match(interior, /effect: balconyBoundary \? "none" : "fade"/);
  assert.match(interior, /installBalconyViewLimits\(viewer\)/);
  assert.match(exterior, /arrivalMotion.createRenderer\(renderer, createExteriorRenderer\)/);
  assert.match(interior, /arrivalMotion.createRenderer\(renderer\)/);
  assert.doesNotMatch(exterior, /AutorotatePlugin|autostartOnIdle|autorotateSpeed/);
  assert.doesNotMatch(controller, /viewer\.animate|turnMs|allowTurn/);
  for (const event of ["pointerdown", "wheel", "keydown", "visibilitychange"]) {
    assert(hook.includes(`addEventListener("${event}"`));
    assert(hook.includes(`removeEventListener("${event}"`));
  }
  assert.match(hook, /prefers-reduced-motion: reduce/);
  assert.match(hook, /motion\.cancel\(\)/);
  assert.doesNotMatch(hook + controller, /setInterval\(|requestAnimationFrame\(|google\.maps|maps\.googleapis/);
});
