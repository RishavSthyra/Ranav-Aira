Shared furnished interiors (not unit-specific bare-shell tours)

3-5bhk: user-confirmed 3.5 BHK, despite the source directory being named 3 BHK.
19 native 12288 x 6144 JPEG panoramas.
4bhk: 23 native 8640 x 4320 PNG panoramas.

Each tour.json explicitly maps camera group + local render index to the
coordinate export's global frame. sourceImageFilename preserves the export
name; image_filename and panoFolder identify the actual rendered image/tiles.
coordinates.original.json is the unmodified source coordinate file. Unrendered
stationary endpoint records are listed in ignoredStationaryCoordinateIds.

Run npm run prepare:furnished-panos from the project root to generate/verify
both sets with scripts/generate-panos.ts. Requires TULA_3bhk_4bhk locally.
Source images are never modified. Existing generated tiles can be reused.

Local media directories (ignored by Git):
public/interior-furnished-3-5bhk-v1
public/interior-furnished-4bhk-v1
These are generation/upload copies, not runtime dependencies. Runtime uses
the uploaded R2 keys TULA/Panos/interior-furnished-3-5bhk-v1 and
TULA/Panos/interior-furnished-4bhk-v1 through the existing signed asset worker.
There is no local media fallback. Coordinate and tour JSON stay in local data.

All canonical 3.5 BHK units share the 3-5bhk furnished tour. All canonical
4 BHK units share the 4bhk furnished tour. Their bare-shell configuration and
floor-plan minimap still come from the original tower/flat/floor-variant plan.
All canonical 3 BHK units now share the original kitchen/foyer furnished tour.
Their bare shells remain specific to the selected tower, flat and floor variant.
The original C-03/C-04 even-floor furnished/bare-shell pair remains unchanged.
New furnished tours have arrows and clickable representative floor-plan POIs;
the point-selector dropdown is hidden. They use the corrected normal A-04
3.5 BHK / A-01 4 BHK First+Odd plan artwork, not the selected unit's bare-shell
map. minimap-points.json pins each POI to its stable pano ID and source artwork
key. Values are percentages of the unrotated image, not route-bounding-box
coordinates. The portrait 4 BHK artwork and its dots rotate together at display
time; changing the active pano, viewport or array order never reassigns a dot.
The 4 BHK registration uses the A-01 plan coordinate calibration as a starting
point. Room entrances and repeated export endpoints were reviewed against all
23 rendered previews; 3.5 BHK anchors were reviewed against all 19 previews and
the A-04 room boundaries. These are manually calibrated navigation locations,
not survey measurements. Furnished furniture differs from the plan illustration.
Some exported endpoints repeat x/y despite showing different rendered positions:
retain the separate ID-based anchors instead of deduplicating or auto-spacing.
Regenerate contact sheets and numbered plan overlays with
PLAN_TEST_ASSET_ROOT set to a local R2 mirror, then run
node scripts/inspect-furnished-minimap.cjs. Source media is never modified.
Furnished movement follows explicit spline/branch links. Arrows accept connected
destinations in the requested half-plane (less than 90 degrees off-axis), so a
diagonal doorway does not require a minimap jump or precise camera alignment.
There is no visited/unvisited gate. Repeated export coordinates have an explicit
sequential direction. Perpendicular/backward targets and blocked walls remain
excluded; loading guards and balcony return behaviour are unchanged.
render-heading-overrides.json corrects four rendered centre headings that differ
from the source export. Runtime updates heading vectors together, preserving
world-space view direction between panoramas. Original exports stay unchanged.
The overrides were checked using spherical feature matching on cloud previews:
3.5 BHK camera 3 render 0 = 180 degrees, render 1 = 90 degrees;
4 BHK camera 3 render 0 = 0 degrees, camera 6 render 1 = 180 degrees.
Developer diagnostic: scripts/inspect-furnished-heading.py uses optional OpenCV
and NumPy to compare previews (not required by the app/build).
Dimensions remain hidden for these new tours.

4 BHK arrow routing correction (December 2026):
The camera-3 first render is on the dining/hallway junction, not at the kitchen
position in the export. Camera-4's first render and camera-6's first render are
also shared hallway positions. Route through these junctions before branching
into the rooms; do not let a nearer collinear target hide another room's arrow.
navigation-bearing-overrides.json records reviewed view-relative bearings in
both directions. Kitchen entry -> kitchen is Forward, kitchen -> entry is Right;
the onward utility route stays Forward. The wider directional allowance applies
to both representative furnished tours without changing their route links.
The original coordinates, media, POIs, 3.5 BHK and bare-shell routes are unchanged.
scripts/inspect-furnished-bearings.py provides optional spherical translation
diagnostics against downloaded previews. Low-parallax/low-match pairs are not
reliable calibrations. Tests cover the doorway directions, A-801 with balconies,
all allowed links over a full yaw sweep, and real browser arrow traversal:
  npx tsx scripts/test-interior-arrow-navigation.ts --4bhk-only

Living-room junction follow-up: Pano05.00000 (Pano_Spline_05_F0016)
also connects directly to Pano01.00001 (Pano_Spline_01_F0001) across the
open living-room path. Both renders face this link at relative yaw 180 degrees.
Retain the separate foyer connection; a visitor facing dining should not need
to go sideways into the foyer first. Regression tests cover the screenshot
facing, both directions, and continuing forward into dining after arrival.
