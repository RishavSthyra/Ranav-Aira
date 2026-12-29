# AIRA masterplan video cache

The `/master-plan` route uses the latest public Cloudflare replacement:
`https://cdn.sthyra.com/RANAV/AIRA/Videos/AIRA_360_4K_30fps_scrub_gop3_45mbps_v3.mp4`.
It is 3840 x 2160, 30 fps, 360 frames and 12 seconds. The complete file is
67,576,722 bytes (67.58 MB / 64.45 MiB).
`lib/aira-masterplan-media.ts` owns its byte count, frame rate and content
revision (`31021bc3f7bb`). Update these together when replacing the file.
The public URL includes that revision query; it bypasses private asset signing.
It also includes the stable delivery revision `&cors=20261229-1` to avoid stale
Cloudflare CORS cache entries. The content revision changes with the uploaded
MP4. Home warmup, native playback and
CacheStorage all share this exact revised URL. Redeploy to publish this change;
the running production deployment keeps its previous URL until then.
The home masterplan warmup shares the same URL. There is no local MP4 fallback.
The supplied `public/first-frame.avif` is the local loading preview, independent
of the MP4 upload. The initial route loading screen and the active player both
use `/first-frame.avif`, preloaded at high priority. It stays visible until the
video is ready, then fades out. Cross-origin video requests use anonymous CORS.

## Replacement encoding

The source is `Z:\360.mp4` (193,620,705 bytes, H.264, 4K, 360 frames).
The existing `scripts/encode-aira-masterplan-scrub.ps1` was used unchanged:

```powershell
powershell -NoProfile -File scripts/encode-aira-masterplan-scrub.ps1 -InputVideo 'Z:\360.mp4' -OutputVideo 'public/AIRA_360_4K_30fps_scrub_gop3_45mbps_v3.mp4'
```

- Two-pass libx264, slow preset, H.264 High / Level 5.1, 8-bit YUV 4:2:0.
- 45 Mbps target, 60 Mbps maximum, 120 Mbps buffer; actual 45.049 Mbps video.
- Constant 30 fps, GOP 3, scene-cut disabled, no B-frames. All 360 frames
  decode: 120 I/keyframes at indexes 0, 3, ... 357 and 240 P-frames.
- No audio/subtitle/data streams; metadata stripped; MP4 fast-start verified
  (`moov` before `mdat`). No source frames were dropped or duplicated.
- SHA-256: `31021bc3f7bbe58fb170507ffd823494f766c69f5b198c61a6cd6bb963f32524`.
- Current supplied first-frame fallback: `public/first-frame.avif`,
  3840 x 2160, 644,835 bytes. The older generated
  `public/aira-masterplan-v2-preview.avif` is no longer selected by this route.

The replacement keeps the 360-frame timeline and four quarter-turn camera stops.
Its user-supplied horizontal FOV is **75 degrees**, applied to every camera in
`data/aira-masterplan-calibration.json`. Model alignment, camera poses, vertical
tilt and unit allowlists are unchanged. The processed MP4 upload copy is
Git-ignored and is not required at runtime; the supplied AVIF preview is retained
and is not ignored.

## Loading and storage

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
node node_modules/tsx/dist/cli.mjs scripts/verify-aira-masterplan-cache.ts
# Verify production CORS against the updated local route before deploying:
node node_modules/tsx/dist/cli.mjs scripts/verify-aira-masterplan-cache.ts http://localhost:3000 https://ranav-aira.vercel.app
```

The second command requires the local Next server on port 3000 (or pass an
origin argument). It verifies actual CDN HTTP ranges, CORS and reconstructed
bytes against the recorded full SHA-256, then checks a stored restore without
fetching. If a local MP4 upload copy exists, its bytes are also compared; it is
not required for cloud verification or deployment.
Its Cache-compatible store is in memory; it does not claim to exercise a
browser's actual storage quota/eviction implementation.

Initial local replacement verification: 46 focused cache/camera/highlight/mapping tests
passed. The real local HTTP range check rebuilt the exact SHA-256 above and
restored the Cache-compatible store without fetching. The route and matching
AVIF responded with HTTP 200. In Chrome, all four dots reached frames
1 / 91 / 181 / 271, and residence selection (502) and front-view hover (205)
continued to work over the replacement video.

The earlier v2 cloud switch was verified with full range reconstruction and a
live Chrome reload. The v3 HTTP verification rebuilt all 67,576,722 bytes in 17
range requests and matched the updated SHA-256 above and the local upload copy.
Production-origin CORS passed, the updated local route and preview returned 200,
and the Cache-compatible stored restore made no video fetch. The local MP4 is
optional. All 44 focused media/cache/camera/highlight/picking tests passed with
the new 75-degree FOV. This v3 check did not include a live-browser visual audit.
