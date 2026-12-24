export const AIRA_BALCONY_PANO_BASE_PATH = "https://cdn.sthyra.com/RANAV/AIRA/Panos/aira-balcony-panos-v1";

export function isPublicAiraBalconyAsset(input: string) {
  return input.startsWith(`${AIRA_BALCONY_PANO_BASE_PATH}/`);
}
