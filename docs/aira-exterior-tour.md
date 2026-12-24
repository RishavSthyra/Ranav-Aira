# AIRA exterior walkthrough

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
