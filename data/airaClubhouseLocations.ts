import { AIRA_CLUBHOUSE_AVAILABLE_FRAMES } from "@/lib/exterior-tour/clubhouse-assets";

// Labels identify the camera's actual location, not whichever room is visible
// after turning the view. Reviewed against the replacement lobby pano previews.
const locations = {
  1: { name: "Clubhouse Entrance", description: "The arrival lobby and reception of the AIRA clubhouse." },
  2: { name: "Billiards Lounge", description: "An indoor billiards table with adjoining lounge seating." },
  3: { name: "Reception", description: "The clubhouse reception desk and adjacent seating." },
  4: { name: "Lobby Lounge", description: "Lounge seating beside the kids' playroom." },
  5: { name: "Kids' Playroom", description: "An indoor playroom with a climbing wall and activity table." },
  6: { name: "Gym Entrance", description: "The glass-fronted entrance to the clubhouse gym." },
  7: { name: "Gym", description: "Strength-training equipment, free weights and exercise bikes." },
  8: { name: "Yoga Studio", description: "A dedicated yoga space with mats, mirrors and exercise accessories." },
  9: { name: "Residents' Lounge", description: "A comfortable lounge with a large screen and group seating." },
  10: { name: "Clubhouse Corridor", description: "The corridor connecting reception, the gym and clubhouse amenities." },
  11: { name: "Waiting Lounge", description: "A quiet seating area beside the lift lobby." },
  12: { name: "Pool Entrance", description: "The entrance to the indoor swimming pool." },
  13: { name: "Indoor Pool", description: "The indoor pool with a cascading water feature." },
  14: { name: "Poolside Lounge", description: "Poolside loungers beside the indoor pool." },
} as const satisfies Record<(typeof AIRA_CLUBHOUSE_AVAILABLE_FRAMES)[number], { name: string; description: string }>;

export function getAiraClubhouseLocation(frame: number) {
  const location = locations[frame as keyof typeof locations];
  if (!location) throw new Error(`Missing clubhouse location name for frame ${frame}.`);
  return location;
}
