# AIRA clubhouse panorama delivery

The clubhouse walkthrough uses only this public Cloudflare CDN prefix:

`https://cdn.sthyra.com/RANAV/AIRA/Panos/clubhouse-panos-v2`

R2 bucket/key prefix: `sthyra-assets/RANAV/AIRA/Panos/clubhouse-panos-v2/`.

`lib/exterior-tour/clubhouse-assets.ts` supplies the shared base URL used by the scene catalog and floor-arrow detection. The initial preview, scene thumbnails, panorama metadata, full-resolution tiles, and neighbouring-panorama prefetch all use Cloudflare. `PanoAssetStore` keeps these public URLs intact instead of translating them into private Worker keys. There is no local or V1 clubhouse panorama fallback; other tours retain their existing delivery behaviour.

The local `public/clubhouse-panos-v2` upload copy and `CLUBHOUSE NEW LOBBY PANO`
originals are Git-ignored and are not read by the runtime viewer. They can be
archived or removed after the CDN audit; no local media are needed to build or
run the site. Camera coordinates remain in the checked-in JSON, not that folder.

The source is `data/RANAV ATRA GROUND FLOOR INTERIOR NEW LOBBY_pano_walkthrough_data.json`.
Its positions, headings and orientation vectors are preserved. The tour contains
the **14 supplied renders, frames 1–14**, in `CLUBHOUSE 01.00001` through
`CLUBHOUSE 01.00014`. Exported frames **0, 15 and 16 have no render** and are
excluded from menus, navigation, thumbnails and prefetch. A shared frame
allowlist enforces this without scanning the filesystem.

Entry remains frame 1, looking toward reception at yaw 17.9671° / pitch -9.6122°.
The entrance preview was inspected for the replacement layout. Its return-to-
exterior marker remains behind the camera at the glass entrance; the V1 exit
bearings for frames 2/4/16/17 are not reused in unrelated replacement rooms.
All four movement arrows and the shared exterior-style top navigation remain.

Bottom-left captions and the scene menu use the per-frame room names and
descriptions in `data/airaClubhouseLocations.ts`, reviewed against all available
replacement previews. For example, frame 2 is **Billiards Lounge**, not Scene 02.
Names follow the camera's location even when the visitor turns toward a doorway.
Every available frame must have a label; missing labels fail instead of showing
a generic scene counter. Camera coordinates, image URLs and navigation are
independent of this copy.

## Verification

Run `node scripts/verify-clubhouse-v2-cloud.mjs` after preparing the upload
manifest with `node scripts/verify-clubhouse-v2-panos.mjs`. The cloud audit uses
`output/clubhouse-v2/upload-manifest.json`, not local image files. It downloads
all **1,820 objects** (14 metadata files, 14 previews, 1,792 tiles), verifies each
SHA-256 and byte length, decodes every JPEG, and validates the 8,640 × 4,320
resolution / 16 × 8 grid / 540 × 540 tile contract. Previews are 2,000 × 1,000.
The source renders are this resolution; they are not upscaled to 12K.
There are no uploads or remote mutations in either verifier.

The 2026-12-30 audit passed **all 1,820 objects, 145,190,436 bytes**, with zero
failures. All objects permit the production origin `https://ranav-aira.vercel.app`;
all 14 metadata endpoints were also checked with `http://localhost:3000`.
Results are in `output/clubhouse-v2/cloud-verification.json` (Git-ignored).

`npx tsx --test lib/exterior-tour/pano.test.ts lib/exterior-tour/clubhouse-data.test.ts lib/exterior-tour/ground-pointer.test.ts lib/exterior-tour/walkthrough-layout.test.ts`
checks the 14-frame runtime catalog, exclusion of unavailable frames, tile URL
generation, direct CDN delivery, error behavior without local/V1 fallback,
cache behavior, the entry exit marker and unchanged movement/navigation controls.
These offline tests do not require generated local media. The full cloud audit
above checks actual uploaded content separately.

The older `verify-clubhouse-cloud.mjs`, `test-clubhouse-pointer.mjs` and
`profile-clubhouse-loading.mjs` scripts document the V1 50-scene tour; they are
not V2 verification tools. A new live-browser walkthrough was not performed for
this switch; CDN fetches, image decoding and automated runtime tests were used.

## Loading performance (historical V1 measurements)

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
