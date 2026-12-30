// One public origin for clubhouse metadata, previews, tiles, and doorway detection.
// Never fall back to local panorama files in development or production.
export const AIRA_CLUBHOUSE_PANO_BASE_PATH =
  "https://cdn.sthyra.com/RANAV/AIRA/Panos/clubhouse-panos-v2";

// Only these replacement renders were supplied and verified on the CDN.
// Exported frames 0, 15 and 16 have no image; never prefetch or navigate to them.
export const AIRA_CLUBHOUSE_AVAILABLE_FRAMES = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14] as const;
const availableFrames = new Set<number>(AIRA_CLUBHOUSE_AVAILABLE_FRAMES);

// Defense in depth for startup, navigation and background prefetch.
export function canAutomaticallyLoadPano(nodeId: string, basePath: string) {
  if (basePath.replace(/\/+$/, "") !== AIRA_CLUBHOUSE_PANO_BASE_PATH) return true;
  const frame = /^CLUBHOUSE_PANO_01_F(\d{4})$/.exec(nodeId)?.[1];
  return frame !== undefined && availableFrames.has(Number(frame));
}
