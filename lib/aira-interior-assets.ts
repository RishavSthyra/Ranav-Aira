import catalog from "@/data/aira-interior-tours.json";

// Stacks 01-03 retain the original CDN root; 04/05 use the uploaded v2 root.
// Both are public and CDN-only in every environment, without a local fallback.
export const AIRA_INTERIOR_PANO_BASE_PATH = catalog.assetRoot;
export const AIRA_INTERIOR_V2_PANO_BASE_PATH = "https://cdn.sthyra.com/RANAV/AIRA/Panos/aira-interior-panos-v2";

export function getAiraInteriorPanoBasePath(folder: string, assetRoot = AIRA_INTERIOR_PANO_BASE_PATH) {
  // Encode the folder only: encoding a whole URL would corrupt https:// and %20.
  return `${assetRoot}/${encodeURIComponent(folder)}`;
}

export function isPublicAiraInteriorAsset(input: string) {
  return [AIRA_INTERIOR_PANO_BASE_PATH, AIRA_INTERIOR_V2_PANO_BASE_PATH]
    .some(base => input.startsWith(`${base}/`));
}
