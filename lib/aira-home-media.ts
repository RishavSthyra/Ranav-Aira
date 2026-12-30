// Local optimized assets. The large original is never requested by the site.
export const AIRA_HOME_FIRST_VIDEO = "/aira-home/cloud-timelapse-hevc.mp4";
export const AIRA_HOME_FIRST_PREVIEW = "/aira-home/cloud-timelapse-preview.avif";
export const AIRA_HOME_NIGHT_TO_DAY_VIDEO = "/aira-home/night-to-day-hevc.mp4";
// One encoded cycle: first clip -> night-to-day -> first, with both joins blended.
export const AIRA_HOME_VIDEO = "/aira-home/day-night-cycle-hevc-v1.mp4";
export const AIRA_HOME_PREVIEW = "/aira-home/day-night-cycle-preview-v1.avif";
// Keep the new first frame visible when playback is unavailable (no unrelated image).
export const AIRA_HOME_PREVIEW_FALLBACK = AIRA_HOME_PREVIEW;
