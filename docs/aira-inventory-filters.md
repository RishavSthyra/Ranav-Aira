# AIRA client inventory in the masterplan

`/master-plan` uses all 60 individually listed records in
`data/aira-unit-inventory.json`, adapted by `lib/aira-unit-inventory.ts`.
It does not query or seed the unrelated four-tower database. Each unit retains
its exact client-listed number, floor, 3-BHK classification, marketing tag,
facing, saleable/carpet/balcony areas, plinth area and parking count.
Internal `Tower A` IDs are only the GLB namespace, not an advertised source tower.

## Source verification

The original source is
`C:/Users/HP/Downloads/AIRA BY RANAV_AREAS AND DETAILS_23122026.xlsx`.
Read-only comparison on 2026-12-24 checked 900 cells in `calculations!A2:T61`
against the prepared records: identifiers, floor, marketing tag, carpet area,
walls, balconies, RERA loading, parking, plinth and saleable calculations.
All matched within the dataset's six-decimal storage precision (0.0000006).
The SHA-256 matches the recorded source fingerprint:
`c2c759c59ebe7498d14e851cf62c80b151d2e739c397f58c7fadf1b5bbe54e8a`.
The workbook was not modified or recalculated. Per-field source cell references
remain in the dataset. This verifies faithful import, not regulatory certification.

## Filters and refresh

The route sets `inventorySource: "aira"`. Initial rendering and
`/api/aira/inventory` use the same adapter. Background/focus refresh requests
are deduplicated per endpoint, so legacy inventory cannot replace AIRA rows.
Legacy routes retain `/api/inventory` and their original options/database.

Bedroom choices are All / 3 BHK; floors are 1-12; directions are North, East and
West (plus All). Source counts are 12 North, 24 East and 24 West. Unit-number
search, floor and area bounds use the imported records. Existing per-view
rules still control matching results/highlights: 0 degrees 01/05; 90 degrees
04; 180 degrees 03; 270 degrees 01/02, across all twelve floors.

On 2026-12-24 the user confirmed **all 60 flats are Available**. This is recorded
separately in `data/aira-unit-availability.json`, with explicit unit numbers and
the confirmation source/date. The adapter applies it to filters, hover badges,
details and comparison. Availability now offers All / Available. This is not an
assumed default for future imports or legacy units; the workbook extraction's
original null availability values remain intact. Prices remain null rather
than zero/estimated. No UDS value is published because the source tables
conflict. No toilet count is inferred from bedroom count; only explicit 2T
tags populate it. Missing room dimensions and floor plans are clearly labeled.
Legacy plan refresh never attaches TULA artwork to an AIRA record, and a
unit-specific walkthrough action is disabled until its AIRA mapping is supplied.

Comparison links carry AIRA record IDs (`aira-101`, etc.); the general compare
button also sends `project=aira`. The comparison uses the same dataset, displays
unknown bathrooms honestly, applies confirmed availability and never uses the legacy plan defaults.
Legacy comparison requests without AIRA context retain their database path.

## Checks

```powershell
node scripts/test-aira-unit-inventory.mjs
node node_modules/tsx/dist/cli.mjs --test lib/aira-unit-inventory.test.ts lib/inventory-plan-refresh.test.ts
node scripts/test-aira-masterplan-mapping.mjs
```

Tests cover exact source-to-UI mapping, unknowns, source-backed options, all 60
actual GLB identities, per-view counts, refresh isolation and legacy plan refresh.
