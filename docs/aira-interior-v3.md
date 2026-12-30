# CDN-only AIRA unit 01-03 replacement panoramas

The new three source folders were tiled locally in
`public/aira-interior-panos-v3`, using the existing, unchanged
`scripts/generate-panos.ts`. The user uploaded folders 1, 2 and 3 beside the
existing 4 and 5 folders in Cloudflare R2. Runtime now uses only
`https://cdn.sthyra.com/RANAV/AIRA/Panos/aira-interior-panos-v2/{1|2|3}`
in development and production. The local `v3` name is an upload-copy name,
not a CDN prefix or fallback. No new upload or local deletion was performed
by this code change. Units 04/05 and all balcony media remain unchanged.

| Unit type | Original source folder | Output folder | Panoramas | Output files |
| --- | --- | --- | --- | --- |
| 01 | `AIRA INTERIOR UNIT 1 PANOS` | `public/aira-interior-panos-v3/1` | 15 | 1,950 |
| 02 | `AIRA INTERIOR UNIT 2  PANOS` | `public/aira-interior-panos-v3/2` | 16 | 2,080 |
| 03 | `AIRA INTERIOR UNIT 3  PANOS` | `public/aira-interior-panos-v3/3` | 15 | 1,950 |

The double spaces in the type-02 source folder and filenames are intentional.
Every original pano basename is retained. Each pano folder contains
`meta.json`, `preview.jpg`, and `tiles/tile_<column>_<row>.jpg`. Windows
`Thumbs.db` files are not copied.

These sources are **8640 x 4320**, not 12K. They retain that resolution without
upscaling or full-panorama resizing. The standard 16 x 8 grid produces 128
square 540 x 540 JPEG tiles per panorama, quality 95 with 4:4:4 chroma. Each
preview is 2000 x 1000, JPEG quality 90.

## Verification

```powershell
node scripts/verify-aira-interior-v3.mjs
```

The check verifies original filenames and numbered ranges, unit separation,
metadata, every expected tile, preview dimensions and JPEG chroma. It fully
decodes all 5,934 JPEGs and rejects missing, extra, partial or corrupt files.
For the first and last pano of every unit, three corner/center tile crops are
re-encoded from the original PNG and compared byte-for-byte: all 18 comparisons
matched. SHA-256 hashes and byte sizes are recorded for every source and output
file. This is asset integrity verification, not a live walkthrough navigation
or architectural/room-mapping audit.

Verified totals:

- 46 panoramas, 5,888 tiles, 46 previews, 46 metadata files: **5,980 files**.
- Source PNGs: **1,903,281,324 bytes**.
- Generated upload set: **388,070,282 bytes** (388.07 MB).

Reports are in the Git-ignored `output/aira-interior-v3` folder:
`verification.json`, `source-manifest.json`, and `upload-manifest.json`.
The original source folders and generated upload set are also Git-ignored.
No original images were deleted or overwritten.

## Regeneration

Run from the repository root. The generator resumes existing complete output;
use a fresh versioned output directory if the source content changes later.

```powershell
$panoGroups = @(
  @{ Unit = '1'; Source = 'AIRA INTERIOR UNIT 1 PANOS' },
  @{ Unit = '2'; Source = 'AIRA INTERIOR UNIT 2  PANOS' },
  @{ Unit = '3'; Source = 'AIRA INTERIOR UNIT 3  PANOS' }
)
$env:PANO_FILE_CONCURRENCY = '1'
$env:PANO_TILE_CONCURRENCY = '8'
foreach ($group in $panoGroups) {
  $env:PANO_INPUT = (Resolve-Path -LiteralPath $group.Source).Path
  $env:PANO_OUTPUT = Join-Path (Get-Location).Path ('public\aira-interior-panos-v3\' + $group.Unit)
  node node_modules/tsx/dist/cli.mjs scripts/generate-panos.ts
  if ($LASTEXITCODE -ne 0) { throw ('Generation failed for unit ' + $group.Unit) }
}
node scripts/verify-aira-interior-v3.mjs
```

## Cloud delivery and existing camera mapping

| Unit type | Image prefix in numbered CDN folder | Existing export frames |
| --- | --- | --- |
| 01 | `AIRA UNIT 1 INTERIOR PANOS.` | 0-14 of UNIT 101 |
| 02 | `AIRA INTERIOR UNIT 2  PANOS.` | 30-45 of UNIT 102 |
| 03 | `AIRA INTERIOR UNIT 3 PANOS.` | 60-74 of UNIT 103 |

Type 02's additional `.00015` image is an alternate entrance capture and uses
its already supplied frame 45. No XYZ, export frame, ID or orientation is
invented. All 46 previews were reviewed on QA contact sheets: their room order
and opening layout retain the existing representative tour registration.
Room labels, the 13 primary indoor minimap dots and registered doorway directions remain
unchanged. Forward-input tolerance is now widened as documented in
[aira-interior-tours.md](aira-interior-tours.md). The alternate entrance has a safe outgoing living-room link but no
duplicate plan dot. All 189 blue balcony POIs retain their separate CDN mapping.

Full R2 listing verification matched **all 5,980 files and their sizes** against
the upload manifest, with no missing or mismatched files. Unit 04/05's 4,420
objects remain present. The CDN's 46 metadata files, 46 previews and 92 sampled
corner tiles also matched the local SHA-256 hashes, with localhost CORS allowed.
The HTTP route check covered all 80 indoor panos, 80 previews, 160 corner tiles,
production CORS on every stack, and all 60 unit routes with no old/local media.

Cloud reports are `output/aira-interior-v3/cloud-inventory.json` and
`cdn-integrity.json`. Runtime/regression checks do not require local pano tiles:

```powershell
node node_modules/tsx/dist/cli.mjs --test lib/aira-interior-v3.test.ts lib/aira-interior-v2.test.ts lib/aira-interior-panos.test.ts lib/aira-balcony-panos.test.ts src/lib/signed-assets.test.ts lib/unit-interior-tours.test.ts lib/unit-balcony-panos.test.ts lib/interior-minimap-layout.test.ts
node node_modules/tsx/dist/cli.mjs scripts/verify-aira-interior-v2-routes.ts
```

The second command needs the local Next server running on port 3000. These are
HTTP/data/navigation-policy checks, not a live WebGL browser interaction audit.
Keep checked-in data, camera exports and unit-plan artwork. The ignored local
tile set is no longer required by the website; originals can be retained as a
backup for future regeneration.
