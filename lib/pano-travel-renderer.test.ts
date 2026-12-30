import assert from "node:assert/strict";
import test from "node:test";
import { BoxGeometry, Group, Mesh, MeshBasicMaterial, PerspectiveCamera, Scene, SphereGeometry, Texture, Vector3, type WebGLRenderer } from "three";
import { createPanoArrivalMotion } from "./pano-arrival-motion";
import { createPanoTravelRenderer, getPanoTravelOffsets } from "./pano-travel-renderer";
import { createExteriorRenderer } from "./exterior-tour/renderer";
import { EquirectangularTilesAdapter } from "@photo-sphere-viewer/equirectangular-tiles-adapter";
import type { Viewer } from "@photo-sphere-viewer/core";

function fixture(progress = 0.5) {
  const scene = new Scene();
  const camera = new PerspectiveCamera(75, 16 / 9, 0.1, 20);
  camera.rotation.set(0.12, 0.6, 0);
  camera.updateMatrixWorld(true);
  // Match PSV's actual tiled structure: root > group > preview + tile shell.
  const panorama = (opacity: number) => {
    const root = new Group();
    const group = new Group();
    const preview = new Mesh(new SphereGeometry(10), new MeshBasicMaterial({ map: new Texture(), opacity }));
    group.add(preview, new Mesh(new SphereGeometry(10), [new MeshBasicMaterial({ opacity: 0 })]));
    root.add(group); scene.add(root);
    return { root, preview };
  };
  const helper = new Mesh(new SphereGeometry(10), new MeshBasicMaterial({ opacity: 0 }));
  const arrow = new Mesh(new BoxGeometry(), new MeshBasicMaterial());
  scene.add(helper, arrow);
  const outgoing = panorama(1);
  const incoming = panorama(progress);
  scene.updateMatrixWorld(true);
  const dispose = () => scene.traverse(object => {
    if (!(object instanceof Mesh)) return;
    object.geometry.dispose();
    for (const material of Array.isArray(object.material) ? object.material : [object.material]) {
      material.map?.dispose(); material.dispose();
    }
  });
  return { scene, camera, outgoing, incoming, arrow, helper, dispose };
}

test("forward offsets progress monotonically and incoming ends at its exact original position", () => {
  let old = 0, next = 1;
  for (let i = 0; i <= 100; i++) {
    const offsets = getPanoTravelOffsets(i / 100, 10, 0.16);
    assert(offsets.outgoing <= old && offsets.incoming <= next);
    old = offsets.outgoing; next = offsets.incoming;
  }
  assert.equal(next, 0);
  assert.equal(old, -1.6);
  assert.equal(getPanoTravelOffsets(0.5, 10, 0).incoming, 0);
});

test("render-only shell translation follows the view, without moving camera, arrows or helpers", () => {
  const f = fixture();
  const heading = f.camera.quaternion.clone();
  const direction = f.camera.getWorldDirection(new Vector3());
  const beforeFov = f.camera.fov;
  let draws = 0;
  const base = { render() {
    draws++;
    assert(f.outgoing.root.position.distanceTo(direction.clone().multiplyScalar(-0.8)) < 1e-10);
    assert(f.incoming.root.position.distanceTo(direction.clone().multiplyScalar(0.4)) < 1e-10);
    assert.deepEqual(f.arrow.position.toArray(), [0, 0, 0]);
    assert.deepEqual(f.helper.position.toArray(), [0, 0, 0]);
    assert.deepEqual(f.camera.quaternion.toArray(), heading.toArray());
    assert.equal(f.camera.fov, beforeFov);
  } } as unknown as WebGLRenderer;
  createPanoTravelRenderer(base, () => 0.16).render(f.scene, f.camera);
  assert.equal(draws, 1);
  for (const { root } of [f.outgoing, f.incoming]) {
    assert.deepEqual(root.position.toArray(), [0, 0, 0]);
    assert.deepEqual(root.matrixWorld.elements.slice(12, 15), [0, 0, 0]);
  }
  f.dispose();
});

