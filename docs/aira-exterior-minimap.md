# AIRA exterior site map

This map is used only by `/exterior-walkthrough`. The clubhouse map remains disabled.

## Sources and registration

- Artwork: [Final site plan — unlabelled — 8K](https://cdn.sthyra.com/RANAV/AIRA/Images/Aira%20-%20Final%20Site%20Plan%20-%20Unlabelled%20-%208K.avif), 8192 × 4034.
- CAD: `Z:\3D TEAM\PROJECTS\05 RANAV AIRA\CAD\Aira by Ranav_25112026_ABA_For Walkthrough team.dwg`.
- Ground-floor CAD shows the entrance porch/lobby, security room, visitor parking and basement entry/exit ramps. The rendered site image is rotated relative to the CAD. The clubhouse marker identifies its ground-floor entrance, not the tower roof.
- Children's play area, multipurpose court and pergola seating are confirmed visually in new zero-based exterior frames 15, 8 and 5 respectively. They are not labelled landscape features in this CAD. Evidence is recorded per POI in `data/airaExteriorMinimap.ts`.
- Image anchors and live camera positions are visual registration, not surveyed coordinates. The new 28-camera route uses a different coordinate origin/rotation: rotating it +82.7882 degrees around the first entrance camera registers it to the previously reviewed route. Piecewise interpolation on that route transfers its artwork registration to the new camera positions; raw nearest-neighbour lookup between different coordinate systems is not used. The court/pergola geometry differs between the plan render and panoramas, so one global world-to-image affine transform would drift there. Feature anchors remain separate from camera positions.
- Indoor rooms/pools beneath the roof are not added as exterior map destinations. Clubhouse entry still uses the existing rotating floor arrows.

## Display and maintenance

The supplied artwork is downsampled without cropping to 2400px and 640px WebP files. No full 8K texture is decoded while rotating the panorama. The compact map is circular, follows the camera position, and rotates with its heading. The expanded view is only the uncropped image with nine numbered, labelled buttons and a blue approximate-position dot; no heading, legend, or surrounding card. No per-frame React updates are used for the map.

Update POI anchors, panorama frames and view angles in `data/airaExteriorMinimap.ts`. Keep the CAD unchanged. Existing legacy minimap data belongs to the earlier project and must not be reused for AIRA.

Checks: `npx tsx --test lib/exterior-tour/aira-minimap.test.ts` and `node scripts/test-exterior-ground-rings.mjs --pois-only`.
