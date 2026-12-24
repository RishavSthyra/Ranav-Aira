import catalog from "@/data/aira-interior-tours.json";

// Exact public upload prefix. Local tiles are offline/upload copies, not a fallback.
export const AIRA_INTERIOR_PANO_BASE_PATH = catalog.assetRoot;

export function getAiraInteriorPanoBasePath(folder: string) {
  // Encode the folder only: encoding a whole URL would corrupt https:// and %20.
  return `${AIRA_INTERIOR_PANO_BASE_PATH}/${encodeURIComponent(folder)}`;
}

export function isPublicAiraInteriorAsset(input: string) {
  return input.startsWith(`${AIRA_INTERIOR_PANO_BASE_PATH}/`);
}
