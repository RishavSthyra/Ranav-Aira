# Clubhouse room floor rings

The 14 replacement clubhouse panoramas have 32 authored, clickable floor rings.
The arrival lobby offers billiards, reception, the further corridor and the
kids' playroom. Other rings connect the lobby lounge, gym entrance, gym, yoga
studio, residents' lounge, waiting lounge and pool deck. Each room has a route
back to the arrival lobby using rings alone. Existing arrows, scene navigation
and the exterior exit pointer are unchanged.

Placement is explicit in `data/airaClubhouseGroundRings.ts`, reviewed against
the V2 CDN panoramas. Do not derive room links from nearest-neighbour cameras:
nearby cameras may be behind walls. Use clear photographed floor or a doorway
threshold, not furniture or pool water. The pool entrance leads onto the deck;
the poolside-lounge link is then visible from that deck rather than appearing
through the entrance pillar.

`lib/exterior-tour/clubhouse-room-hotspots.ts` converts each authored yaw/pitch
to a shared horizontal plane 1.65 panorama-space metres below the camera. This
is a rendering scale, not a claim about the exported building coordinates.
Rings reuse the white translucent exterior-ring mesh and its projected native
button. No tooltip, centre dot, floating animation or independent render loop
is added. Accessible names identify the destination room.

The existing panorama loader/transition handles clicks and blocks activation
during transitions. Room rings are scoped to the current AIRA clubhouse CDN
edition; they do not enable markers on unrelated tours. CDN delivery is unchanged.

## Verification

```powershell
npx tsx --test lib/exterior-tour/clubhouse-room-hotspots.test.ts lib/exterior-tour/clubhouse-data.test.ts lib/exterior-tour/jump-hotspots.test.ts
node scripts/review-clubhouse-room-rings.mjs
node scripts/test-clubhouse-room-rings.mjs --all-clicks
```

The browser audit needs the development server on port 3000. It uses an isolated
hidden Chrome profile, blocks local clubhouse asset URLs, checks the ring mesh
and hit target for every placement, exercises room navigation and a mobile tap,
and records runtime/CDN failures. Placement screenshots, contact sheets and the
audit report remain in ignored `output/clubhouse-room-rings/`.
