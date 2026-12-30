# CDN-only AIRA unit 04/05 interior update

The 29 December 2026 batch in `12k`, including the six added unit-05 panoramas,
is now CDN-only in development and production. Source PNGs and local tile copies
have not been deleted. No new upload was performed by the code change.

| Stack | Source images | CDN path under `RANAV/AIRA/Panos` | Coordinate frames |
| --- | --- | --- | --- |
| 04 | `12k/4/Ranav aira unit 4 panos.00000.png` through `.00016.png` | `aira-interior-panos-v2/4` | 44-60 of UNIT 104 |
| 05 | `12k/5/Ranav aira unit 5 panos.00000.png` through `.00016.png` | `aira-interior-panos-v2/5` | 15-30 of UNIT 105, final entrance reuses 15 |

Each original stem becomes a folder containing `meta.json`, `preview.jpg` and
`tiles/tile_<column>_<row>.jpg`. Case, spaces, image numbering and the source
`4`/`5` folder structure are preserved. The original coordinate JSON files are
unchanged, including camera IDs, XYZ, yaw/pitch/roll, vectors and export frames.

## Quality and output

All 34 inputs are 12288 x 6144. The unchanged `scripts/generate-panos.ts` produces
a 16 x 8 grid, 768 x 768 JPEG tiles at quality 95 with 4:4:4 chroma, plus a
2000 x 1000 quality-90 preview. Full-resolution panorama geometry is retained.

Verification decoded every generated JPEG and checked exact names, metadata,
dimensions, chroma and complete tile coverage. There are 4,352 tiles, 34 previews
and 34 metadata files (4,420 files, 524,015,740 bytes). The input PNGs total
2,570,590,358 bytes. No partial or extra tile files were found. The full R2 listing
matches every local file and its byte size, with zero missing or mismatched files.

Both `/12k/` and `/public/aira-interior-panos-v2/` are Git-ignored to keep large
local images out of commits. They are offline/upload/regeneration copies only
and can be removed after retaining any desired source backup. Keep the checked-in
catalog, camera-coordinate data and unit-plan preview artwork. This code change
has not been pushed to GitHub.

## Runtime and navigation

`data/aira-interior-tours.json` declares the public CDN `assetRoot`
`https://cdn.sthyra.com/RANAV/AIRA/Panos/aira-interior-panos-v2` for 04 and 05.
It is used in development and production, without a local or old-media fallback.
Stacks 01-03 now use their replacement 8640px sets in numbered folders 1, 2 and
3 under the same v2 CDN root; see `aira-interior-v3.md`. All 189 balcony panos
retain their separate CDN-only mapping. The v2 public prefix is allowed through both
the signing helper and panorama asset store; it never needs the private Worker.

All 17 unit-04 views and the initial 11 unit-05 views were reviewed on QA contact
sheets under `output/aira-interior-v2`; the six new unit-05 previews were also
inspected individually. They show the same room/doorway layout as the previously
registered representative interiors. The existing render-local doorway headings are
retained only when both endpoint images are present. They are not inferred from
camera proximity. This review does not certify the renders against the actual
architectural layouts of every floor.

The current forgiving forward-input sectors are documented in
[aira-interior-tours.md](aira-interior-tours.md); they do not change these camera
or doorway registrations.

Unit 05 is no longer marked pending. Its actual image order is entrance, living,
kitchen, alternate kitchen, master bedroom, master bathroom, master approach,
dining, Bedroom 2, dressing, Bedroom 2 bathroom, corridor, common bathroom,
Bedroom 3 and three entrance alternatives. Its first/typical plan dots include
the added rooms. The alternate kitchen does not create a false Utility dot.
There are 13 primary indoor dots; alternate captures do not create duplicate POIs.

The supplied UNIT 105 coordinate export ends at frame 30. Render 16 is another
entrance image, not a new camera location, so `coordinateFrameOverrides` maps it
to the already supplied entrance frame 15. It has a unique `_render00016` node ID
to avoid collisions; source IDs, source frame and all original XYZ/orientation
remain traceable in `frameMapping`. No frame 31 or new position is invented.

Forward still requires facing a registered opening; side/back controls turn
within the current panorama. Missing unit-05 link endpoints are filtered out,
so facing a corridor wall cannot jump into a nonexistent or borrowed render.
All existing unit-specific blue balcony dots remain available.

## Checks and preview

```powershell
$env:PANO_INPUT='./12k'
$env:PANO_OUTPUT='./public/aira-interior-panos-v2'
$env:PANO_FILE_CONCURRENCY='1'
$env:PANO_TILE_CONCURRENCY='8'
node node_modules/tsx/dist/cli.mjs scripts/generate-panos.ts
node scripts/verify-aira-interior-v2.mjs
node scripts/inspect-aira-interior-v2.mjs
node node_modules/tsx/dist/cli.mjs --test lib/aira-interior-v2.test.ts lib/aira-interior-panos.test.ts lib/aira-balcony-panos.test.ts src/lib/signed-assets.test.ts lib/unit-interior-tours.test.ts lib/unit-balcony-panos.test.ts lib/interior-minimap-layout.test.ts
node node_modules/typescript/bin/tsc --noEmit --incremental false
```

With `npm run dev` running, the HTTP integration check covers all 60 unit pages,
all 34 CDN metadata records and previews, and two corner tiles per panorama.
It verifies localhost CORS on every media request and production CORS on sampled
previews, plus CDN-only serialized route configuration and initial preview preloads:

```powershell
node node_modules/tsx/dist/cli.mjs scripts/verify-aira-interior-v2-routes.ts
```

Both representative routes open their new CDN indoor set:

- `http://localhost:3000/walkthrough?project=aira&unit=404`
- `http://localhost:3000/walkthrough?project=aira&unit=405`

All 39 focused tests, full TypeScript validation and the HTTP checks passed.
Browser/WebGL click-testing was attempted, but the Computer Use native helper
was unavailable (`failed to connect native pipe`, OS error 2). Image contact
sheet review and HTTP checks are not reported as a live browser navigation test.