test("transforms and exterior batching restore even if the GPU draw throws", () => {
  const f = fixture();
  f.outgoing.root.position.set(1, 2, 3);
  const position = f.outgoing.root.position.clone();
  const base = { render() { throw new Error("Context lost"); } } as unknown as WebGLRenderer;
  const renderer = createPanoTravelRenderer(base, () => 0.16, createExteriorRenderer(base));
  assert.throws(() => renderer.render(f.scene, f.camera), /Context lost/);
  assert.deepEqual(f.outgoing.root.position, position);
  assert.deepEqual(f.incoming.root.position.toArray(), [0, 0, 0]);
  f.dispose();
});

test("initial frames, reduced motion, balcony boundaries, gestures and completed arrivals do not translate", () => {
  const f = fixture();
  let moved = false;
  const base = { render() {
    moved = f.outgoing.root.position.length() > 0 || f.incoming.root.position.length() > 0;
  } } as unknown as WebGLRenderer;
  const motion = createPanoArrivalMotion();
  const renderer = motion.createRenderer(base);
  const target = { yaw: 2, pitch: -0.2 };
  motion.prepare(target, { allowTravel: false });
  renderer.render(f.scene, f.camera); assert.equal(moved, false);
  motion.setPreferences({ reducedMotion: true, compact: false });
  motion.prepare(target);
  renderer.render(f.scene, f.camera); assert.equal(moved, false);
  motion.setPreferences({ reducedMotion: false, compact: false });
  const old = motion.prepare(target);
  renderer.render(f.scene, f.camera); assert.equal(moved, true);
  motion.cancel();
  renderer.render(f.scene, f.camera); assert.equal(moved, false);
  const current = motion.prepare(target);
  assert.equal(motion.play({}, old), false);
  renderer.render(f.scene, f.camera); assert.equal(moved, true, "A stale completion cannot clear newer travel");
  motion.play({}, current);
  renderer.render(f.scene, f.camera); assert.equal(moved, false);
  motion.prepare(target); f.scene.remove(f.incoming.root);
  renderer.render(f.scene, f.camera); assert.equal(moved, false, "Initial/single views only reveal, never move");
  f.scene.add(f.incoming.root); f.dispose();
});

test("the installed PSV tiled adapter drives travel with native incoming-preview opacity", () => {
  const viewer = { config: {}, addEventListener() {}, removeEventListener() {} } as unknown as Viewer;
  const adapter = new EquirectangularTilesAdapter(viewer, { resolution: 64 });
  const data = { fullWidth: 8640, fullHeight: 4320, croppedWidth: 8640, croppedHeight: 4320,
    croppedX: 0, croppedY: 0, poseHeading: 0, posePitch: 0, poseRoll: 0 };
  const scene = new Scene();
  const camera = new PerspectiveCamera(); camera.updateMatrixWorld(true);
  const roots = [new Group(), new Group()];
  const shells = roots.map(root => {
    const shell = adapter.createMesh({ baseData: data } as never);
    adapter.setTexture(shell, { texture: new Texture(), panoData: { baseData: data }, panorama: {} } as never, true);
    root.add(shell); scene.add(root); return shell;
  });
  let progress = 0;
  const base = { render() {
    assert(Math.abs(roots[0].position.z - 1.6 * progress) < 1e-10);
    assert(Math.abs(roots[1].position.z + 0.8 * (1 - progress)) < 1e-10);
  } } as unknown as WebGLRenderer;
  const renderer = createPanoTravelRenderer(base, () => 0.16);
  for (progress of [0, 0.1, 0.25, 0.5, 0.75, 1]) {
    adapter.setTextureOpacity(shells[1], progress);
    renderer.render(scene, camera);
    for (const root of roots) assert.deepEqual(root.position.toArray(), [0, 0, 0]);
  }
  for (const shell of shells) {
    (shell.children[0] as Mesh<SphereGeometry, MeshBasicMaterial>).material.map!.dispose();
    adapter.disposeMesh(shell);
  }
  adapter.destroy();
});
