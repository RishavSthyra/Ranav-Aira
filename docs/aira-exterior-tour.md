# AIRA exterior walkthrough

## Current batch — December 30, 2026

The active route now uses all **28 frames (0–27)** from
`data/Whitefield_5km_Landscape_2026_03_VantageFixed_pano_walkthrough_data.json`
and the matching PNGs in root `12k/`. All exported IDs, coordinates, vectors and
angles are preserved; filename suffixes map directly to the corresponding frame.

Runtime delivery is **cloud-only** from
`https://cdn.sthyra.com/RANAV/AIRA/Panos/exterior-panos-v3/`.
The original PNGs and generated tiles are Git-ignored offline/upload copies, not
deployment dependencies. The preview preload, scene images, metadata and tiles
all use this public CDN directly, without signing or a local fallback.
There is no fallback to V1/V2. Each 12,288 x 6,144 panorama has a 2000 x 1000
preview plus 128 JPEG 4:4:4 quality-95 tiles (16 x 8, each 768 x 768): 3,584 tiles
total. Generation and full tile decoding were verified.

Camera height is now 213 cm and adjacent gaps range from 3.02 to 14.01 m.
Arrow navigation follows adjacent authored route cameras plus the explicitly
reviewed paved junctions in `data/airaExteriorRoadLinks.ts`, with a 70-degree
direction cone. This permits the visible driveway at frame 3 while preventing
false nearest-neighbour fence/building crossings. Straight-route
rings still skip stops, but their visible floor cue stays within 6 m. Rings,
clubhouse doorway pointers, all nine minimap destinations, 28 map camera anchors
and bottom-left location names are remapped to this batch. Initial viewer yaw is
0 degrees, pitch 3.0233 degrees; the world orientation remains unmodified.

```powershell
$env:PANO_INPUT='./12k'
$env:PANO_OUTPUT='./public/exterior-panos-v3'
npx tsx scripts/generate-panos.ts
node scripts/verify-aira-exterior-local.mjs
node scripts/verify-aira-exterior-v3-cloud.mjs
node scripts/test-exterior-ground-rings.mjs --all --navigation
node scripts/test-exterior-ground-rings.mjs --junctions-only
```

Verification: all 3,584 tiles fully decoded; all 28 scenes and 54 ring views
reviewed in Chrome; all 27 consecutive forward-arrow moves and nine minimap
destinations passed, including a mobile ring tap. Final clubhouse and ramp
framing was separately rechecked using `--pois-only`. No missing local pano
responses or browser exceptions were recorded. Fifty focused regression tests,
ESLint and the production build passed. The final POI adjustment changes only
destination frame/view-angle data, not rendering or camera calibration.
The later driveway-junction fix was reproduced at frame 3 facing world west;
six real forward-arrow clicks verified both directions of the three approved
road links. A regression test scans every camera/direction to reject all
unreviewed proximity connections.

The cloud switch audit fetches all 3,640 objects (28 metadata files, 28 previews
and 3,584 tiles), compares their SHA-256 hashes with the upload copies, decodes
every image and checks production CORS. Metadata CORS is also checked for
localhost. The browser ring test blocks local pano URLs and rejects any exterior
request outside the V3 CDN prefix. Runtime and unit tests do not require the
local upload folder; deleting it after verification does not break the tour.
All 3,640 CDN objects passed this audit with no mismatches. The cloud-only browser
check loaded high-resolution tiles at frames 0, 3 and 27, clicked a jump ring and
completed a real mobile tap while local pano paths were blocked. Forty-three
focused unit tests, ESLint and TypeScript checks passed after the switch.

## Historical V1/CDN configuration (superseded)

The `/exterior-walkthrough` route uses
`data/Aira by Ranav - Final Assets Relinked - Optimized Instanced Landscape - Restored Forest Sizes_pano_walkthrough_data.json`
and the V1 tiled panoramas on Cloudflare:

`https://cdn.sthyra.com/RANAV/AIRA/Panos/exterior-panos-v1`

R2 prefix: `sthyra-assets/RANAV/AIRA/Panos/exterior-panos-v1/`.

The confirmed mapping is **JSON frames 0–50 → the 51 supplied V1 folders**,
one-to-one (not every other frame), named `exterior panos.00000`–
`exterior panos.00050`.
`lib/exterior-tour/aira-assets.ts` records these exact filenames.
The current export contains exactly these 51 frames; every position is included.
It replaces `AIRA EXTERIOR COOD 2.json`, including the updated coordinates,
facing axes, yaw angles, and forward/right/left vectors. The panorama images
use the V1 render set again; V2 remains on disk but is not selected.

