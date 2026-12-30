# AIRA V5 brochure

The active project overview uses all 40 complete PDF pages from
`AIRA-Midnight-V5-Updated-Renders-Individual-Pages.pdf`, in their original order.
The PDF stays outside the repository and is never modified. New artwork is in
`public/brochures/aira-midnight-v5-updated-renders/`; the previous V1 assets are
preserved but no longer requested by this route.

All pages are 1697 x 2400 AVIF (A4 portrait, uncropped), quality 66, effort 5,
8-bit sRGB with full 4:4:4 chroma for small text. Poppler renders complete pages,
not isolated embedded photos, so text, vector artwork and masks are retained.
Every output is fully decoded and compared with its lossless render; measured
PSNR is at least 39.72 dB. The complete deck is 6.48 MiB, versus 50.21 MiB for
the old V1 images. Covers remain single; internal pages remain paired on desktop.

## Loading and page turns

- Preload the cover and first spread with high-priority image links on entry.
- Use eager images for a bounded nearby window (two pages behind, six ahead),
  not lazy loading inside hidden rotating pages. Only those images are mounted.
- Mark an actual page ready only after its image's `decode()` has completed.
- Arrow, keyboard and distant Home/End jumps decode their actual mounted source
  and destination images before moving. Slow loading keeps the current page
  visible with a small preparation indicator, not an empty white spread.
- Native page clicks, drags and touch gestures are allowed only when the visible
  and adjacent spreads are decoded. A cold click prepares the intended turn first.
- Keep the ReactPageFlip child list stable. A context updates page image windows
  without recreating the book and resetting an in-progress animation.
- Retain outgoing page images for 700 ms through the final renderer paint and
  cover recenter. Recheck visible-page decoding when a resize remounts the book.
- Warm the remaining encoded images into the HTTP cache with two low-priority
  requests at a time, only after the first spread is decoded. Never decode the
  entire brochure in the background. Removed distant image nodes can be reclaimed.
- Versioned V5 URLs carry SHA-256 query revisions and an immutable cache header.
- Keep the original background/glass layout, page-click navigation and sidebar.
  Replace the full-book drop-shadow filter with a static frame shadow to avoid
  repeatedly filtering the animated page pixels.

## Reproduce and verify

```powershell
node scripts/prepare-aira-brochure-pages.mjs "C:\path\AIRA-Midnight-V5-Updated-Renders-Individual-Pages.pdf"
npx tsx --test lib/brochure-pages.test.ts lib/brochure-image-preload.test.ts lib/brochure-turn-readiness.test.ts
node scripts/test-aira-brochure-v5.mjs
```

Lossless renders stay in ignored `tmp/pdfs/`; source/AVIF contact sheets and
browser screenshots stay in ignored `output/pdf/`. The source PDF's checksum,
page checksums, per-page quality measurements and byte sizes are recorded in
the public manifest. Browser verification deliberately delays decoding and
checks all desktop spreads, a cold End jump, page clicking and mobile tapping.

The completed local browser audit visited all 21 desktop spreads and mobile
pages, with zero exposed undecoded images, failed asset responses or runtime
exceptions. It mounted seven page images at startup and at most 13 during
turns/jumps, rather than all 40. With deliberately delayed image decodes, the
cover became interactive in 1.47 seconds and normal turns took 0.65–0.71 seconds
including their 550 ms animation. These are local software-rendered diagnostics,
not a production network-speed guarantee. The immutable cache header was also
verified from the real HTTP response.
