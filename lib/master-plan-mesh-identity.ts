/** Correct a mislabeled third-floor wall in the supplied 3ds Max exports.
 * Ground B-G03 is at y=1285; this duplicate is at y=10585 (three floors up).
 * Keep the override exact so other G03 surfaces and other blocks are untouched.
 */
export function correctMasterPlanMeshName(name: string): string {
  return /^g[ _]B_03_G03_Wall_1$/i.test(name.trim())
    ? "g_B_03_303_Wall"
    : name;
}

/** Prefer the corrected 60-unit export's explicit floor and flat numbers.
 * Retain support for the earlier component-level export on legacy models.
 * Three's GLTFLoader replaces spaces with underscores; accept either form.
 * This only identifies supplied geometry, never creates missing unit meshes. */
export function getAiraMasterPlanMeshIdentity(name: string): string | null {
  const canonical = /^Floor_(\d{2})_Unit_(\d{3,4})$/i.exec(name.trim());
  if (canonical) {
    const floor = Number(canonical[1]), flat = Number(canonical[2]);
    const unit = flat % 100;
    if (floor < 1 || floor > 12 || Math.floor(flat / 100) !== floor || unit < 1 || unit > 5) return null;
    return `Tower_A_${canonical[1]}_${flat}`;
  }
  const match = /^L(\d{2})[ _]+U(\d{2})[ _]*\|/i.exec(name.trim());
  if (!match) return null;
  const floor = Number(match[1]), unit = Number(match[2]);
  if (floor < 1 || floor > 12 || unit < 1 || unit > 5) return null;
  return `Tower_A_${match[1]}_${floor * 100 + unit}`;
}
