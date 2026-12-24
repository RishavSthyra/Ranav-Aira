import assert from "node:assert/strict";
import test from "node:test";
import fs from "node:fs";
import path from "node:path";
import { createHash } from "node:crypto";
import sharp from "sharp";
import brochure from "../data/brochure-pages.json";
import { BROCHURE_PAGES, BROCHURE_FLOOR_PLAN_START_PAGE, BROCHURE_LAST_PAGE_SRC, getBrochurePageWindow } from "./brochure-pages";

test("all 82 new AVIFs appear once in exact numbered order, with no old artwork", () => {
  const supplied = fs.readdirSync(path.join("public", brochure.folder)).filter(file => file.endsWith(".avif")).sort();
  assert.equal(BROCHURE_PAGES.length, 82);
  assert.equal(brochure.folder, "Whispers of Trees - Web Pages 3000x2000 AVIF");
  assert.deepEqual(brochure.pages.map(page => page.file), supplied);
  assert.equal(new Set(BROCHURE_PAGES.map(page => page.src)).size, 82);
  for (const [index, page] of BROCHURE_PAGES.entries()) {
    const url = new URL(page.src, "http://localhost");
    assert.equal(path.basename(decodeURIComponent(url.pathname)), supplied[index]);
    assert.equal(Number(supplied[index].slice(0, 3)), index + 1);
    assert.equal(page.imageFit, "cover", "Every page must fill its frame without letterboxing");
    assert(!page.src.startsWith("/brochure/"));
  }
  assert.equal(BROCHURE_FLOOR_PLAN_START_PAGE, 31);
  assert.match(BROCHURE_PAGES[30].alt, /Tower A Flat 01/);
  assert.match(BROCHURE_PAGES[77].alt, /Tower D Flat 05/);
  assert.equal(BROCHURE_LAST_PAGE_SRC, BROCHURE_PAGES[81].src);
  assert.equal(BROCHURE_PAGES[81].isClosingPage, true);
});

test("every supplied AVIF retains its dimensions and has a correct cache revision", async () => {
  for (const page of brochure.pages) {
    const bytes = fs.readFileSync(path.join("public", brochure.folder, page.file));
    const meta = await sharp(bytes).metadata();
    assert.equal(meta.compression, "av1");
    assert.equal(meta.width, page.width);
    assert.equal(meta.height, page.height);
    const correctedFacts = page.file === "006 - Project Facts - Right.avif";
    assert.equal(meta.width, correctedFacts ? 1800 : 3000);
    assert.equal(meta.height, correctedFacts ? 1207 : 2000);
    assert.equal(bytes.length, page.bytes);
    assert.equal(createHash("sha256").update(bytes).digest("hex").slice(0, 16), page.revision);
  }
});

test("Project Facts uses the supplied 293-unit correction in page 6 with a fresh cache URL", () => {
  assert.equal(brochure.pages[5].file, "006 - Project Facts - Right.avif");
  assert.equal(brochure.pages[5].revision, "c16acc00a8293033");
  assert.equal(brochure.pages[5].bytes, 127373);
  assert.match(BROCHURE_PAGES[5].src, /\?v=c16acc00a8293033$/);
  assert(getBrochurePageWindow(4).includes(BROCHURE_PAGES[5].src));
});

test("nearby-page preloads include the new floor-plan boundaries and stop at the ends", () => {
  assert.deepEqual(getBrochurePageWindow(30, { behind: 1, ahead: 1 }), BROCHURE_PAGES.slice(29, 32).map(page => page.src));
  assert.deepEqual(getBrochurePageWindow(0, { behind: 2, ahead: 1 }), BROCHURE_PAGES.slice(0, 2).map(page => page.src));
  assert.deepEqual(getBrochurePageWindow(81, { behind: 1, ahead: 5 }), BROCHURE_PAGES.slice(80).map(page => page.src));
});
