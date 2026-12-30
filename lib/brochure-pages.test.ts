import assert from "node:assert/strict";
import test from "node:test";
import fs from "node:fs";
import path from "node:path";
import { createHash } from "node:crypto";
import sharp from "sharp";
import brochure from "../public/brochures/aira-midnight-v5-updated-renders/manifest.json";
import { BROCHURE_PAGES, BROCHURE_PAGE_ASPECT_RATIO, BROCHURE_FLOOR_PLAN_START_PAGE, BROCHURE_LAST_PAGE_SRC, getBrochurePageWindow, getBrochurePageSize, getBrochureSpread, getBrochureActiveIndexes, getBrochureTurnTarget, getBrochureTurnIndexes } from "./brochure-pages";

test("all 40 AIRA AVIFs appear once in exact numbered order, without legacy TULA artwork", () => {
  const supplied = fs.readdirSync(path.join("public", brochure.folder)).filter(file => file.endsWith(".avif")).sort();
  assert.equal(BROCHURE_PAGES.length, 40);
  assert.equal(brochure.folder, "brochures/aira-midnight-v5-updated-renders");
  assert.equal(brochure.source.file, "AIRA-Midnight-V5-Updated-Renders-Individual-Pages.pdf");
  assert(brochure.totalBytes < 10 * 1024 * 1024, "The complete 40-page deck stays under 10 MiB");
  assert.deepEqual(brochure.pages.map(page => page.file), supplied);
  assert.equal(new Set(BROCHURE_PAGES.map(page => page.src)).size, 40);
  for (const [index, page] of BROCHURE_PAGES.entries()) {
    const url = new URL(page.src, "http://localhost");
    assert.equal(path.basename(decodeURIComponent(url.pathname)), supplied[index]);
    assert.equal(supplied[index], `page-${String(index + 1).padStart(3, "0")}.avif`);
    assert.equal(page.imageFit, "contain", "Never crop or stretch the supplied brochure pages");
    assert(page.alt.includes("AIRA by Ranav"));
  }
  assert.equal(BROCHURE_FLOOR_PLAN_START_PAGE, 28);
  assert.equal(BROCHURE_LAST_PAGE_SRC, BROCHURE_PAGES[39].src);
  assert.equal(BROCHURE_PAGES[39].isClosingPage, true);
});

test("every supplied AVIF retains its dimensions and has a correct cache revision", async () => {
  for (const page of brochure.pages) {
    const bytes = fs.readFileSync(path.join("public", brochure.folder, page.file));
    const meta = await sharp(bytes).metadata();
    assert.equal(meta.compression, "av1");
    assert.equal(meta.width, page.width);
    assert.equal(meta.height, page.height);
    assert.equal(meta.width, 1697);
    assert.equal(meta.height, 2400);
    assert.equal(bytes.length, page.bytes);
    assert.equal(createHash("sha256").update(bytes).digest("hex"), page.sha256);
    assert(page.psnrDb !== null && page.psnrDb >= 35);
    await sharp(bytes, { failOn: "error" }).raw().toBuffer();
    assert(BROCHURE_PAGES[page.page - 1].src.endsWith(`?v=${page.sha256.slice(0, 16)}`));
  }
});

test("preloading is a bounded window and every turn includes both visible and destination pages", () => {
  assert.deepEqual([...getBrochureActiveIndexes(0)], [0, 1, 2, 3, 4, 5, 6]);
  assert(getBrochureActiveIndexes(19).size <= 9);
  const jump = getBrochureActiveIndexes(0, 39);
  assert(jump.has(0) && jump.has(39));
  assert(jump.size <= 12 && !jump.has(20), "An End jump does not decode the entire book");
  assert(getBrochureActiveIndexes(0, null, 39).has(37), "Outgoing back pages survive Home until the renderer's last paint");
  assert.deepEqual(getBrochureTurnIndexes(0, 1), [0, 1, 2]);
  assert.deepEqual(getBrochureTurnIndexes(1, 3), [1, 2, 3, 4]);
  assert.equal(getBrochureTurnTarget(0, "next"), 1);
  assert.equal(getBrochureTurnTarget(1, "next"), 3);
  assert.equal(getBrochureTurnTarget(39, "previous"), 37);
  assert.equal(getBrochureTurnTarget(3, "previous"), 1);
  assert.equal(getBrochureTurnTarget(3, "next", true), 4);
});

test("desktop spreads pair inside pages and leave both covers alone, without skips or duplicates", () => {
  const starts = [0, ...Array.from({ length: 19 }, (_, index) => index * 2 + 1), 39];
  const spreads = starts.map(index => getBrochureSpread(index));
  assert.equal(spreads.length, 21);
  assert.deepEqual(spreads[0], [0]);
  assert.deepEqual(spreads[1], [1, 2]);
  assert.deepEqual(spreads.at(-2), [37, 38]);
  assert.deepEqual(spreads.at(-1), [39]);
  assert.deepEqual(spreads.flat(), Array.from({ length: 40 }, (_, index) => index));
  assert.deepEqual(getBrochureSpread(2), [1, 2]);
  for (let index = 0; index < 40; index++) assert.deepEqual(getBrochureSpread(index, true), [index]);
});

test("nearby-page preloads include the new floor-plan boundaries and stop at the ends", () => {
  assert.deepEqual(getBrochurePageWindow(30, { behind: 1, ahead: 1 }), BROCHURE_PAGES.slice(29, 32).map(page => page.src));
  assert.deepEqual(getBrochurePageWindow(0, { behind: 2, ahead: 1 }), BROCHURE_PAGES.slice(0, 2).map(page => page.src));
  assert.deepEqual(getBrochurePageWindow(39, { behind: 1, ahead: 5 }), BROCHURE_PAGES.slice(38).map(page => page.src));
});

