export const EXTERIOR_PANO_CDN_BASE_PATH =
  "TULA/Panos/exterior-pano-v3";

export const EXTERIOR_INITIAL_PANO_FOLDER = "PANO.00000";

export const EXTERIOR_INITIAL_PREVIEW_KEY =
  `${EXTERIOR_PANO_CDN_BASE_PATH}/${EXTERIOR_INITIAL_PANO_FOLDER}/preview.jpg`;

// R2 v3 is verified and shared by development and production. Local source
// images and generated tiles are not required to run the walkthrough.
export function getExteriorPanoBasePath() {
  return EXTERIOR_PANO_CDN_BASE_PATH;
}

export function resolveExteriorPanoAsset(key: string, basePath: string) {
  const prefix = `${EXTERIOR_PANO_CDN_BASE_PATH}/`;
  return key.startsWith(prefix)
    ? `${basePath.replace(/\/+$/, "")}/${key.slice(prefix.length)}`
    : key;
}

export function getPublicExteriorAssetBase(basePath: string) {
  if (/^(?:https?:\/\/|\/(?!\/))/i.test(basePath)) {
    return basePath.replace(/\/+$/, "");
  }
  return `https://cdn.sthyra.com/${basePath.replace(/^\/+|\/+$/g, "")}`;
}