`data/airaExteriorTour.ts` preserves the supplied IDs, coordinates, orientation,
and image filenames; an explicit `panoId` maps each node to its tiled folder.
Scene 01 opens at the approved viewer yaw **−2.864°**, pitch **3.0233°**.
This camera framing override does not change the source world orientation or navigation vectors.
Each scene has a preview and 128 JPEG tiles (16 × 8, 768 × 768) retaining
the supplied 12,288 × 6,144 resolution. The existing preview-first viewer,
tile prioritization, neighboring-scene warmup, and transitions remain in use.

The tour, initial preview preload, scene thumbnails, metadata and full-resolution
tiles use the public Cloudflare URLs directly, without private Worker signing or
local fallback. `public/exterior-panos-v1` is retained only as a source backup for
offline verification; deployments do not need these 6,630 local panorama files.
No panorama assets have been deleted. V2 remains inactive.

Shortcuts are numbered Scene 01–51. The previous project's amenity mapping and
minimap are not used: an AIRA map, calibrated coordinates, and named scene
mapping are needed to restore those accurately. Interior tours are unchanged.

## Rotation performance

The exterior viewer uses a 64-segment sphere (mesh detail only; the original
12K panorama tiles remain unchanged). `lib/exterior-tour/renderer.ts` uses
PSV's public custom-renderer hook to combine adjacent draw ranges that share
the exact same tile material. Original groups are restored after each render
so asynchronous tile UV updates and scene transitions keep working. The
batch cache invalidates when tile materials change and uses weak references.

The pano debug screen and live debug readout updates are disabled in every
environment, including development. Camera movement itself is not throttled.

For a repeatable drag benchmark in the local headless Chrome test:

```powershell
$env:TEST_EXTERIOR_PERF='only'
node scripts/test-aira-exterior-panos.mjs
Remove-Item Env:TEST_EXTERIOR_PERF
```

These browser measurements use software rendering and are comparative, not
a prediction of hardware FPS. The first before/after run reduced draw calls
per sampled frame from about 2,050 to 133; median frame interval was 233 ms
before and 33 ms after. Hardware, background load, and newly streamed tiles
affect timing.

Verify with:

```powershell
node node_modules/tsx/dist/cli.mjs --test lib/exterior-tour/aira-data.test.ts lib/exterior-tour/pano.test.ts lib/exterior-tour/renderer.test.ts
node scripts/test-aira-exterior-panos.mjs
```

## Preview-first loading (December 23)

The AIRA exterior now shares the clubhouse's visible-tile loading policy:

- Fetch the known `preview.jpg` alongside metadata, with matching anonymous CORS
  on the initial image preload. Metadata still controls the final tile configuration.
- Let PSV's visible-tile queue stream the full 12K image. Do not run competing
  native-image focus/sweep/neighbor tile downloads, including during transitions.
- After a 1.5-second head start for the active scene, warm only the next/previous
  sequential previews at low priority. Cancel queued work when the active scene changes.
- Do not artificially blur the base preview. Hidden scene-menu thumbnails remain
  deferred until the menu opens.
- Retain the shared six-panorama cache and corrected ten-minute expiry.

Exterior and clubhouse images both use their public Cloudflare prefixes.
Camera positions, initial view, 51 stops, the current
AIRA minimap and entrance/exit pointers are unchanged.

With the dev server running:

```powershell
node scripts/profile-clubhouse-loading.mjs after exterior
node scripts/test-aira-exterior-panos.mjs
node scripts/test-aira-minimap.mjs
node scripts/test-clubhouse-pointer.mjs
```

The shared profiling script writes `output/exterior-loading-after.json` and checks
full 12K resolution, hidden thumbnail deferral, no off-scene startup tiles, successful
asset responses and navigation to the next scene. The local before/after sample
reduced startup panorama traffic from 8.04 MB / 45 requests to 6.07 MB / 33 requests.
Across startup plus one scene change, traffic fell from 15.46 MB to 10.57 MB.
Viewer readiness measured 5.11 s versus 4.85 s; the scene change measured 1.56 s
versus 1.41 s. These localhost/software-WebGL timings are diagnostic samples,
not production performance guarantees.
