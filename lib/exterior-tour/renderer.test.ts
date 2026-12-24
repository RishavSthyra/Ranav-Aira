import test from "node:test";
import assert from "node:assert/strict";
import { BufferGeometry, Mesh, MeshBasicMaterial, PerspectiveCamera, Scene, type WebGLRenderer } from "three";
import { batchPanoramaGroups, createExteriorRenderer } from "./renderer";

test("batching preserves vertex ranges and only merges identical adjacent materials", () => {
  const a = new MeshBasicMaterial();
  const b = new MeshBasicMaterial();
  const groups = [
    {start:0,count:3,materialIndex:0}, {start:3,count:6,materialIndex:1},
    {start:9,count:6,materialIndex:2}, {start:15,count:6,materialIndex:3},
    {start:30,count:6,materialIndex:3},
  ];
  const snapshot = structuredClone(groups);
  assert.deepEqual(batchPanoramaGroups(groups, [a,a,b,a]), [
    {start:0,count:9,materialIndex:0}, {start:9,count:6,materialIndex:2},
    {start:15,count:6,materialIndex:3}, {start:30,count:6,materialIndex:3},
  ]);
  assert.deepEqual(groups, snapshot);
  a.dispose(); b.dispose();
});

test("renderer restores adapter groups and refreshes its cache when a new tile loads", () => {
  const geometry = new BufferGeometry();
  const a = new MeshBasicMaterial();
  const b = new MeshBasicMaterial();
  const materials = Array.from({length:128}, () => a);
  for (let i=0;i<128;i++) geometry.addGroup(i*6,6,i);
  const original = geometry.groups;
  const scene = new Scene();
  scene.add(new Mesh(geometry, materials));
  const counts: number[] = [];
  let shouldThrow = false;
  const renderer = createExteriorRenderer({render: () => {
    counts.push(geometry.groups.length);
    assert.equal(geometry.groups.reduce((sum, group) => sum+group.count,0),768);
    if (shouldThrow) throw new Error("render failure");
  }} as unknown as WebGLRenderer);
  const camera = new PerspectiveCamera();
  renderer.render(scene,camera);
  assert.equal(geometry.groups, original);
  materials[64] = b;
  renderer.render(scene,camera);
  renderer.render(scene,camera);
  assert.deepEqual(counts,[1,3,3]);
  assert.equal(geometry.groups, original);
  shouldThrow = true;
  assert.throws(() => renderer.render(scene,camera), /render failure/);
  assert.equal(geometry.groups, original);
  geometry.dispose(); a.dispose(); b.dispose();
});
