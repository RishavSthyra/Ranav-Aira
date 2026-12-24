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

// Fail closed: a nearby camera, a side door, a wall, floor or ceiling is never
// a reason to leave a room. Only a visually registered opening straight ahead
// can be walked through. The same function drives the UI and the live click.
export function getDoorwayForwardLink(
  navigation: InteriorDoorwayNavigation,
  fromId: string,
  view: DoorwayView,
): InteriorDoorwayLink | null {
  if (![view.yaw, view.pitch].every(Number.isFinite) ||
      Math.abs(view.pitch) > degToRad(navigation.maxPitchDegrees)) return null;
  const candidates = navigation.links.filter(link => link.fromId === fromId)
    .map(link => ({ link, error: Math.abs(wrapAngleRad(view.yaw - degToRad(link.yawDegrees))) }))
    .filter(({ link, error }) => error <= degToRad(link.halfWidthDegrees) + 1e-8)
    .sort((a, b) => a.error - b.error);
  return candidates[0]?.link ?? null;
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
