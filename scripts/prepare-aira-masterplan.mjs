import { mkdir, writeFile, stat } from 'node:fs/promises';
import { resolve } from 'node:path';
import { NodeIO, Logger } from '@gltf-transform/core';
import { ALL_EXTENSIONS, EXTTextureWebP } from '@gltf-transform/extensions';
import { dedup, flatten, join, instance, weld, simplifyPrimitive, prune, meshopt } from '@gltf-transform/functions';
import { MeshoptDecoder, MeshoptEncoder, MeshoptSimplifier } from 'meshoptimizer';
import { fork } from 'node:child_process';
import { Box3, Matrix4, Vector3, Quaternion } from 'three';

function sceneBounds(scene) {
  const result = new Box3();
  scene.traverse(node => {
    const mesh = node.getMesh(); if (!mesh) return;
    const local = new Box3();
    for (const primitive of mesh.listPrimitives()) {
      const p = primitive.getAttribute('POSITION');
      local.union(new Box3(new Vector3(...p.getMinNormalized([])), new Vector3(...p.getMaxNormalized([]))));
    }
    const world = new Matrix4().fromArray(node.getWorldMatrix());
    const batch = node.getExtension('EXT_mesh_gpu_instancing');
    if (!batch) { result.union(local.clone().applyMatrix4(world)); return; }
    for (let i = 0; i < batch.listAttributes()[0].getCount(); i++) {
      const position = new Vector3(...(batch.getAttribute('TRANSLATION')?.getElement(i, []) ?? [0, 0, 0]));
      const rotation = new Quaternion(...(batch.getAttribute('ROTATION')?.getElement(i, []) ?? [0, 0, 0, 1]));
      const scale = new Vector3(...(batch.getAttribute('SCALE')?.getElement(i, []) ?? [1, 1, 1]));
      result.union(local.clone().applyMatrix4(world.clone().multiply(new Matrix4().compose(position, rotation, scale))));
    }
  });
  return { min: result.min.toArray(), max: result.max.toArray() };
}

// Offline only. The full-resolution source is never shipped to the browser.
const source = process.argv[2];
if (!source) throw new Error('Usage: node scripts/prepare-aira-masterplan.mjs "path/to/source.glb" [overview|balanced|detail]');
const output = resolve('public/models/aira-masterplan');
const variants = [
  { id: 'overview', ratio: .045, error: .012, texture: 256 },
  { id: 'balanced', ratio: .14, error: .005, texture: 512 },
  { id: 'detail', ratio: .35, error: .0015, texture: 768 },
];
await mkdir(output, { recursive: true });
await Promise.all([MeshoptDecoder.ready, MeshoptEncoder.ready, MeshoptSimplifier.ready]);
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({
  'meshopt.decoder': MeshoptDecoder, 'meshopt.encoder': MeshoptEncoder,
});
for (const variant of variants.filter(v => !process.argv[3] || v.id === process.argv[3])) {
  console.log(`Preparing ${variant.id}...`);
  const document = await io.read(resolve(source));
  document.setLogger(new Logger(Logger.Verbosity.ERROR));
  const bounds = sceneBounds(document.getRoot().listScenes()[0]);
  // Existing GPU instances are retained. Join only compatible static geometry.
  const simplifier = { ...MeshoptSimplifier, simplify: (indices, positions, stride, count, error, flags) => MeshoptSimplifier.simplify(indices, positions, stride, count, error, [...flags, 'Prune', 'Permissive']) };
  await document.transform(dedup(), instance({ min: 2 }), weld());
  for (const mesh of document.getRoot().listMeshes()) {
    for (const primitive of mesh.listPrimitives()) {
      // Preserve coplanar terrain and paving seams: permissive collapse can
      // disturb interpolated normals and expose overlapping road surfaces.
      const surface = /turf|grass_d_|road|asphalt|paving|pavement|groundgravel|paversgrass/i.test(primitive.getMaterial()?.getName() ?? '');
      simplifyPrimitive(primitive, { simplifier: surface ? MeshoptSimplifier : simplifier, ratio: variant.ratio, error: surface ? .00001 : variant.error });
    }
  }
  await document.transform(flatten(), join(), prune());
  // Bound peak memory: process textures sequentially instead of 500+ in parallel.
  document.createExtension(EXTTextureWebP).setRequired(true);
  let texturePixels = 0;
  // Separate process prevents different Sharp/libvips versions imported by
  // glTF's image helpers from colliding with the app's Sharp DLL on Windows.
  const worker = fork(new URL('./aira-texture-worker.cjs', import.meta.url), { serialization: 'advanced', windowsHide: true });
  try {
    for (const texture of document.getRoot().listTextures()) {
      const result = await new Promise((resolve, reject) => {
        const onError = error => { cleanup(); reject(error); };
        const onExit = code => onError(new Error(`Texture worker exited: ${code}`));
        const onMessage = message => { cleanup(); if (message.error) reject(new Error(message.error)); else resolve(message); };
        const cleanup = () => { worker.off('message', onMessage); worker.off('error', onError); worker.off('exit', onExit); };
        worker.once('message', onMessage); worker.once('error', onError); worker.once('exit', onExit);
        worker.send({ image: Buffer.from(texture.getImage()), size: variant.texture });
      });
      texture.setImage(new Uint8Array(result.data)).setMimeType('image/webp');
      texturePixels += result.width * result.height;
    }
  } finally { worker.kill(); }
  await document.transform(meshopt({ encoder: MeshoptEncoder, level: 'medium' }));
  const file = resolve(output, `${variant.id}.glb`);
  await io.write(file, document);
  const root = document.getRoot();
  const triangles = root.listMeshes().reduce((sum, mesh) => sum + mesh.listPrimitives().reduce((n, p) => n + (p.getIndices()?.getCount() ?? p.getAttribute('POSITION').getCount()) / 3, 0), 0);
  const report = { ...variant, bytes: (await stat(file)).size, triangles, meshes: root.listMeshes().length, materials: root.listMaterials().length, texturePixels, estimatedTextureMiB: Math.round(texturePixels * 4 * 4 / 3 / 1048576), bounds };
  await writeFile(resolve(output, `${variant.id}.json`), JSON.stringify(report, null, 2));
  console.log(JSON.stringify(report));
}
