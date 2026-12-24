// Public Cloudflare copy of the replacement, encoded with the existing GOP3 profile.
// Change this content revision and byte count together when replacing the MP4.
export const AIRA_MASTERPLAN_VIDEO_SHA256 = "ae23fa3d9aabc2d365c051bc1348be7d1ca71a14744e5c0df8b3d05b06cfb74b";
// Stable delivery revision bypasses the CDN entry cached before production CORS
// was enabled. Keep the content hash/bytes unchanged: this is the same MP4.
export const AIRA_MASTERPLAN_VIDEO_PATH =
  "https://cdn.sthyra.com/RANAV/AIRA/Videos/AIRA_360_4K_30fps_scrub_gop3_45mbps_v2.mp4?v=ae23fa3d9aab&cors=20261224-1";
export const AIRA_MASTERPLAN_VIDEO_KEY = AIRA_MASTERPLAN_VIDEO_PATH;
export const AIRA_MASTERPLAN_FALLBACK_IMAGE_KEY = "local:first-frame.avif";
export const AIRA_MASTERPLAN_VIDEO_BYTES = 67_046_845;
export const AIRA_MASTERPLAN_VIDEO_FPS = 30;
export const AIRA_MASTERPLAN_VIDEO_FRAMES = 360;

