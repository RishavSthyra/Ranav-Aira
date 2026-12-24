import { buildExteriorTourGraph } from "@/lib/exterior-tour/nodes";
import type { ExteriorPanoNodeSource } from "@/lib/exterior-tour/types";

export const isUnitBalconyNode = (id: string) => id.startsWith("unit_balcony_");

// New balcony images have room labels but no camera-coordinate export. Keep
// every existing indoor neighbor exactly as before, adding only explicit
// door connections. Never let approximate balcony coordinates create shortcuts.
export function buildInteriorTourGraph(nodes: ExteriorPanoNodeSource[]) {
  const interior = buildExteriorTourGraph(nodes.filter(node => !isUnitBalconyNode(node.id)));
  const balconies = buildExteriorTourGraph(nodes.filter(node => isUnitBalconyNode(node.id))).nodes
    .map(node => ({ ...node, neighbors: [], nearestDistance: interior.medianNearestDistance }));
  const combined = [...interior.nodes, ...balconies];
  return { ...interior, nodes: combined, byId: Object.fromEntries(combined.map(node => [node.id, node])),
    order: combined.map(node => node.id) };
}
