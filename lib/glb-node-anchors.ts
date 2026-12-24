import { Matrix4, Quaternion, Vector3 } from "three";
import type { Vector3Config } from "@/types/developer-config";

type GlbNode = {
  name?: string;
  matrix?: number[];
  translation?: [number, number, number];
  rotation?: [number, number, number, number];
  scale?: [number, number, number];
  children?: number[];
};

/** Read named node origins in GLB scene space, including all parent transforms.
 * Dummy mesh bounds are not anchors: the 3ds Max point is the node's origin. */
export function readGlbNodeAnchors(bytes: Uint8Array, names: readonly string[]): Vector3Config[] {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (bytes.byteLength < 20 || view.getUint32(0, true) !== 0x46546c67 ||
      view.getUint32(4, true) !== 2 || view.getUint32(8, true) !== bytes.byteLength ||
      view.getUint32(16, true) !== 0x4e4f534a) {
    throw new Error("Expected a complete GLB 2.0 with a JSON chunk.");
  }
  const jsonLength = view.getUint32(12, true);
  if (20 + jsonLength > bytes.byteLength) throw new Error("Truncated GLB JSON chunk.");
  const gltf = JSON.parse(new TextDecoder().decode(bytes.subarray(20, 20 + jsonLength))) as {
    scene?: number;
    scenes: { nodes: number[] }[];
    nodes: GlbNode[];
  };
  const wanted = new Set(names);
  const found = new Map<string, Vector3Config>();
  const visited = new Set<number>();
  const visit = (index: number, parent: Matrix4) => {
    const node = gltf.nodes[index];
    if (!node || visited.has(index)) throw new Error(`Invalid/repeated GLB node ${index}.`);
    visited.add(index);
    const local = node.matrix
      ? new Matrix4().fromArray(node.matrix)
      : new Matrix4().compose(
          new Vector3(...(node.translation ?? [0, 0, 0])),
          new Quaternion(...(node.rotation ?? [0, 0, 0, 1])),
          new Vector3(...(node.scale ?? [1, 1, 1])),
        );
    const world = parent.clone().multiply(local);
    if (node.name && wanted.has(node.name)) {
      if (found.has(node.name)) throw new Error(`Ambiguous GLB anchor ${node.name}.`);
      const point = new Vector3().setFromMatrixPosition(world);
      found.set(node.name, { x: point.x, y: point.y, z: point.z });
    }
    for (const child of node.children ?? []) visit(child, world);
  };
  const scene = gltf.scenes[gltf.scene ?? 0];
  if (!scene) throw new Error("Missing GLB scene.");
  for (const node of scene.nodes) visit(node, new Matrix4());
  return names.map(name => {
    const anchor = found.get(name);
    if (!anchor) throw new Error(`Missing GLB anchor ${name}.`);
    return anchor;
  });
}
