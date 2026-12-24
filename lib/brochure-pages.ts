import brochure from "../data/brochure-pages.json";

export const BROCHURE_PAGE_WIDTH = brochure.pages[0].width;
export const BROCHURE_PAGE_HEIGHT = brochure.pages[0].height;
export const BROCHURE_PAGE_ASPECT_RATIO = BROCHURE_PAGE_WIDTH / BROCHURE_PAGE_HEIGHT;
export const PROJECT_OVERVIEW_BACKGROUND_SRC = "/brochure 2 (1).avif";
export const BROCHURE_FLOOR_PLAN_START_PAGE = 31;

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

// Keep descriptive filenames; version the URL when the manifest is regenerated.
export const BROCHURE_PAGES: BrochurePage[] = brochure.pages.map((page, index) => ({
  id: `brochure-page-${index + 1}`,
  src: `/${encodeURIComponent(brochure.folder)}/${encodeURIComponent(page.file)}?v=${page.revision}`,
  alt: page.file.replace(/^\d+ - /, "").replace(/\.avif$/i, ""),
  label: `Page ${index + 1}`,
  width: page.width,
  height: page.height,
  imageFit: "cover",
  isClosingPage: index === brochure.pages.length - 1,
}));

export const BROCHURE_FIRST_PAGE_SRC = BROCHURE_PAGES[0]?.src ?? "";
export const BROCHURE_LAST_PAGE_SRC = BROCHURE_PAGES.at(-1)?.src ?? "";
export const BROCHURE_PRIORITY_PAGE_SRCS = BROCHURE_PAGES.slice(0, 2).map(page => page.src);

export function getBrochurePageWindow(
  currentIndex: number,
  { behind = 1, ahead = 4 }: { behind?: number; ahead?: number } = {},
) {
  const startIndex = Math.max(0, currentIndex - behind);
  const endIndex = Math.min(BROCHURE_PAGES.length, currentIndex + ahead + 1);
  return BROCHURE_PAGES.slice(startIndex, endIndex).map(page => page.src);
}
