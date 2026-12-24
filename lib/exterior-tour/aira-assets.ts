// Public Cloudflare delivery for metadata, previews and full-resolution tiles.
// Local V1 files are backups only, never a runtime fallback.
export const AIRA_EXTERIOR_PANO_BASE_PATH =
  "https://cdn.sthyra.com/RANAV/AIRA/Panos/exterior-panos-v1";

/** Exact supplied V1 folder names.
 * Keep camera/node identities independent of these asset filenames.
 */
export function getAiraExteriorPanoFolder(frame: number): string {
  if (!Number.isInteger(frame) || frame < 0 || frame > 50) {
    throw new RangeError(`Unsupported AIRA exterior frame: ${frame}`);
  }
  return `exterior panos.${String(frame).padStart(5, "0")}`;
}
