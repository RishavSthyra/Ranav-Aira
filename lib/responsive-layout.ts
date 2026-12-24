// Layout follows available CSS pixels, not touch capability or physical inches.
// Keep this aligned with Tailwind's lg (64rem) breakpoint.
export const DESKTOP_LAYOUT_MIN_WIDTH = 1024;
export const COMPACT_LAYOUT_QUERY = "(max-width: 1023px)";
export const COMPACT_DESKTOP_QUERY = "(min-width: 1024px) and (max-width: 1439px)";
export const isCompactLayoutWidth = (width: number) => width < DESKTOP_LAYOUT_MIN_WIDTH;
