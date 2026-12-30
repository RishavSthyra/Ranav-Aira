# AIRA model/camera calibration

`/master-plan` uses `public/models/Aira-60-Units-and-Dummies4.glb`. The supplied
GLB is unchanged. `data/aira-masterplan-calibration.json` preserves the supplied Max
positions in **millimeters**, and rotations in **degrees**. The adapter feeds
the existing Max camera/closed-curve mechanism, converting `(x, y, z)` to
Three's `(x, z, -y)` millimeters. Do not pass these values as meters directly.

| Camera | Video frame (zero-based) | Scrub frame (one-based) | Time at 30 fps |
| --- | --- | --- | --- |
| 360_01 | 0 | 1 | 0 s |
| 360_2 | 90 | 91 | 3 s |
| 360_3 | 180 | 181 | 6 s |
| 360_4 | 270 | 271 | 9 s |

The quarter-turn frame assignments retain the existing timing assumption.
The **75-degree horizontal FOV** is the user's supplied value for the v3
masterplan video, replacing the previous 57.222-degree setting.
All four supplied stop transforms are exact. Intermediate camera positions
use the existing closed Catmull-Rom interpolation and rotations use slerp;
these are interpolations, not a supplied per-frame camera export.

The 2026-12-30 calibration uses **only `dummy_01` and `dummy_02`**. Their node
names in the unchanged GLB are `dummy_1` and `dummy_2`; `sourceName` in the JSON
records the render names. Node origins include every parent transform.
The GLB's `dummy_003` and `dummy_004` are deliberately excluded from mapping.

| Render / GLB node | Supplied Max coordinates (mm), X / Y / Z | Alignment error (mm) |
| --- | --- | --- |
| `dummy_01` / `dummy_1` | 147.399 / -16447.054 / 44526.661 | <0.000001 |
| `dummy_02` / `dummy_2` | 1578.083 / -5399.782 / 44221.661 | 0.006258 |

The existing two-point transform derives upright yaw and uniform scale from the
pair's ground-plane direction and separation, then translates the first anchor
exactly. Its new scale is **39370.84707999**, not the previous 1000x conversion.
The second point's residual is vertical and below 0.01 mm. No shear, per-unit
distortion or camera-pose adjustment is introduced. The AIRA adapter rejects any
anchor count other than two. The legacy four-slot debug structure repeats the
same pair; its third/fourth slots do not introduce additional mapping anchors.
Other routes retain their existing calibration behavior.

These residuals verify coordinate agreement to the precision of the supplied
numbers, not physical survey accuracy or pixel-perfect video registration.
The existing FOV and interpolated in-between camera path still apply; two model
points alone cannot verify the render lens, crop or full per-frame camera path.

The corrected export contains **60 explicitly named unit meshes**,
`Floor_01_Unit_101` through `Floor_12_Unit_1205`, plus all four dummies.
All twelve floors have five unit meshes, including the previously missing
404, 704, 804 and 904 labels. Floor and unit numbers are validated against each
other and mapped directly; there is no floor-height inference for this export.
The mesh count is 64, with 9,480 rendered triangles and no image textures.
File size is **515,292 bytes**, about 86% below the original 3,687,140-byte GLB.

The later client-data integration uses the original 60-unit AIRA workbook data
for filters, selection and comparison; see `docs/aira-inventory-filters.md`.
The database, legacy routes' per-view rules, CDN video, caching and
`/master-plan-new` remain unchanged. Model labels identify geometry only; price
and unit-plan mappings remain unconfirmed rather than inheriting unrelated
legacy facts. All 60 units' availability was separately confirmed by the user
on 2026-12-24 and is recorded in `data/aira-unit-availability.json`.

AIRA uses **frontmost-surface picking** with its own user-confirmed view
allowlist, not the inherited four-tower rules:

| Render angle | Camera / scrub frame | Hoverable unit endings (all twelve floors) |
| --- | --- | --- |
| 0 degrees | A1 / 1 | 01, 05 |
| 90 degrees | A2 / 91 | 04 |
| 180 degrees | A3 / 181 | 03 (including the pictured 403) |
| 270 degrees | A4 / 271 | 01, 02 |

The policy is `AIRA_MASTER_PLAN_HOTSPOT_ALLOWLIST` in
`lib/master-plan-hotspots.ts`, enabled only by AIRA's `hotspotAllowlist` config.
Between stops the existing nearest-stop rule applies; hover remains paused
during dragging/settling. Hover, desktop click, mobile tap, selected/filtered
highlights, matching results and filter-driven view selection share these rules.
This restricts interaction/highlights, not the building rendered into the video.

