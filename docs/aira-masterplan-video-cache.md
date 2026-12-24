# AIRA masterplan video cache

The `/master-plan` route uses the CDN-hosted GOP3 AIRA MP4, 3840 x 2160,
30 fps, 360 frames and 12 seconds. The complete file is 67,121,014 bytes.
`lib/aira-masterplan-media.ts` owns its byte count, frame rate and content
revision (`b22e2bdbffd2`). Update these together when replacing the file.
The source is `https://cdn.sthyra.com/RANAV/AIRA/Videos/AIRA_360_4K_30fps_scrub_gop3_45mbps.mp4`
with the content revision query. Native video uses anonymous CORS so the
camera-preserving snapshot also works with the CDN source.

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
```

The second command requires the local Next server on port 3000 (or pass an
origin argument). It verifies actual HTTP ranges and reconstructed bytes
against the local MP4, then checks a stored restore without fetching.
Its Cache-compatible store is in memory; it does not claim to exercise a
browser's actual storage quota/eviction implementation.
