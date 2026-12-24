# AIRA clubhouse panorama delivery

The clubhouse walkthrough uses only this public Cloudflare CDN prefix:

`https://cdn.sthyra.com/RANAV/AIRA/Panos/clubhouse-panos-v1`

R2 bucket/key prefix: `sthyra-assets/RANAV/AIRA/Panos/clubhouse-panos-v1/`.

`lib/exterior-tour/clubhouse-assets.ts` supplies the shared base URL used by the scene catalog and floor-arrow detection. The initial preview, scene thumbnails, panorama metadata, 12K tiles, and neighbouring-panorama prefetch all use Cloudflare. `PanoAssetStore` keeps these public URLs intact instead of translating them into private Worker keys. There is no local clubhouse panorama fallback; other tours retain their existing delivery behaviour.

The local `public/clubhouse-panos-v1` directory remains unchanged as a backup. It is read only by preparation/verification tools, not used by the clubhouse viewer.

The starting panorama is frame 1 (`CLUBHOUSE PANO.00001`), with yaw 17.9671° and pitch -9.6122°. Frame 0 is excluded from the runtime node and scene lists entirely: no menu, directional navigation, previous/next control, autoplay, thumbnail, or prefetch can reach it. The tour now contains 50 panoramas (original frames 1–50); source frame IDs and camera coordinates stay unchanged. Source and uploaded files for frame 0 remain untouched as backups.

## Verification

Run `node scripts/verify-clubhouse-cloud.mjs` to check every object against the local source: 51 metadata files, 51 previews, and 6,528 image tiles (6,630 total). The audit checks HTTP 200, content type, CORS for the development origin, object size, and matching local MD5/R2 ETag for single-part image objects. Metadata is fetched and compared byte-for-byte, including 12,288 × 6,144 dimensions and a 16 × 8 tile grid. If an image ETag is not a matching single-part checksum, the script fetches and compares the entire object instead. No upload or deletion is performed.

Results are saved in `output/clubhouse-cloud-verification.json`. CORS verification covers `http://localhost:3000`; production origins must remain allowed by the bucket/CDN configuration.

`npx tsx --test lib/exterior-tour/pano.test.ts lib/exterior-tour/clubhouse-data.test.ts lib/exterior-tour/ground-pointer.test.ts` checks the 50-frame runtime catalog, exclusion of frame 0 from the navigation graph, tile URL generation, direct CDN delivery, cache behaviour, and exit arrows. The upload audit still checks all 51 source folders, including the unused backup frame.

With the development server running, `node scripts/test-clubhouse-pointer.mjs` checks entrance and exit markers, both route transitions without branded loading screens, the next/last clubhouse panoramas, mobile layout, and CDN-only metadata/preview/tile requests with no failed CDN responses.

## Loading performance

The December 23 profiling pass found that the closed scene menu still fetched previews
for 16 panoramas, while application tile warmups competed with the viewer's own
visible-tile queue. Cloudflare image responses were cache hits; missing uploads were
not the bottleneck in this test.

- Closed menu cards retain their navigation implementation but mount images only when open.
- Clubhouse preview and metadata requests start together; the initial preload uses matching anonymous CORS.
- The viewer alone streams visible full-resolution tiles. Duplicate active/sweep/neighbor
  tile warmups are disabled for the clubhouse. Adjacent previews warm at low priority
  after a 1.5-second head start for the active view, with cancellation on scene changes.
- The clubhouse base preview is no longer artificially blurred while tiles arrive.
- The shared PSV cache is capped at six panorama groups (not 320 individual tiles).
  Its expiry is correctly expressed as 600 seconds, and old groups are purged on arrival.

Run `node scripts/profile-clubhouse-loading.mjs after` with the dev server running.
It starts a fresh headless Chrome profile, samples startup plus ten seconds, then a
scene change plus five seconds. It asserts no hidden menu image downloads, no off-scene
startup tiles, full 12K resolution, CDN success, and exclusion of frame 0.
Reports go to `output/clubhouse-loading-<label>.json`.

The first before/after sample reduced initial pano traffic from 12.0 MB to 6.4 MB,
requests from 59 to 36, and fetched panorama folders from 16 to 2. Viewer-ready time
was 5.58 s versus 4.33 s; the tested scene change was 1.58 s versus 1.03 s.
The repeat verification kept the same 6.4 MB / 36 requests, with 4.72 s to ready
and a 1.54 s scene change, so timing improvements should not be treated as fixed.
These are local development measurements with software WebGL, not production timing
guarantees; network, GPU and CDN warmth affect timings. Source images, Cloudflare-only
delivery, the requested starting view and the logo loading animation are unchanged.
