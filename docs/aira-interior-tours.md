# AIRA stack interior tours

## Current delivery (29 December 2026)

All five stacks are CDN-only under `RANAV/AIRA/Panos/aira-interior-panos-v2`,
in folders 1-5. Replacement stacks 01/02/03 contain 15/16/15 images at 8640 x
4320; stacks 04/05 retain their 17 images each at 12288 x 6144. The website never
uses the local upload copies or falls back to old indoor media. All balcony
media remains CDN-only, and the original coordinate exports are unchanged.
Type 02's extra alternate entrance uses its already supplied frame 45.
See [aira-interior-v3.md](aira-interior-v3.md) and
[aira-interior-v2.md](aira-interior-v2.md) for exact filenames and checks.

The sections below describe the original four-set integration and audit;
their old folder/count/delivery details are superseded by the current notes.

## Original integration history

`/walkthrough?project=aira&unit=401` opens AIRA 401, not the legacy Tower A unit.
Masterplan selection enables all 60 flats. Stacks 01-04 have the four supplied
representative indoor sets; stack 05 opens its own available floor-specific
balconies while its indoor renders are pending. Missing indoor POIs stay hidden.
The user explicitly approved the similar imagery in the four supplied folders.
The interiors are representative, not floor-specific window views.

## Source mapping

The original coordinate files in `data/UNIT 101` through `data/UNIT 105` remain
unchanged. Static server imports include them in deployment traces; only the
selected stack's nodes are serialized to the browser. Unit 105's own export
preconfigures the pending fifth stack; it never borrows another stack's imagery.

| Stack | Render files | Export frames used |
| --- | --- | --- |
| 01 | `render.00000`–`.00014` | 0–14 |
| 02 | `Ranav Aira unit 2 interior Panos.00000`–`.00014` | 30–44 |
| 03 | `Ranav Aira unit-3 Panos.00000`–`.00014` | 60–74 |
| 04 | `Ranav Aira unit-4 Panos.00000`–`.00016` | 44–60 |
| 05 (pending indoor renders) | `Ranav Aira unit-5 Panos.00000`–`.00015` | 15–30 |

The start is the final leading stationary export before movement begins. This
avoids mapping every image to the identical frame-0 camera in sets 02-04.
The coordinate export IDs, frames, XYZ, yaw/pitch/roll, and directional vectors
are preserved; an explicit `frameMapping` keeps render and export frames apart.
Unused export records, including unit 03 frame 75 onward, have no supplied
corresponding render in the numbered sequence and are not reconstructed.
The four folder names and each pano basename remain exactly as generated under
`public/Interior Panos 12k`. Runtime delivery now uses the matching public prefix
`https://cdn.sthyra.com/RANAV/AIRA/Panos/Interior%20Panos%2012k`.
The catalog stores the CDN root; only child folder names are URI-encoded, never
the complete URL. Unit 1's double space and all original pano stems are retained.
Metadata, previews, tiles, availability batches and room thumbnails bypass private
signing. A CDN error does not fall back to local media. The first-preview preload
uses anonymous CORS to match the panorama image loader.

## Titles and minimap

`data/aira-interior-tours.json` stores editable room titles, coordinate window
starts and plan-specific POI percentages. `data/aira-interior-navigation.json`
stores separately audited, render-local doorway directions and arrival views.
POIs were manually registered on the approved first/typical AVIF artwork:
101/201, 102/202, 103/203, and common 104/204. The selected unit's existing plan
variant determines the minimap, so first-floor crops do not inherit typical
percentages. The 13 primary dots are clickable without piling duplicate dots on
the same room. The bottom-left room selector and walking instruction pill are
hidden in AIRA; the minimap and bottom arrow controls remain. Render 3 shows
the same kitchen, not the closed utility room. The active dot, tooltip and
viewer node all share the same ID.
Portrait plan rotation uses the viewer's existing source-to-display transform.

These are representative room-level registrations, not a surveyed affine
projection. Similar pano imagery is retained as requested even where decoration
or the visible layout differs from the selected flat's plan. Stack 04 has two
bathrooms: alternate bathroom images map to the same existing room, not an
invented third bathroom. The new floor-specific balcony extension is documented
in [aira-balcony-panos.md](aira-balcony-panos.md). Unavailable unit-05 indoor media
is not fabricated: metadata availability controls when those POIs appear.

