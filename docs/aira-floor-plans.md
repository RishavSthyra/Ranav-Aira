# AIRA supplied floor plans

The nine PNGs in `public/Aira - 8K PNG` are the sources. They remain unchanged.
`data/aira-floor-plan-sources.json` explicitly maps their filenames to the existing
nine AIRA layout groups; `data/aira-floor-plan-assets.json` records the generated
files, source hashes, dimensions, byte sizes and encoding settings.

The nine original PNGs total 216,370,809 bytes. Native AVIF masters total
17,751,806 bytes (91.8% smaller); the nine site previews total 3,098,943 bytes.

## Mapping and delivery

- First floor: the 101, 102, 103 and 105 files serve those individual flats.
- Floors 2–12: the corresponding 201, 202, 203 and 205 files serve each typical stack.
- Stack 04, floors 1–12: the supplied “104 and 204” file serves the existing shared group.
- All 60 AIRA records receive their plan through `getAiraInventoryApartments()`.
  No TULA artwork, legacy inventory or database records are changed.
- All site views, including enlarged plans and comparison zoom, use the
  2048-pixel AVIF previews, as approved by the user. Native-resolution AVIF
  masters remain on disk but are not requested by the site. AIRA images use
  normal blending so the original room colours are not darkened by the page background.

## Processing

Background removal is deterministic, not generative. Only neutral background
connected to the outside of the canvas is considered. Enclosed whites are retained.
Exterior grey drop shadows are un-matted from white to avoid a pale fringe; they
recompose to the original on white. Opaque architectural and text pixels remain
bit-identical in the intermediate PNG. Transparent margins are cropped with 24
original pixels of padding, with no resizing or rotation of the native floor-plan artwork.

The native AVIF masters use quality 82, effort 8, 8-bit 4:4:4 colour. The previews
use quality 80, effort 7 and a maximum dimension of 2048 pixels. AVIF encoding is
high-fidelity **lossy**, not a claim of bit-identical compression. Originals and
lossless transparent intermediates are retained locally.

## Regeneration and checks

```sh
npm run prepare:aira-plans
node scripts/verify-aira-unit-plans.mjs
node --test scripts/lib/outer-white-background.test.mjs
node node_modules/tsx/dist/cli.mjs --test lib/aira-unit-inventory.test.ts lib/unit-plan-presentation.test.ts components/UnitFloorPlanImage.test.tsx
```

The preparation script verifies the exact source list and reuses exports only
when their source hash, encoding settings and master hash match. Heavy encoding
uses a bounded worker pool. Local source PNGs and processing intermediates are
ignored by Git; the web-ready AVIFs and manifests are the deployment assets.

Verification checks all source hashes, every opaque intermediate pixel, white
recomposition of the exterior shadows, native dimensions, transparency and the
encoded masters' RGB/alpha fidelity. Detailed measurements are written to
`output/aira-floor-plans/verification.json`.
