export const AIRA_BALCONY_LEGACY_CDN_BASE_PATH = "https://cdn.sthyra.com/RANAV/AIRA/Panos/aira-balcony-panos-v1";
export const AIRA_BALCONY_V2_CDN_BASE_PATH = "https://cdn.sthyra.com/RANAV/AIRA/Panos/aira-balcony-panos-v2";
// Verified cloud copy in development and production; no local fallback.
export const AIRA_BALCONY_PANO_BASE_PATH = AIRA_BALCONY_V2_CDN_BASE_PATH;

export function isPublicAiraBalconyAsset(input: string) {
  return [AIRA_BALCONY_LEGACY_CDN_BASE_PATH, AIRA_BALCONY_V2_CDN_BASE_PATH]
    .some(base => input.startsWith(`${base}/`));
}