test("brochure sizing fits wide, short-laptop and phone viewports without changing the PDF page ratio", () => {
  for (const [width, height, single] of [[1720, 968, false], [1170, 536, false], [828, 360, false], [294, 660, true], [224, 400, true]] as const) {
    const size = getBrochurePageSize(width, height, single);
    assert(size.width * (single ? 1 : 2) <= width + 1e-8);
    assert(size.height <= height + 1e-8);
    assert(Math.abs(size.width / size.height - BROCHURE_PAGE_ASPECT_RATIO) < 1e-10);
  }
  const viewer = fs.readFileSync("components/deck/FlipBookDeck.tsx", "utf8");
  assert.match(viewer, /showCover usePortrait=\{singlePage\}/);
  assert.match(viewer, /Previous brochure pages/);
  assert.match(viewer, /Next brochure pages/);
  assert.doesNotMatch(viewer, /desktopBottomPagerAllowance|MobileDeckLanding|LeafOverlay/);
  assert.match(viewer, /disableFlipByClick=\{false\}/);
});

test("desktop brochures fill the available padded height, with no top-toolbar allowance", () => {
  for (const [width, height] of [[1024, 600], [1366, 768], [1536, 864], [1920, 1080], [2560, 1440]]) {
    const blockPadding = Math.min(28, Math.max(16, height * .02));
    const size = getBrochurePageSize(width - 112 - 84, height - blockPadding * 2);
    assert.equal(size.height, height - blockPadding * 2);
    assert(size.width * 2 <= width - 112 - 84);
  }
  // A narrow/tall viewport must still fit both pages rather than crop the PDF.
  const narrowSpread = getBrochurePageSize(1024 - 112 - 84, 768 - 32);
  assert.equal(narrowSpread.width * 2, 1024 - 112 - 84);
  assert(narrowSpread.height < 768 - 32);
  const css = fs.readFileSync("components/deck/FlipBookDeck.module.css", "utf8");
  assert.match(css, /--reader-block-padding: clamp\(16px, 2dvh, 28px\)/);
  assert.match(css, /height: 100dvh/);
  assert.doesNotMatch(css, /padding: (?:88px|76px)|max\(76px/);
  assert.match(css, /env\(safe-area-inset-bottom\) \+ 60px/, "Leave the mobile menu's tap area clear");
});

test("only Project Overview moves its top utility buttons into the shared sidebar", () => {
  const chrome = fs.readFileSync("components/RouteChrome.tsx", "utf8");
  assert.match(chrome, /const isProjectOverviewRoute = pathname === "\/project-overview"/);
  assert.match(chrome, /showOverviewUtilities=\{isProjectOverviewRoute\}/);
  assert.match(chrome, /showCta=\{\s*!isProjectOverviewRoute &&/);
  const sidebar = fs.readFileSync("components/HomeFloatingDock.tsx", "utf8");
  assert.match(sidebar, /showOverviewUtilities = false/);
  assert.match(sidebar, /showOverviewUtilities && overviewUtilities\.map/);
  assert.match(sidebar, /label: "Contact Us", href: "tel:\+91-8088004411"/);
  assert.match(sidebar, /label: "Brochure", href: "\/project-overview"/);
  const mobile = fs.readFileSync("components/MobileSiteNav.tsx", "utf8");
  assert.match(mobile, /href="tel:\+91-8088004411"/);
  assert.match(mobile, /href="\/project-overview" data-menu-utility/);
});

test("the supplied background is preloaded site-wide, cached by its static fingerprint and separated from the sharp book", async () => {
  const background = fs.readFileSync("lib/project-overview-background.ts", "utf8");
  assert.match(background, /@\/public\/Edit _input_ _input is a measured picture of a real place_ s \(1\)\.avif/);
  const image = await sharp("public/Edit _input_ _input is a measured picture of a real place_ s (1).avif").metadata();
  assert.equal(image.compression, "av1");
  const layout = fs.readFileSync("app/layout.tsx", "utf8");
  assert.match(layout, /rel="preload" as="image" href=\{PROJECT_OVERVIEW_BACKGROUND_SRC\} fetchPriority="low"/);
  const viewer = fs.readFileSync("components/deck/FlipBookDeck.tsx", "utf8");
  assert.match(viewer, /src=\{PROJECT_OVERVIEW_BACKGROUND\}/);
  assert(viewer.indexOf("className={styles.glass}") < viewer.indexOf("ref={hostRef}"));
  const css = fs.readFileSync("components/deck/FlipBookDeck.module.css", "utf8");
  const backdropImage = css.split(".background {")[1].split("}")[0];
  assert.match(backdropImage, /object-fit: cover/);
  assert.doesNotMatch(css, /scale\(/, "Fill the screen with only the minimum cover crop, without additional zoom");
  const glass = css.split(".glass {")[1].split("}")[0];
  assert.match(glass, /background: linear-gradient\(125deg, #151c195c, #11181566 55%, #0b120f7a\)/);
  assert.match(css, /backdrop-filter: blur\(6\.4px\)/);
  assert.match(css, /backdrop-filter: blur\(4px\)/);
  assert.match(css, /\.viewport \{ position: relative; z-index: 2;/);
  const arrow = css.split(".arrow {")[1].split("}")[0];
  assert.match(arrow, /background: transparent/);
  assert.match(arrow, /border: 0/);
  assert.match(arrow, /box-shadow: none/);
});