All model surfaces still participate in occlusion, so a front/common
surface cannot be skipped to hover a hidden rear flat. Hover and click use the
same picker: a disallowed closest hit returns no flat, rather than searching
behind it. An empty/blocked click cannot fall back to a stale hovered flat.
The earlier component-level GLB's copied-window/floor-height
workaround remains available for legacy assets only. Explicit `Floor_*_Unit_*`
names bypass it. The GLB itself is unchanged; only the supplied camera poses and
two render-anchor coordinates have been replaced.

## Highlight rendering

AIRA's complete proxy model writes depth in the opaque pass without writing any
colour. The translucent hover, selected and filter fills then use front faces
and `EqualDepth` against that same unmodified geometry. There is no negative
polygon offset or second transparent back-face pass to pull hidden walls/caps
through the nearer surface. All model surfaces remain occluders, even when the
unit is not allowed at the current view. Legacy routes retain their materials.

The AIRA canvas requests MSAA and renders stopped highlights at at least native
CSS resolution, capped at 1.5 DPR (1.25 on mobile/constrained devices; 1 on low
tier). While scrubbing/settling, when highlights are hidden, DPR drops to
0.5-0.75. This replaces the previous 0.28-0.46 mobile idle range and disabled
anti-aliasing. Reload after changing the MSAA setting: the WebGL context must be
created again. This smooths raster edges; it does not add curve detail absent
from the supplied lightweight GLB or change the camera/video calibration.

Earlier live Chrome checks after a full reload covered selected fills for 301, 504, 503
and 702 at scrub frames 1, 91, 181 and 271. The renderer is shared with hover
and filter fills. Tests verify the depth/culling/material policies and the
actual model's front-face winding from every camera stop. The new calibration has
automated geometry/raycast verification, not a new live-browser visual inspection.

In development, `?orbitDebug=1` shows the model overlay. Existing `orbitFov`,
`modelX`, `modelY`, `modelZ`, `modelScale`, and `modelYaw` diagnostic overrides
still work. They do not change production calibration.

## Manual vertical perspective tilt

Edit `verticalTiltDegrees` in `data/aira-masterplan-calibration.json` to keep a
manual adjustment. Its current saved value is **11**, retained from the previous
calibration; **0** is neutral. For small refinements, start with
`0.05`, try `-0.05` if it moves the wrong way, then refine in `0.01` or smaller
steps. Decimals are retained without rounding. Save and refresh to apply.

For quick development-only trials, use
`/master-plan?orbitDebug=1&orbitVerticalTilt=0.05` (or `-0.05`). The query overrides
the JSON value for that request; it is not saved. Remove `orbitVerticalTilt` to
use the JSON again. Keep `orbitFov` out of the URL to retain **75**.

This is our **projection/image-plane tilt in degrees**, not camera roll, a GLB
rotation, or a readout of Chaos Vantage's automatic correction. Positive values
correct vertical convergence from a downward-pitched camera; negative values
reverse that correction. It keeps the center ray fixed and changes perspective
above/below it. It does not promise to reproduce the render's unknown automatic
correction. The same manual value is applied to all 360 cameras; the model fit,
camera poses, stored horizontal FOV and frame timings are not changed.

Values must be finite and between -45 and 45 degrees; intended adjustments here
are minute. The projection and its inverse are rebuilt together, so rendered
highlights and hover/click rays stay consistent. Setting it back to `0` restores
the prior projection exactly. No extra interface controls are added.

## Verification

```powershell
node scripts/test-aira-masterplan-mapping.mjs
node node_modules/tsx/dist/cli.mjs --test lib/master-plan-highlight-transform.test.ts
node node_modules/tsx/dist/cli.mjs --test lib/master-plan-camera-projection.test.ts
node node_modules/tsx/dist/cli.mjs --test lib/master-plan-anchor-calibration.test.ts lib/master-plan-mesh-identity.test.ts lib/master-plan-hotspots.test.ts
```

The config test runner bundles the server-only code with Next's empty server
marker for Node tests. It covers the current config, picking and highlight
rendering tests with a shared ESM Three instance (matching GLTFLoader). It checks
the actual two GLB anchors, exact confirmed source coordinates and camera angles,
360-frame continuity, stop indexing and legacy-route defaults. Geometry tests use
the actual runtime model transform rather than assuming the old 1000x scale.
They also verify all 60 exact identities and that every unit can be picked from
at least one of the four newly calibrated orbit stops, with the existing per-view
restrictions and front-surface occlusion intact. The original component export's
inferred stack labels are not reused.
