// Bare-shell replacement renders have a different doorway bearing from the
// original furnished camera export. In PANO.00024-v2 the utility is on the
// right; in PANO.00023-v2 the exit doorway is straight ahead. The old world
// vector put the utility behind nearer dining panos, so no arrow selected it.
// Scope these bearings to the legacy IDs AND bare-shell mode; do not change
// the furnished views, source coordinates, or any of the 48 unit-plan graphs.
const LEGACY_BARE_SHELL_DOORWAY_BEARINGS = [
  ["spline_pano_05_F0024", "spline_pano_04_F0023", 90],
  ["spline_pano_04_F0023", "spline_pano_05_F0024", 0],
] as const;

export function getInteriorNavigationYawOverrides(
  isBareShellMode: boolean,
  configured: ReadonlyArray<readonly [string, string, number]>,
): ReadonlyArray<readonly [string, string, number]> {
  return isBareShellMode ? [...configured, ...LEGACY_BARE_SHELL_DOORWAY_BEARINGS] : configured;
}