The pending fifth stack has its own first/typical plan positions and provisional
room labels. Its expected folder, filename prefix and 16-image coordinate window
are declared in `pendingStackConfigs`. Matching uploads make the indoor dots
available without changing the route. Because those renders are not supplied,
no render-local doorway directions have been guessed; forward walking stays
disabled there until the openings can be visually audited. Explicit minimap
selection and turning remain available. The four existing audited indoor sets
and their walk links are unchanged.

## Intent-gated navigation

The AIRA branch uses the existing tiled viewer with mode switching and legacy
dimension overlays disabled. Its navigation is opt-in and does not change any
non-AIRA tour. Original XYZ and yaw exports remain untouched.

The previous 90-degree half-plane/distance scoring could choose a room nearly
sideways while the camera faced a wall. Some inferred plan links also bypassed
the actual rendered openings. The physical/render-local registrations still
have 8-20-degree half-widths, but the 30 December usability update gives them a
separate forgiving input sector: `clamp(halfWidth + 16, 28, 36)` degrees on each
side. You can look generally toward an opening instead of aiming at its centre.
Normal upward/downward glances up to 45 degrees are accepted; floor/ceiling
views and doors at the side or behind the camera remain blocked.

The nearest registered doorway is selected before checking its input window.
A farther, wider door cannot steal a click just outside the nearer door's
window. Adjacent kitchen/bedroom and bathroom/bedroom openings choose the
closest heading; equivalent seam headings and exact ties behave consistently.
There is no unrestricted nearest-camera fallback. The same resolver drives
the control state, live click, walk-intent recheck and prefetch. Hidden VirtualTour
arrows have no legacy link bypass. Camera XYZ, door centres, links and POIs are
unchanged; no arrival turn, auto-aim or forced zoom is added.

Left/right turn the camera 15 degrees in the same panorama. Back turns around
180 degrees. They never choose another room. Minimap dots are intentional
direct jumps and use a useful default view of the chosen room.
Walking uses a visually registered arrival yaw instead of unrelated export
headings, retaining the user's look offset. Prefetch uses these same views.

Audited corrections include living -> kitchen at -13 degrees (the narrow
opening LEFT of the projecting wall), master entrance -> dining, dining ->
Bedroom 2, and common bathroom -> corridor, not Bedroom 3. Master core ->
entrance -> dining uses the approach point before leaving the room. The closed
kitchen utility door has no supplied view, so no route or invented pano is added.
Alternate kitchen/entrance captures remain in the source data with safe outgoing
routes, not competing nearly-identical forward destinations or duplicate POIs.

All 62 previews were reviewed across the four supplied contact sheets, with
full-size review of the distinct room views. Their rendered layouts match, so
the registered render-local openings are shared, independent of differing raw
coordinate headings. This does not certify that the supplied renders match
each unit's real architectural plan. Tests sweep every degree of every supplied
view, verify each registered opening, wall/closed-door blocking, room connectivity,
arrival directions, explicit jumps, and the separate unchanged legacy behavior.
Live Chrome checks covered the wall -> turn -> kitchen flow in residences
401/402/403/404, kitchen -> living, living -> corridor -> common bathroom, all
primary room POIs in 401, mirror/wall blocking, and master bathroom -> master
entrance -> dining. The last arrival was adjusted to face the dining table
rather than the window-side wall. The side controls were verified to retain the
current room. The extra nearly-identical source captures were visually reviewed
in the source contact sheets, not asserted to be separate architectural rooms.
The generated ~965 MB tile tree remains Git-ignored as an offline/upload copy.
It is no longer required by the website or unit tests. The R2 listing contained
all 8,060 expected files (964,889,869 bytes), with zero missing objects or file-size
mismatches against the upload tree. Public CDN checks covered all 62 metadata
records and previews, plus 124 sampled corner tiles, with successful CORS.
All four stack routes returned HTTP 200 with cloud configuration. Chrome checks
loaded residence 401's entrance and kitchen from the updated viewer. Its only
observed development warning was a hydration mismatch caused by the installed
Tag Assistant extension's `data-tag-assistant-prod-present` HTML attribute, not
a missing pano or CORS error. Navigation registrations and minimap POIs were not
changed for this delivery switch. The focused regression run passed 56 tests.

## Checks

```powershell
node node_modules/tsx/dist/cli.mjs --test lib/aira-interior-panos.test.ts lib/unit-interior-tours.test.ts
node node_modules/tsx/dist/cli.mjs scripts/verify-aira-interior-cloud.ts
```
