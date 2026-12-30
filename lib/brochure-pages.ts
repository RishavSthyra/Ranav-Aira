import brochure from "../public/brochures/aira-midnight-v5-updated-renders/manifest.json";

export const BROCHURE_PAGE_WIDTH = brochure.pages[0].width;
export const BROCHURE_PAGE_HEIGHT = brochure.pages[0].height;
export const BROCHURE_PAGE_ASPECT_RATIO = BROCHURE_PAGE_WIDTH / BROCHURE_PAGE_HEIGHT;
export const BROCHURE_FLOOR_PLAN_START_PAGE = 28;

export type BrochurePage = {
  id: string;
  src: string;
  alt: string;
  label: string;
  width: number;
  height: number;
  imageFit?: "contain" | "cover";
  isClosingPage?: boolean;
};

// Preserve the complete AIRA portrait pages, including both standalone covers.
export const BROCHURE_PAGES: BrochurePage[] = brochure.pages.map((page, index) => ({
  id: `brochure-page-${index + 1}`,
  src: `${page.src}?v=${page.sha256.slice(0, 16)}`,
  alt: `AIRA by Ranav brochure - ${index === 0 ? "front cover" : index === brochure.pages.length - 1 ? "back cover" : `page ${index + 1}`}`,
  label: `Page ${index + 1}`,
  width: page.width,
  height: page.height,
  imageFit: "contain",
  isClosingPage: index === brochure.pages.length - 1,
}));

export const BROCHURE_FIRST_PAGE_SRC = BROCHURE_PAGES[0]?.src ?? "";
export const BROCHURE_LAST_PAGE_SRC = BROCHURE_PAGES.at(-1)?.src ?? "";
export const BROCHURE_PRIORITY_PAGE_SRCS = BROCHURE_PAGES.slice(0, 3).map(page => page.src);

/** Zero-based page indexes: [cover], [2, 3], ... [38, 39], [back cover]. */
export function getBrochureSpread(currentIndex: number, singlePage = false) {
  const last = BROCHURE_PAGES.length - 1;
  const index = Math.max(0, Math.min(last, Math.trunc(currentIndex)));
  if (singlePage || index === 0 || index === last) return [index];
  const left = index % 2 === 1 ? index : index - 1;
  return [left, left + 1];
}

export function getBrochureTurnTarget(currentIndex: number, direction: "previous" | "next", singlePage = false) {
  const spread = getBrochureSpread(currentIndex, singlePage);
  if (singlePage) return Math.max(0, Math.min(BROCHURE_PAGES.length - 1, currentIndex + (direction === "next" ? 1 : -1)));
  return direction === "next" ? Math.min(BROCHURE_PAGES.length - 1, spread.at(-1)! + 1)
    : Math.max(0, spread[0] - 2);
}

export function getBrochureTurnIndexes(currentIndex: number, targetIndex: number, singlePage = false) {
  return [...new Set([...getBrochureSpread(currentIndex, singlePage), ...getBrochureSpread(targetIndex, singlePage)])];
}

export function getBrochureActiveIndexes(currentIndex: number, requestedIndex: number | null = null, outgoingIndex: number | null = null) {
  const indexes = new Set<number>();
  for (const center of [currentIndex, requestedIndex, outgoingIndex]) {
    if (center === null) continue;
    for (let index = Math.max(0, center - 2); index <= Math.min(BROCHURE_PAGES.length - 1, center + 6); index++) indexes.add(index);
  }
  return indexes;
}

export function getBrochurePageSize(availableWidth: number, availableHeight: number, singlePage = false) {
  const columns = singlePage ? 1 : 2;
  const height = Math.max(1, Math.min(availableHeight, availableWidth / columns / BROCHURE_PAGE_ASPECT_RATIO));
  return { width: height * BROCHURE_PAGE_ASPECT_RATIO, height };
}

export function getBrochurePageWindow(
  currentIndex: number,
  { behind = 1, ahead = 4 }: { behind?: number; ahead?: number } = {},
) {
  const startIndex = Math.max(0, currentIndex - behind);
  const endIndex = Math.min(BROCHURE_PAGES.length, currentIndex + ahead + 1);
  return BROCHURE_PAGES.slice(startIndex, endIndex).map(page => page.src);
}
