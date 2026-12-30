# AIRA masterplan video cache

The `/master-plan` route uses the latest public Cloudflare replacement:
`https://cdn.sthyra.com/RANAV/AIRA/Videos/AIRA_360_4K_30fps_scrub_gop3_45mbps_v4.mp4`.
It is 3840 x 2160, 30 fps, 360 frames and 12 seconds. The complete file is
67,361,533 bytes (67.36 MB / 64.24 MiB).
`lib/aira-masterplan-media.ts` owns its byte count, frame rate and content
revision (`8e3db769fca4`). Update these together when replacing the file.
The public URL includes that revision query; it bypasses private asset signing.
It also includes the stable delivery revision `&cors=20261230-1` to avoid stale
Cloudflare CORS cache entries. The content revision changes with the uploaded
MP4. Home warmup, native playback and
CacheStorage all share this exact revised URL. Redeploy to publish this change;
the running production deployment keeps its previous URL until then.
The home masterplan warmup shares the same URL. There is no local MP4 fallback.
The supplied `https://cdn.sthyra.com/RANAV/AIRA/Images/360.00000.avif` is the
CDN loading preview. The initial route loading screen and the active player both
use this same public URL, preloaded at high priority. It stays visible until the
video is ready, then fades out. Cross-origin video requests use anonymous CORS.

## Replacement encoding

The source is `Z:\360_final.mp4` (200,804,772 bytes, H.264, 4K, 360 frames).
The existing `scripts/encode-aira-masterplan-scrub.ps1` was used unchanged:

```powershell
powershell -NoProfile -File scripts/encode-aira-masterplan-scrub.ps1 -InputVideo 'Z:\360_final.mp4' -OutputVideo 'public/AIRA_360_4K_30fps_scrub_gop3_45mbps_v4.mp4'
```

- Two-pass libx264, slow preset, H.264 High / Level 5.1, 8-bit YUV 4:2:0.
- 45 Mbps target, 60 Mbps maximum, 120 Mbps buffer; actual 44.905 Mbps video.
- Constant 30 fps, GOP 3, scene-cut disabled, no B-frames. All 360 frames
  decode: 120 I/keyframes at indexes 0, 3, ... 357 and 240 P-frames.
- No audio/subtitle/data streams; metadata stripped; MP4 fast-start verified
  (`moov` before `mdat`). No source frames were dropped or duplicated.
- SHA-256: `8e3db769fca4d5f83f3bce54d1a0b643dd60f5b2c73dfc566076498f6413e022`.
- Current supplied first-frame fallback: public CDN `Images/360.00000.avif`,
  643,125 bytes. Neither `public/first-frame.avif` nor the older generated
  `public/aira-masterplan-v2-preview.avif` is selected by this route.

The replacement keeps the 360-frame timeline and four quarter-turn camera stops.
Its user-supplied horizontal FOV is **75 degrees**, applied to every camera in
`data/aira-masterplan-calibration.json`. Model alignment, camera poses, vertical
tilt and unit allowlists are unchanged. The processed MP4 upload copy is
Git-ignored and is not required at runtime; the AVIF preview also loads directly
from the CDN without requiring a local copy.

## Loading and storage

- The homepage now warms this same encoded-video cache after its intro and hero
  media have settled. A one-second delay plus an idle callback protects hero
  startup. Range fetches remain low priority, with no hidden video/extra decoder
  and no masterplan-download requirement in the home preloader.
- Speculation is skipped for Save-Data, 2G/3G and reported connections below
  2 Mbps. It pauses in hidden tabs and stops at the next chunk boundary when
  leaving home; the masterplan immediately resumes retained chunks. If the
  warmup completes first, entry opens the shared cached Blob without fetching
  the CDN video again. This improves startup but cannot guarantee zero lag on
  a cold/slow connection or instant navigation before warmup finishes.

- The player checks the dedicated `aira-masterplan-video-v1` CacheStorage
  cache before assigning any native video URL. The route has no video
  preload that could bypass this lookup.
- On a first visit, native playback can begin without waiting for the whole
  download. A shared downloader fetches the full MP4 in sequential 4 MiB
  HTTP ranges (17 requests for this file, including the short final chunk).
