import { EXTERIOR_MINIMAP_ARTWORK_ANCHORS, EXTERIOR_MINIMAP_IMAGE_LAYOUT, EXTERIOR_MINIMAP_PROJECTION as p, type ExteriorMinimapLocation } from "@/data/exteriorMinimap";

/** Feature centres on the artwork, matched to the showroom minimap. */
export function exteriorMinimapLocationPoint(location: ExteriorMinimapLocation) {
  const anchor = EXTERIOR_MINIMAP_ARTWORK_ANCHORS[location.id];
  return anchor
    ? { x: anchor[0] / 1600, y: anchor[1] / 900 }
    : projectExteriorMinimap(location.coordinate);
}

/** Shared by controller dots, display dots and the live camera marker. */
export function projectExteriorMinimap(coordinate: { x: number; y: number }) {
  return {
    x: coordinate.x * p.left.x + coordinate.y * p.left.y + p.left.offset,
    y: coordinate.x * p.top.x + coordinate.y * p.top.y + p.top.offset,
  };
}

/** CSS angle for an UP-facing arrow. Map coordinates invert source-world Y. */
export function exteriorMinimapHeading(forward: { x: number; y: number }) {
  const dx = (forward.x * p.left.x - forward.y * p.left.y) * EXTERIOR_MINIMAP_IMAGE_LAYOUT.width;
  const dy = (forward.x * p.top.x - forward.y * p.top.y) * EXTERIOR_MINIMAP_IMAGE_LAYOUT.height;
  return Math.atan2(dx, -dy);
}
