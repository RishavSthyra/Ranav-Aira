# AIRA amenity videos

The `/amenities` gallery now uses the eight supplied AIRA clips, replacing the previous TULA catalog. Page rendering and background video warmup both read `data/amenitiesPage.json`.

## Assets and encoding

- Unmodified originals: `public/aira amenities/*.mp4` (200,934,540 bytes).
- Local optimized backup: `public/aira-amenities/amenity-videos/*.mp4` (16,169,868 bytes, 91.95% smaller).
- Full-resolution first-frame previews: `public/aira-amenities/first-frames/*.avif` (6,030,222 bytes).
- Source-to-output mapping: `data/airaAmenitySources.json`.
- Generated encoding/verification report: `output/aira-amenities-encoding.json`.

Videos match the documented Laurels encoding settings: Intel Quick Sync `hevc_qsv`, `veryslow`, ICQ 34, HEVC Main 10, `hvc1` MP4, `p010le` encoder input, and fast-start metadata. They retain 3840 × 2160, 24 fps, and all original frames. Billiards and Sit-out have 97 frames (4.041667 seconds); the other six clips have 121 frames (5.041667 seconds). The originals have no audio streams. The source is 8-bit; conversion to a 10-bit encoding format does not recover additional source colour precision.

AVIF previews are extracted from each original's first frame using SVT-AV1, preset 4, CRF 14, 10-bit 4:2:0. The existing gallery controls, auto-advance, poster fallback, and warmup logic are unchanged. The gallery header uses AIRA's existing logo.

The gallery and background warmup use **Cloudflare only**, with no local media fallback:

- Videos: `https://cdn.sthyra.com/RANAV/AIRA/Videos/amenity-videos/<slug>.mp4`
- Previews: `https://cdn.sthyra.com/RANAV/AIRA/Images/first-frames/<slug>.avif`

The catalog contains the absolute CDN URLs, which the shared resolver passes through unchanged. Local originals and optimized copies remain untouched as backups; they are not requested by the page. HEVC playback requires a browser/device with HEVC support; the Cloudflare AVIF poster remains visible if video decoding is unavailable. No H.264 fallback is generated in this matching-profile batch.

## Reproduction and checks

Run `node scripts/prepare-aira-amenities.mjs` to generate missing outputs with FFmpeg and Intel QSV. Existing outputs are not overwritten; they are verified instead. Run with `--verify-only` to validate without encoding. Verification checks codec/profile/tag, resolution, frame rate, frame count, duration, preview dimensions, and full video decoding.

`npx tsx --test lib/aira-amenities.test.ts` checks catalog completeness, source preservation, Cloudflare-only URL resolution, and encoding audit totals.

`node scripts/verify-aira-amenities-cloud.mjs` downloads all 16 CDN objects read-only, verifies status, content type, CORS, byte length and SHA-256 against the verified local copies, and tests byte-range support on all eight videos. Its report is saved to `output/aira-amenities-cloud-verification.json`.

With the development server on port 3000, `node scripts/test-aira-amenities.mjs` checks all eight CDN clips actually decode and play in Chrome, verifies matched posters, tests CDN byte-range delivery, captures desktop/mobile screenshots, and checks that neither local amenity media nor the old TULA amenity media is requested.
