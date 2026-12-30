# AIRA replacement balcony panoramas — 30 December 2026

The supplied `Final PNG` folder has **188** new 8640×4320 RGB PNG panoramas.
`scripts/prepare-aira-balcony-v2.mjs` matches padded camera IDs, floor tags,
directions and unit stacks against the original checked-in camera index.
Original source files on Z: are read-only and keep their exact names.

- 187 cameras replace the corresponding original render without changing ownership.
- New `AIRA_F01_UNIT101_LEFT-ENTRY_CAM001_360.png` adds unit 101's slot-0 view
  and a blue dot on its first-floor corner balcony. All previous plan dots remain.
- Unit 102 / CAM037 and unit 103 / CAM049 are absent from the replacement batch.
  Their original 260 cloud objects are copied unchanged into the local V2 set,
  checked against the downloaded bytes, and retained as explicit entries. There
  is no automatic fallback to a different render, unit, or camera at runtime.
- The 32 floor-11/12 filenames say `UNIT200x` / `UNIT300x`. Their F11/F12 tags,
  camera IDs, directions and stacks exactly match existing website units
  `110x` / `120x`. The manifest records these aliases explicitly and preserves
  both original source names and existing website unit IDs. No floor 20/30 is added.

`data/aira-balcony-panos-v2.json` is the active catalog: **190 views for 60 units**.
The original V1 manifest and camera CSV remain untouched for provenance.
Counts for first-floor stacks 01–05 are 2/2/4/3/3; typical floors remain 3/2/4/3/4.
These are view counts, not counts of physical balcony spaces.

## Current cloud-only delivery

After the user's R2 upload was fully verified, the website now loads
`https://cdn.sthyra.com/RANAV/AIRA/Panos/aira-balcony-panos-v2/<exact-source-stem>/`
in development and production, without a local override or fallback.
Preload links, blue plan dots, minimap entries and selected views share this root.
Indoor panoramas and all other tours remain on their existing CDN URLs.

Each view contains 128 JPEG tiles (16×8, 540×540, quality 95, 4:4:4), a 2000×1000
quality-90 JPEG preview, and `meta.json`. The full set has **24,700 files**:
24,320 tiles, 190 previews and 190 metadata files. The existing
`scripts/generate-panos.ts` performs the tiling; no source resampling or source
renaming is done. Generated media are Git-ignored and must not be committed.
The generated `public/aira-balcony-panos-v2` folder is no longer needed by the
website and may be deleted after retaining any desired offline backup. Keep
the checked-in `data/aira-balcony-*` manifests and unit-plan preview images.

## Reproduce and verify

Run from the repository root:

```powershell
$balconySource='Z:\3D TEAM\PROJECTS\05 RANAV AIRA\RENDERS\Aira 360 - New Balcony Panos\Final PNG'
node scripts/prepare-aira-balcony-v2.mjs "$balconySource"
$env:PANO_INPUT=$balconySource
$env:PANO_OUTPUT='./public/aira-balcony-panos-v2'
$env:PANO_FILE_CONCURRENCY='1'
$env:PANO_TILE_CONCURRENCY='8'
node node_modules/tsx/dist/cli.mjs scripts/generate-panos.ts
node scripts/copy-retained-aira-balcony-v2.mjs
node scripts/verify-aira-balcony-v2.mjs "$balconySource"
node scripts/inspect-aira-balcony-plans.mjs
node node_modules/tsx/dist/cli.mjs --test lib/aira-balcony-panos.test.ts
node scripts/verify-aira-balcony-routes.mjs
node scripts/verify-aira-balcony-v2-http.mjs
```

The verifier fully decodes every preview/tile, checks dimensions and folder
coverage, and re-encodes five source crops plus each preview for every one of
the 188 replacements to compare exact encoded bytes. It also compares hashes
for all 260 retained V1 cloud objects. Reports and the per-file SHA-256 upload
manifest are generated under ignored `output/aira-balconies-v2/`.
The route checker exercises all 60 residences, 190 selected balcony links and
four invalid unit/camera cases over HTTP/SSR; this is not a WebGL interaction test.
The HTTP media checker compares the served metadata, preview, and two corner
tiles against prepared SHA-256 hashes for every view (760 responses). It no
longer reads any local panorama image or tile.

Verified on 30 December 2026: all 190 views and 24,700 files passed, totaling
2,560,600,207 bytes. All 24,510 JPEGs were fully decoded; 940 source crops and
188 source previews matched exact re-encoded bytes. All 260 retained cloud
objects matched their recorded hashes. All 760 HTTP media responses matched
local bytes, all 250 residence/selected-camera routes passed, and four invalid
routes were rejected. The production build and focused regression tests passed;
changed-source lint reported no errors or warnings. No live WebGL interaction
test or cloud upload was performed during the local preparation stage.

## R2 upload and independent cloud verification

```powershell
aws s3 sync ".\public\aira-balcony-panos-v2" "s3://sthyra-assets/RANAV/AIRA/Panos/aira-balcony-panos-v2/" --endpoint-url "https://2fe8b97f277d6ada48a33be5db19daa7.r2.cloudflarestorage.com" --no-progress
```

This preserves all view/tile folders, prints each uploaded file, and deletes no
remote files. Nothing is uploaded automatically by the website or audit tools.
The user completed this upload. The read-only cloud audit then verified all
24,700 R2 keys and sizes (2,560,600,207 bytes), fetched all 24,700 CDN bodies,
matched every SHA-256 hash to the prepared assets, and fully decoded all 24,510
JPEGs. Production CORS passed on every response, with another 760 actual GETs
covering localhost metadata, previews and corner tiles. No failures occurred.

`AIRA_BALCONY_PANO_BASE_PATH` now equals `AIRA_BALCONY_V2_CDN_BASE_PATH`.
All 190 mapped views, including the two retained originals, use the V2 CDN
prefix. There is no runtime fallback to local tiles or V1 renders. The public
resolver bypasses private signing for these uploads.

```powershell
node scripts/verify-aira-balcony-v2-cloud.mjs
```

The independent audit reads only the saved preparation hash manifest under
`output/aira-balconies-v2/`, not the generated local pano folder. Reports are
`r2-listing-verification.json` and `cloud-verification.json` in that directory.
No local media were deleted by the assistant and no deployment was published.
