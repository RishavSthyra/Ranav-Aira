# Exterior road jump rings

Exterior-only navigation cues are horizontal Three.js rings with a white rim and translucent white centre. The normal points up, so the apparent ellipse, size and perspective follow the user's view of the road. They do not billboard, bob, rotate, or rise on hover. There is no centre dot or hover tooltip. The existing directional arrows and clubhouse doorway pointer remain available.

The new 28 supplied camera coordinates are centimetres, with every camera at Z=213 above the road datum Z=0. Each ring sits at road height, with only 8 mm rendering clearance. Its bearing follows a real preceding/following route stop. Gaps now reach 14.01 m, so the visible cue is capped at 6 m along that segment rather than put at a distant horizon. The default radius is 0.55 m. Reviewed gate/fence exceptions and small stepping-stone footprints are specific to this V3 render batch, not copied by old frame number.

Visual review found closed entrance-gate and court-fence crossings in the exported camera route. `data/airaExteriorGroundRings.ts` explicitly calibrates these cues onto nearby visible hard surfaces without changing their destinations. Gate-adjacent cues stop before the gate, the gate-intersection cameras use the available internal paving, court-side cues stay on painted court surface, and stepping-stone rings are smaller to avoid grass joints. Their visual bearing can differ from the hidden destination behind an obstruction; these are continuation cues, not claims of a physically open gate. No automatic depth/grass detection is claimed.

Clicking a ring uses the existing heading-preserving pano loader, now on cloud-only `https://cdn.sthyra.com/RANAV/AIRA/Panos/exterior-panos-v3`, and can advance multiple stops along a straight route (up to 28 m). At sharp bends, the jump shortens to the next camera rather than cutting a corner. The wider V3 spacing currently yields one- or two-stop jumps. There are two cues at interior route stops and one at either endpoint. Anchor and destination IDs are deliberately separate: the nearby road footprint is a cue for continuing farther along that route. Directional arrows traverse adjacent exported cameras plus explicitly reviewed paved junction links, never arbitrary proximity shortcuts across fences/buildings.

`lib/exterior-tour/jump-hotspots.ts` owns route safety, destinations, anchor coordinates and road elevation. `lib/exterior-tour/ground-ring.ts` owns the horizontal meshes. `components/tour/useExteriorJumpHotspots.ts` manages scene cleanup and matching native buttons with minimum 48×48 pixel tap targets. Meshes do not intercept pano raycasts. Drag cancellation, keyboard access, navigation locking and transition-time hiding are retained.

The hook projects during the viewer's existing render events; it starts no timer, animation loop or continuous rendering request. All geometries and materials are disposed on scene changes. PSV's own Vector3 instance is used for its instanceof-based visibility check because the application and PSV currently bundle different Three.js versions.

Verification:

```sh
npx tsx --test lib/exterior-tour/jump-hotspots.test.ts lib/exterior-tour/walkthrough-layout.test.ts
node scripts/test-exterior-ground-rings.mjs --all --navigation
```

The browser audit navigates all 28 real exterior panoramas, faces all 54 rings, checks mesh height and tap targets, and tests an actual multi-stop mouse click, cleanup and mobile layout. `--navigation` additionally clicks every forward arrow along the full route and all nine minimap destinations. Screenshots/contact sheets and the machine-readable audit stay in ignored `output/aira-exterior-v3/ground-rings/`. Placement must also be visually reviewed against the rendered road surfaces; coordinate validation alone cannot establish visibility through photographed structures.

`aira-data.test.ts` verifies all new CDN URL mappings without local assets. The browser audit blocks local pano URLs and rejects requests to older exterior batches. `verify-aira-exterior-local.mjs` checks the generated upload copy; `verify-aira-exterior-v3-cloud.mjs` compares every CDN object against that copy and fully decodes all uploaded images.
