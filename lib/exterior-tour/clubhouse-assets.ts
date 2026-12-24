// One public origin for clubhouse metadata, previews, tiles, and doorway detection.
// Never fall back to local panorama files in development or production.
export const AIRA_CLUBHOUSE_PANO_BASE_PATH =
  "https://cdn.sthyra.com/RANAV/AIRA/Panos/clubhouse-panos-v1";

// Defense in depth: the excluded frame must never become an automatic load target.
export function canAutomaticallyLoadPano(nodeId: string, basePath: string) {
  return basePath.replace(/\/+$/, "") !== AIRA_CLUBHOUSE_PANO_BASE_PATH ||
    nodeId !== "CLUBHOUSE_PANO_01_F0000";
}
