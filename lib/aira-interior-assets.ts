import catalog from "@/data/aira-interior-tours.json";

// All five stacks use their numbered folders in the uploaded v2 CDN root.
// Local v3 is only the unit 01-03 upload copy, never a runtime fallback.
export const AIRA_INTERIOR_PANO_BASE_PATH = catalog.assetRoot;
export const AIRA_INTERIOR_V2_PANO_BASE_PATH = AIRA_INTERIOR_PANO_BASE_PATH;

export function getAiraInteriorPanoBasePath(folder: string, assetRoot = AIRA_INTERIOR_PANO_BASE_PATH) {
  // Encode the folder only: encoding a whole URL would corrupt https:// and %20.
  return `${assetRoot}/${encodeURIComponent(folder)}`;
}

export function isPublicAiraInteriorAsset(input: string) {
  return input.startsWith(`${AIRA_INTERIOR_PANO_BASE_PATH}/`);
}
