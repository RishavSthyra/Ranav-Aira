// Compatibility entry point for retained interior viewers. Runtime defaults are
// data-only and do not require any legacy TULA minimap image or viewer module.
export {
  INTERIOR_PANO_CONFIG,
  INTERIOR_PANO_ROOM_LABELS,
  KITCHEN_FOYER_PANO_BASE_PATH,
  KITCHEN_FOYER_BARE_SHELL_PANO_BASE_PATH,
  KITCHEN_FOYER_BALCONY_PANO_BASE_PATH,
  KITCHEN_FOYER_ADDITIONAL_NAVIGATION_PAIRS,
  KITCHEN_FOYER_BLOCKED_NAVIGATION_PAIRS,
  KITCHEN_FOYER_NAVIGATION_YAW_OVERRIDES,
} from "@/lib/legacy-interior-config";
