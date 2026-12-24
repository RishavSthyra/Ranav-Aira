# AIRA floor-specific balcony panoramas

All 189 supplied PNGs in `final-189-panoramas` were matched exactly against the
user's `Unit-camera-index.csv`, copied unchanged to
`data/aira-balcony-camera-index.csv`. The original CSV and PNGs are untouched.
The manifest keeps the original filename, unit, floor, direction and three-digit
camera ID. There are 60 units across floors 1-12, including every 05-stack flat.

Floor 1 has 13 views (1/2/4/3/3 for stacks 01-05). Other floors have 16 each
(3/2/4/3/4). These are camera-view counts, not architectural balcony counts:
multiple indexed views can share one outdoor space. Missing first-floor cameras
are not synthesized. No camera is reassigned to a different unit.

## Generated assets

`public/aira-balcony-panos-v1/<original-PNG-stem>/` contains:

- `meta.json`: 8640 x 4320, 16 columns x 8 rows, 540 x 540 JPEG tiles.
- `preview.jpg`: 2000 x 1000, JPEG quality 90.
- `tiles/tile_<column>_<row>.jpg`: JPEG quality 95, 4:4:4 chroma.

The existing `scripts/generate-panos.ts` generated these without modification.
All 24,381 JPEGs were fully decoded and their dimensions checked. There are
24,192 tiles, 189 previews and 189 metadata files: 24,570 files totaling
2,344,415,879 bytes. The original 10.22 GB PNG tree and generated 2.34 GB upload
tree are Git-ignored; small source manifests and configuration remain in Git.

## Blue plan dots and runtime delivery

`data/aira-balcony-plan-points.json` manually registers the camera slots on the
nine actual first/typical unit-plan variants. The index has no camera XY or room
names, so these percentages are plan-level registrations, not surveyed camera
coordinates. The QA contact sheet is `output/aira-balconies/plans.png`.

Blue dots appear in the selected residence's plan preview, enlarged plan and
walkthrough minimap. Preview/enlarged-plan dots have 32 px hit areas. Each opens
its exact unit/camera through, for example,
`/walkthrough?project=aira&unit=401&balcony=016`. Cross-unit camera parameters
are rejected. Portrait minimaps use the existing image/point rotation together.

Balconies have no inferred walking edges. A blue dot is an explicit jump; gold
indoor dots return to available rooms. Existing four-stack doorway restrictions
remain unchanged. These new renders are full 360-degree images and do not
inherit the narrow angular crop of the older TULA balcony set.

Development and production both use only
`https://cdn.sthyra.com/RANAV/AIRA/Panos/aira-balcony-panos-v1`.
Metadata, previews and tiles bypass legacy private signing. There is no local
fallback or development-only override. The local generated tiles and original
PNG folder are offline/regeneration copies, not runtime dependencies, and may be
removed after retaining any desired source backup. Do not remove the checked-in
`data/aira-balcony-*` manifests or the unit-plan preview images.

The completed R2 upload was independently compared with all 24,570 local files:
2,344,415,879 bytes matched, with zero missing files or size mismatches. Sampled
CDN metadata, previews and corner tiles returned HTTP 200 with production CORS.
The CDN preview also returned the correct localhost CORS origin and `Vary: Origin`.

## Upload command

Run from the repository root with the already-configured R2 AWS credentials:

```powershell
aws s3 sync ".\public\aira-balcony-panos-v1" "s3://sthyra-assets/RANAV/AIRA/Panos/aira-balcony-panos-v1/" --endpoint-url "https://2fe8b97f277d6ada48a33be5db19daa7.r2.cloudflarestorage.com" --no-progress
```

This retains all per-panorama folders and `tiles` subfolders and prints each
uploaded file. It does not delete remote objects. Re-running uploads new or
changed files rather than forcing a full re-upload. The S3 endpoint excludes
the bucket suffix because the bucket is already in the destination URI.

## Pending unit 05 indoor set

Balconies for 105 through 1205 work with their own supplied images now. The
future indoor prefix is preconfigured under the existing public interior root:

`Interior Panos 12k/Ranav Aira unit-5 Panos/Ranav Aira unit-5 Panos.00000/`
through `.00015/`, each with the standard `meta.json`, `preview.jpg`, `tiles/`.

The fifth unit's own coordinate export supplies frames 15-30; first/typical
plan registrations and provisional room titles are ready. Metadata availability
hides these indoor points until matching uploads exist. No missing room image
or doorway heading is reconstructed. Render-local forward openings require
visual review when those actual indoor images arrive; explicit plan navigation
and turning do not depend on that audit.

## Reproduce and check

```powershell
node scripts/prepare-aira-balcony-catalog.mjs
$env:PANO_INPUT='./final-189-panoramas'
$env:PANO_OUTPUT='./public/aira-balcony-panos-v1'
$env:PANO_FILE_CONCURRENCY='1'
$env:PANO_TILE_CONCURRENCY='8'
node node_modules/tsx/dist/cli.mjs scripts/generate-panos.ts
node scripts/verify-aira-balcony-tiles.mjs
node scripts/inspect-aira-balcony-plans.mjs
node node_modules/tsx/dist/cli.mjs --test lib/aira-balcony-panos.test.ts lib/aira-interior-panos.test.ts src/lib/signed-assets.test.ts lib/unit-balcony-panos.test.ts lib/interior-minimap-layout.test.ts
node scripts/verify-aira-balcony-routes.mjs
```

The focused regression run passed 33 tests, lint passed for changed source, and
scoped changed-source typechecking reported zero diagnostics. The route check
passed all 60 unit routes,
all 189 balcony deep links and four invalid unit/camera cases over HTTP/SSR,
including CDN-only configuration and preview preload checks;
it is not a browser/WebGL click test. Browser automation was unavailable during
this change because the installed Computer Use packages could not initialize.
The full repository typecheck is separately blocked by the installed
`maplibre-gl/dist/maplibre-gl.d.ts` having an unterminated comment. Scoped changed
source typechecking is used to distinguish task errors from that dependency issue.
An additional existing exterior asset test still requires the removed offline
`public/exterior-panos-v1` folder and fails with ENOENT; its cloud configuration
was not changed by this task.