- Responses are checked for status, MIME, length, exposed Content-Range and
  consistent ETag. Partial chunks remain in memory for retry/resume; only
  the complete validated MP4 is persisted as a status-200 response.
- Hidden tabs pause at chunk boundaries and resume when visible. Active
  masterplan entry is explicit intent, so it is not blocked by Save-Data.
  Failed downloads retry up to three times. Requests time out after 90 seconds.
- The completed Blob URL is shared across stage remounts. A return visit
  restores the stored MP4 without a native-source request. Storage denial,
  quota errors or eviction fall back to memory/native playback.
- Source promotion waits for an idle, decoded camera stop. A single transient
  canvas still preserves that view while the same video element restores the
  exact time. Blob playback failure falls back to the original URL.
- Only the active desktop or compact stage is mounted; the hidden responsive
  layout no longer creates another video decoder. Other masterplan routes
  retain their existing non-AIRA loading paths.

This caches the **encoded MP4**, including every keyframe and inter-frame.
It does not pin decoded 4K frames in GPU memory, guarantee instant decoding,
or provide permanent offline storage. Browser storage can be evicted.
The first native opening and the full-file fetch can overlap some bytes.

## Diagnostics and checks

The existing video exposes `data-full-video-cache` (`loading`, `ready`,
`error`, `fallback`), `data-cached-bytes`, and a temporary
`data-masterplan-source-restoring` flag. No new visible UI is added.

```powershell
node node_modules/tsx/dist/cli.mjs --test lib/masterplan-video-cache.test.ts lib/masterplan-cached-video.test.ts
node node_modules/tsx/dist/cli.mjs --test lib/masterplan-warmup.test.ts lib/home-hero-loading.test.ts
node scripts/test-masterplan-warmup.mjs
node node_modules/tsx/dist/cli.mjs scripts/verify-aira-masterplan-cache.ts
# Verify production CORS against the updated local route before deploying:
node node_modules/tsx/dist/cli.mjs scripts/verify-aira-masterplan-cache.ts http://localhost:3000 https://ranav-aira.vercel.app
```

The `verify-aira-masterplan-cache.ts` command requires the local Next server on port 3000 (or pass an
origin argument). It verifies actual CDN HTTP ranges, CORS and reconstructed
bytes against the recorded full SHA-256, then checks a stored restore without
fetching. If a local MP4 upload copy exists, its bytes are also compared; it is
not required for cloud verification or deployment.
Its Cache-compatible store is in memory; it does not claim to exercise a
browser's actual storage quota/eviction implementation.

Initial local replacement verification: 46 focused cache/camera/highlight/mapping tests
passed. The real local HTTP range check rebuilt the then-current SHA-256 and
restored the Cache-compatible store without fetching. The route and matching
AVIF responded with HTTP 200. In Chrome, all four dots reached frames
1 / 91 / 181 / 271, and residence selection (502) and front-view hover (205)
continued to work over the replacement video.

The earlier v2 cloud switch was verified with full range reconstruction and a
live Chrome reload. The v3 HTTP verification rebuilt all 67,576,722 bytes in 17
range requests and matched the v3 SHA-256 and the local upload copy.
Production-origin CORS passed, the updated local route and preview returned 200,
and the Cache-compatible stored restore made no video fetch. The local MP4 is
optional. All 44 focused media/cache/camera/highlight/picking tests passed with
the new 75-degree FOV. This v3 check did not include a live-browser visual audit.

The v4 switch verified all 67,361,533 CDN bytes across 17 range requests against
the SHA-256 above and the local encoded upload copy. Production-origin CORS,
storage restore without a fetch, and the local route all passed. The CDN AVIF
returned 200 and decoded as 3840 x 2160 AV1. All 39 focused media, preview, cache,
camera, highlight and picking tests passed, as did ESLint and the production
build. Camera calibration and the 75-degree FOV are unchanged. No live-browser
visual audit was performed for this URL-only switch.

The subsequent home warmup passed 29 focused loading/cache tests and a real
Chrome test: all 17 ranges completed after home readiness, the masterplan then
decoded the warmed Blob without another CDN video request, only one homepage
video element existed, and Save-Data made no speculative video requests.
Browser evidence is in ignored `output/masterplan-warmup/audit.json`.
