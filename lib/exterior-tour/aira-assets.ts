// Public R2/CDN delivery only: local upload copies are not runtime dependencies.
export const AIRA_EXTERIOR_PANO_BASE_PATH = "https://cdn.sthyra.com/RANAV/AIRA/Panos/exterior-panos-v3";
export const AIRA_EXTERIOR_FRAME_COUNT = 28;

/** Exact supplied V3 folder names.
 * Keep camera/node identities independent of these asset filenames.
 */
export function getAiraExteriorPanoFolder(frame: number): string {
  if (!Number.isInteger(frame) || frame < 0 || frame >= AIRA_EXTERIOR_FRAME_COUNT) {
    throw new RangeError(`Unsupported AIRA exterior frame: ${frame}`);
  }
  return `exterior panos.${String(frame).padStart(5, "0")}`;
}
