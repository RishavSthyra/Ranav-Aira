import nodes from "./TULA Landscape 2026-10-15_pano_walkthrough_data.json";

// Same numeric order as buildExteriorTourGraph, used by the visible X / 251
// counter. Counter 1 is F0000, so counter 50 is F0049, not F0050.
const trail = [...nodes].sort((a, b) =>
  Number(a.id.match(/F(\d+)$/)?.[1]) - Number(b.id.match(/F(\d+)$/)?.[1]),
);

export function getExteriorTrailStop(number: number) {
  if (!Number.isInteger(number) || number < 1 || number > trail.length) {
    throw new Error("Invalid exterior trail number: " + number);
  }
  const node = trail[number - 1];
  const frame = Number(node.id.match(/F(\d+)$/)?.[1]);
  return { node, frame, coordinate: { x: node.x / 100, y: -node.y / 100 } };
}
