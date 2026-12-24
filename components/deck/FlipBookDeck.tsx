"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import HTMLFlipBook from "react-pageflip";
import Image from "next/image";
import { ChevronLeft, ChevronRight } from "lucide-react";
import BrochureImagePage from "./BrochureImagePage";
import { scheduleBrochureImageWarmup } from "@/lib/brochure-image-preload";
import { BROCHURE_PAGES, getBrochurePageSize, getBrochurePageWindow, getBrochureSpread } from "@/lib/brochure-pages";
import { PROJECT_OVERVIEW_BACKGROUND } from "@/lib/project-overview-background";
import styles from "./FlipBookDeck.module.css";

type PageFlipInstance = {
  flipNext: (corner?: "top" | "bottom") => void;
  flipPrev: (corner?: "top" | "bottom") => void;
  turnToPage: (page: number) => void;
};
type FlipBookRef = { pageFlip: () => PageFlipInstance | undefined };
type FlipBookState = "user_fold" | "fold_corner" | "flipping" | "read";

export default function FlipBookDeck() {
  const hostRef = useRef<HTMLDivElement>(null);
  const bookRef = useRef<FlipBookRef | null>(null);
  const [space, setSpace] = useState<{ width: number; height: number; singlePage: boolean } | null>(null);
  const [currentPage, setCurrentPage] = useState(0);
  const [bookState, setBookState] = useState<FlipBookState>("read");
  const [reducedMotion, setReducedMotion] = useState(false);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    const measure = () => {
      const { width, height } = host.getBoundingClientRect();
      setSpace(previous => {
        const next = { width: Math.floor(width), height: Math.floor(height), singlePage: window.innerWidth < 640 };
        return previous?.width === next.width && previous.height === next.height && previous.singlePage === next.singlePage
          ? previous : next;
      });
    };
    const observer = new ResizeObserver(measure);
    observer.observe(host);
    measure();
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    const media = window.matchMedia("(prefers-reduced-motion: reduce)");
    const sync = () => setReducedMotion(media.matches);
    sync();
    media.addEventListener("change", sync);
    return () => media.removeEventListener("change", sync);
  }, []);

  const singlePage = space?.singlePage ?? false;
  const spread = getBrochureSpread(currentPage, singlePage);
  const size = space ? getBrochurePageSize(space.width, space.height, singlePage) : null;
  const lastPageIndex = BROCHURE_PAGES.length - 1;
  const canGoBack = currentPage > 0;
  const canGoNext = spread.at(-1)! < lastPageIndex;
  const busy = bookState !== "read";

  const turn = useCallback((direction: "previous" | "next") => {
    if (busy || (direction === "previous" ? !canGoBack : !canGoNext)) return;
    const book = bookRef.current?.pageFlip();
    if (direction === "previous") book?.flipPrev("bottom");
    else book?.flipNext("bottom");
  }, [busy, canGoBack, canGoNext]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey ||
        (event.target instanceof HTMLElement && event.target.closest("input, textarea, select, [contenteditable=true], dialog"))) return;
      if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
        event.preventDefault();
        turn(event.key === "ArrowLeft" ? "previous" : "next");
      } else if (!busy && (event.key === "Home" || event.key === "End")) {
        event.preventDefault();
        bookRef.current?.pageFlip()?.turnToPage(event.key === "Home" ? 0 : lastPageIndex);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [busy, lastPageIndex, turn]);

  useEffect(() => scheduleBrochureImageWarmup(BROCHURE_PAGES.map(page => page.src), {
    cacheOnly: true, criticalCount: 3, concurrency: 2,
  }), []);

  useEffect(() => scheduleBrochureImageWarmup(getBrochurePageWindow(currentPage, { behind: 2, ahead: 4 }), {
    criticalCount: 3, concurrency: 2,
  }), [currentPage]);

  const pages = useMemo(() => BROCHURE_PAGES.map((page, index) => (
    <BrochureImagePage key={page.id} src={page.src} alt={page.alt} pageLabel={page.label}
      priority={index < 3} imageFit="contain" width={page.width} height={page.height} />
  )), []);

  // StPageFlip reserves two page widths even for a cover. Recenter the actual
  // visible cover, not that empty half; inside spreads keep their shared spine.
  const coverShift = !singlePage && size
    ? currentPage === 0 ? -size.width / 2 : currentPage === lastPageIndex ? size.width / 2 : 0
    : 0;
  const status = spread.length === 1
    ? `${currentPage === 0 ? "Front cover" : currentPage === lastPageIndex ? "Back cover" : `Page ${currentPage + 1}`} of ${BROCHURE_PAGES.length}`
    : `Pages ${spread[0] + 1} and ${spread[1] + 1} of ${BROCHURE_PAGES.length}`;

  return (
    <section className={styles.reader} aria-label="AIRA by Ranav brochure" aria-roledescription="book reader">
      <Image src={PROJECT_OVERVIEW_BACKGROUND} alt="" fill sizes="100vw" unoptimized
        className={styles.background} aria-hidden="true" />
      <div className={styles.glass} aria-hidden="true" />
      <h1 className="sr-only">AIRA by Ranav brochure</h1>
      <div ref={hostRef} className={styles.viewport}>
        {size && space ? (
          <div className={styles.frame} data-brochure-spread={spread.map(index => index + 1).join("-")}
            data-brochure-layout={singlePage ? "single" : "spread"}
            style={{ width: size.width * spread.length, height: size.height }}>
            <div className={styles.bookPosition}>
              <div className={styles.bookOffset} style={{ transform: `translateX(${coverShift}px)` }}>
                <HTMLFlipBook key={`${size.width}-${size.height}-${singlePage}`} ref={bookRef}
                  width={size.width} height={size.height} size="fixed"
                  minWidth={size.width} maxWidth={size.width} minHeight={size.height} maxHeight={size.height}
                  showCover usePortrait={singlePage} autoSize={false} startPage={currentPage}
                  drawShadow maxShadowOpacity={0.24} flippingTime={reducedMotion ? 1 : 650}
                  mobileScrollSupport={false} startZIndex={1} clickEventForward useMouseEvents
                  swipeDistance={30} showPageCorners={!reducedMotion} disableFlipByClick={false}
                  onInit={() => setBookState("read")}
                  onFlip={event => setCurrentPage(event.data)}
                  onChangeState={event => setBookState(event.data as FlipBookState)}
                  className={styles.book} style={{ width: size.width * (singlePage ? 1 : 2), height: size.height }}>
                  {pages}
                </HTMLFlipBook>
              </div>
            </div>
            <button type="button" className={`${styles.arrow} ${styles.previous}`}
              onClick={() => turn("previous")} disabled={!canGoBack || busy}
              aria-label="Previous brochure pages" aria-controls="brochure-page-status">
              <ChevronLeft size={24} strokeWidth={1.6} aria-hidden="true" />
            </button>
            <button type="button" className={`${styles.arrow} ${styles.next}`}
              onClick={() => turn("next")} disabled={!canGoNext || busy}
              aria-label="Next brochure pages" aria-controls="brochure-page-status">
              <ChevronRight size={24} strokeWidth={1.6} aria-hidden="true" />
            </button>
          </div>
        ) : (
          <div className={styles.initialCover}>
            <BrochureImagePage src={BROCHURE_PAGES[0].src} alt={BROCHURE_PAGES[0].alt}
              pageLabel="Front cover" priority mode="stacked" imageFit="contain" />
          </div>
        )}
      </div>
      <p id="brochure-page-status" className="sr-only" aria-live="polite" aria-atomic="true">{status}</p>
    </section>
  );
}
