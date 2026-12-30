import { clamp, degToRad, wrapAngleRad } from "@/lib/exterior-tour/math";

export type DoorwayView = { yaw: number; pitch: number };
export type InteriorDoorwayLink = {
  fromId: string;
  toId: string;
  /** Angles are local to the rendered panorama, in degrees, not export/world yaw. */
  yawDegrees: number;
  halfWidthDegrees: number;
  arrivalYawDegrees: number;
};
export type InteriorDoorwayNavigation = {
  links: InteriorDoorwayLink[];
  defaultViews: Record<string, DoorwayView>;
  maxPitchDegrees: number;
  turnStepDegrees: number;
};

/** Keep the calibrated opening separate from its forgiving input zone.
 * A 15-degree arrow turn should not skip over an 8-degree doorway target.
 * Never expand into the legacy 90-degree side/behind-camera half-plane. */
export function getDoorwayForwardHalfWidthDegrees(link: InteriorDoorwayLink) {
  return clamp(link.halfWidthDegrees + 16, 28, 36);
}

// Accept a forward-facing sector, not pixel-perfect aiming at the door centre.
// Only registered openings are candidates; floor/ceiling and side/back-facing
// views still cannot choose an unrelated nearby camera. UI and clicks agree.
export function getDoorwayForwardLink(
  navigation: InteriorDoorwayNavigation,
  fromId: string,
  view: DoorwayView,
): InteriorDoorwayLink | null {
  if (![view.yaw, view.pitch].every(Number.isFinite) ||
      Math.abs(view.pitch) > degToRad(navigation.maxPitchDegrees)) return null;
  const candidates = navigation.links.filter(link => link.fromId === fromId)
    .map(link => ({ link, error: Math.abs(wrapAngleRad(view.yaw - degToRad(link.yawDegrees))) }))
    .filter(({ error }) => Number.isFinite(error))
    .sort((a, b) => Math.abs(a.error - b.error) > 1e-8 ? a.error - b.error :
      a.link.toId < b.link.toId ? -1 : a.link.toId > b.link.toId ? 1 : 0);
  const nearest = candidates[0];
  // Choose the closest opening BEFORE testing its input window. Otherwise a
  // farther, wider doorway can steal a click aimed just beside a narrower door.
  return nearest && nearest.error <= degToRad(getDoorwayForwardHalfWidthDegrees(nearest.link)) + 1e-8
    ? nearest.link : null;
}

export function getDoorwayArrivalView(
  navigation: InteriorDoorwayNavigation,
  fromId: string,
  toId: string,
  currentView: DoorwayView,
): DoorwayView {
  const link = navigation.links.find(value => value.fromId === fromId && value.toId === toId);
  if (!link) return navigation.defaultViews[toId] ?? { yaw: 0, pitch: 0 };
  // Render-local arrival calibration is independent of the 3ds Max heading.
  // Retain the user's small look offset instead of snapping or facing back.
  return {
    yaw: wrapAngleRad(degToRad(link.arrivalYawDegrees) +
      wrapAngleRad(currentView.yaw - degToRad(link.yawDegrees))),
    pitch: clamp(currentView.pitch, -degToRad(20), degToRad(20)),
  };
}

export function getDoorwayTurnYaw(
  navigation: InteriorDoorwayNavigation,
  yaw: number,
  direction: "left" | "right" | "backward",
) {
  return wrapAngleRad(yaw + degToRad(direction === "backward" ? 180 :
    navigation.turnStepDegrees * (direction === "left" ? -1 : 1)));
}
