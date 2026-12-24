# Ranav-Aira

This is a [Next.js](https://nextjs.org) project bootstrapped with [`create-next-app`](https://nextjs.org/docs/app/api-reference/cli/create-next-app).

## Getting Started

First, run the development server:

```bash
npm run dev
# or
yarn dev
# or
pnpm dev
# or
bun dev
```

Open [http://localhost:3000](http://localhost:3000) with your browser to see the result.

You can start editing the page by modifying `app/page.tsx`. The page auto-updates as you edit the file.

This project uses [`next/font`](https://nextjs.org/docs/app/building-your-application/optimizing/fonts) to automatically optimize and load [Geist](https://vercel.com/font), a new font family for Vercel.

## Remote Control

The presentation shell includes an optional browser-side remote-control bridge for controller apps that send JSON commands over WebSocket.

Add these values to your local env file:

```bash
NEXT_PUBLIC_TRIFECTA_REMOTE_CONTROL_ENABLED=true
NEXT_PUBLIC_TRIFECTA_REMOTE_CONTROL_RELAY_URL=ws://127.0.0.1:8787/session
NEXT_PUBLIC_TRIFECTA_REMOTE_CONTROL_SESSION_CODE=demo-session
```

Notes:

- Set `NEXT_PUBLIC_TRIFECTA_REMOTE_CONTROL_ENABLED=false` to disable the feature completely.
- `NEXT_PUBLIC_TRIFECTA_REMOTE_CONTROL_RELAY_URL` defaults to `ws://127.0.0.1:8787/session` in development when the flag is enabled.
- `NEXT_PUBLIC_TRIFECTA_REMOTE_CONTROL_SESSION_CODE` is required before the site will join a relay session.
- Every received command is re-broadcast in the browser as `window.dispatchEvent(new CustomEvent("trifecta:control", { detail: command }))`.
- You can also inject commands manually with `window.TrifectaPresenter.receiveNativeCommand(command)`.

## Latest unit-plan images

The flat detail panel, enlarged plan and unit comparison use the uploaded AVIF
assets at `https://cdn.sthyra.com/TULA/Images/unit-plans/v2`, resolved centrally
through `lib/floor-plan-mapping.ts` and the existing signed Cloudflare asset flow.
`public/unit-plans/v2`, when present, contains local upload/regeneration copies
only. It can be removed after uploading; neither runtime nor builds require it.
Local-image verification is skipped when those optional copies are absent.
All 46 current PNG plans are converted at native resolution with transparency,
AVIF quality 75 and 4:4:4 chroma. Originals are not required at runtime.

To regenerate from the supplied folder:

```powershell
npm run prepare:unit-plans -- "C:\Users\HP\Downloads\Floors\Floors"
```

`data/unit-plan-assets.json` records the source, output dimensions, byte sizes,
exact R2 key and block/flat/floor variant for every image. It overrides only the
image assets; areas, facing, inventory status and the existing unit schedule
remain the source of inventory data. Display floor 14 uses the physical upper
odd-floor variant, as before.

CAD-confirmed shared layouts cover A-105 using A flat 05's ground image and
B flat 05 on odd floors using A flat 04's odd-floor image. The manifest records
these aliases and the original CAD INSERT handles; no duplicate AVIFs are needed.
The November 24 D flat 04 odd-floor replacement now covers the final missing
variant; all 294 flats use the latest AVIF set, without legacy plan fallbacks.
Folder grouping corrects copied labels for A odd flat 04, B ground flat 01 and
C upper odd flat 01. The D odd export labelled flat 01 / TYPE 4 remains mapped
to D flat 05 upper odd floors, matching the existing documented schedule.

The two November 24 replacements are explicitly mapped by user confirmation:
D-04 first/odd (despite its copied ground/even filename) and C-01 third/odd
(despite its copied Tower B label). Their AVIF keys include a source-content hash
so existing Cloudflare/browser caches cannot serve a superseded revision.

To regenerate only those two files from the supplied Downloads originals:

```powershell
npm run update:unit-plans -- "C:\Users\HP\Downloads"
```

Full regeneration also applies these replacements; pass their source directory
as a second argument to `prepare:unit-plans` if it is not the Downloads folder
containing the original Floors folder. Do not remove the two PNG originals until
they have been archived elsewhere if you need to regenerate them later.

To upload or update the Cloudflare copies:

1. Upload the **contents** of `public/unit-plans` to the existing R2 bucket under
   `TULA/Images/unit-plans/`, preserving every subfolder. For example,
   `v2/block-a/flat-01/ground-even.avif` becomes
   `TULA/Images/unit-plans/v2/block-a/flat-01/ground-even.avif`.
2. Serve the files with `Content-Type: image/avif`.
3. Set `NEXT_PUBLIC_UNIT_PLAN_ASSET_BASE_URL=https://cdn.sthyra.com/TULA/Images/unit-plans`
   and restart development, or rebuild the deployed app. The existing asset
   signer will resolve those CDN URLs through the Cloudflare worker.

The uploaded Cloudflare path is also the default when this variable is unset or
blank; runtime plans do not fall back to local files. No database reseed or GLB
modification is needed: plan URLs are resolved when inventory is read.

### Room dimensions from the original DWGs

The room lists in `data/floor_plan_mapping.json` are generated from TEXT/MTEXT
entities in the main site/tower DWG and the separate D-tower DWG. The source
values are shown in feet and inches, rounded to the nearest inch. Original metre
values and their full decimal precision are retained only in the source audit.
`data/unit-room-dimensions.audit.json` records source DWG hashes, block names,
entity handles, room profiles, physical balcony groups and all 50 unit variants.
These cover all 294 flats. Image revisions do not change CAD-based room dimensions.

One connected balcony with two width labels is listed once with both section
widths. Ducts, planter boxes and opening tags are excluded from the spaces list.
The count is labelled "spaces" because it includes balconies and ancillary
spaces; it is not a bedroom count.

To reproduce the extraction, install `@mlightcad/libredwg-web@0.9.3` in a separate
temporary runtime. Use `scripts/audit-unit-plan-dwgs.mjs` to decode the original
drawings into `<audit-root>/tower/database.json` and
`<audit-root>/d-tower/database.json`. Then run:

```powershell
node scripts/reconcile-unit-room-dimensions.mjs "<audit-root>" "<original CAD folder>"
```

The newer render image labels and CAD annotations contain revision differences.
CAD metric room annotations are authoritative for the panel; this does not
certify the render labels or supersede an architect's revised drawing.

## Learn More

To learn more about Next.js, take a look at the following resources:

- [Next.js Documentation](https://nextjs.org/docs) - learn about Next.js features and API.
- [Learn Next.js](https://nextjs.org/learn) - an interactive Next.js tutorial.

You can check out [the Next.js GitHub repository](https://github.com/vercel/next.js) - your feedback and contributions are welcome!

## Deploy on Vercel

The easiest way to deploy your Next.js app is to use the [Vercel Platform](https://vercel.com/new?utm_medium=default-template&filter=next.js&utm_source=create-next-app&utm_campaign=create-next-app-readme) from the creators of Next.js.

Check out our [Next.js deployment documentation](https://nextjs.org/docs/app/building-your-application/deploying) for more details.\

