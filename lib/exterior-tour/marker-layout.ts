export type MapMarkerPoint = { id: string; x: number; y: number };

// Map dots are geographic anchors, never collision-layout items.
export function layoutMapMarkers<T extends MapMarkerPoint>(points: T[], width: number, height: number) {
  return points.map(point => ({ ...point, left: point.x * width, top: point.y * height }));
}

// Resolve overlapping invisible tap areas by distance, not DOM stacking order.
export function nearestMapMarker<T extends MapMarkerPoint>(points: T[], x: number, y: number, width: number, height: number) {
  return points.reduce<T | undefined>((nearest, point) => {
    const distance = Math.hypot(point.x * width - x, point.y * height - y);
    const previous = nearest ? Math.hypot(nearest.x * width - x, nearest.y * height - y) : Infinity;
    return distance < previous ? point : nearest;
  }, undefined);
}
