/** Location copy follows the exterior camera route, not the camera's facing direction. */
const locations = {
  entrance: { name: "Main entrance", description: "The arrival gateway into AIRA." },
  clubhouse: { name: "Clubhouse entrance", description: "The glass-fronted entrance to the ground-floor clubhouse." },
  pergola: { name: "Pergola seating", description: "Shaded seating beside the landscaped court-side walkway." },
  court: { name: "Multipurpose court", description: "The outdoor court beside the pergola and gardens." },
  approach: { name: "Clubhouse walkway", description: "The walkway connecting the clubhouse entrance and outdoor court." },
  garden: { name: "Garden driveway", description: "The landscaped driveway along the residential building." },
  play: { name: "Children’s play area", description: "The play garden beside the rear driveway." },
  rear: { name: "Rear driveway", description: "The driveway around the rear of the residential building." },
  basementEntry: { name: "Basement entry", description: "The driveway alongside the basement entry ramp." },
  basementExit: { name: "Basement exit", description: "The approach beside the basement exit ramp." },
  parking: { name: "Visitor parking", description: "Visitor parking on the approach to the main entrance." },
} as const;

export function getAiraExteriorLocation(frame: number) {
  if (frame <= 1 || frame >= 25) return locations.entrance;
  if (frame === 2 || frame === 24) return locations.clubhouse;
  if (frame <= 6) return locations.pergola;
  if (frame <= 9) return locations.court;
  if (frame === 10) return locations.approach;
  if (frame <= 13) return locations.garden;
  if (frame <= 15) return locations.play;
  if (frame <= 18) return locations.rear;
  if (frame <= 20) return locations.basementEntry;
  if (frame <= 22) return locations.basementExit;
  return locations.parking;
}
