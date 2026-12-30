"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type SyntheticEvent } from "react";
import HTMLFlipBook from "react-pageflip";
import Image from "next/image";
import { ChevronLeft, ChevronRight } from "lucide-react";
import BrochureImagePage from "./BrochureImagePage";
import { scheduleBrochureImageWarmup } from "@/lib/brochure-image-preload";
import { BROCHURE_PAGES, getBrochurePageSize, getBrochureSpread, getBrochureActiveIndexes, getBrochureTurnTarget, getBrochureTurnIndexes } from "@/lib/brochure-pages";
import { areBrochurePagesDecoded, waitForBrochurePages } from "@/lib/brochure-turn-readiness";
import { BrochureLoadContext } from "./BrochureLoadContext";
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
  const [decodedInitial, setDecodedInitial] = useState<ReadonlySet<number>>(() => new Set());
  const [decodedLayouts, setDecodedLayouts] = useState<ReadonlySet<string>>(() => new Set());
  const [requestedPage, setRequestedPage] = useState<number | null>(null);
  const [outgoingPage, setOutgoingPage] = useState<number | null>(null);
  const currentPageRef = useRef(0);
  const releaseOutgoingRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const [preparing, setPreparing] = useState(false);
  const [pageError, setPageError] = useState<string | null>(null);
  const manualTurnRef = useRef(false);
  const preparingRef = useRef(false);
  const mountedRef = useRef(true);
  const layoutKey = space ? `${space.width}-${space.height}-${space.singlePage}` : "initial";
  const firstPagesReady = [0, 1, 2].every(index => decodedInitial.has(index));
  const onDecoded = useCallback((index: number) => {
    if (index < 0) return;
    const token = `${layoutKey}:${index}`;
    setDecodedLayouts(previous => previous.has(token) ? previous : new Set([...previous, token]));
    if (index <= 2) setDecodedInitial(previous => previous.has(index) ? previous : new Set([...previous, index]));
  }, [layoutKey]);
  const activeIndexes = useMemo(() => getBrochureActiveIndexes(currentPage, requestedPage, outgoingPage), [currentPage, requestedPage, outgoingPage]);
  const handleFlip = useCallback((page: number) => {
    // StPageFlip hides the old HTML page on its next render. Keep its decoded
    // image through that paint and the cover recenter, even for a distant jump.
    setOutgoingPage(currentPageRef.current);
    currentPageRef.current = page;
    setCurrentPage(page);
    setRequestedPage(null);
    clearTimeout(releaseOutgoingRef.current);
    releaseOutgoingRef.current = setTimeout(() => setOutgoingPage(null), 700);
  }, []);
  const onPageError = useCallback((index: number) => {
    if (index >= 0 && index <= 2) setPageError("A brochure image couldn't load. Please retry.");
  }, []);
  const priorityIndexes = useMemo(() => new Set([
    ...getBrochureSpread(currentPage),
    ...getBrochureSpread(getBrochureTurnTarget(currentPage, "next")),
    ...(requestedPage === null ? [] : getBrochureSpread(requestedPage)),
  ]), [currentPage, requestedPage]);
  const loadContext = useMemo(() => ({ activeIndexes, priorityIndexes, onDecoded, onError: onPageError }), [activeIndexes, priorityIndexes, onDecoded, onPageError]);
  useEffect(() => {
    mountedRef.current = true;
    return () => { mountedRef.current = false; clearTimeout(releaseOutgoingRef.current); };
  }, []);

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
  const layoutReady = firstPagesReady && spread.every(index => decodedLayouts.has(`${layoutKey}:${index}`));
  const size = space ? getBrochurePageSize(space.width, space.height, singlePage) : null;
  const lastPageIndex = BROCHURE_PAGES.length - 1;
  const canGoBack = currentPage > 0;
  const canGoNext = spread.at(-1)! < lastPageIndex;
  const busy = preparing || bookState === "flipping" || bookState === "user_fold";

  const requestPage = useCallback(async (target: number, direction?: "previous" | "next") => {
    const host = hostRef.current;
    if (!host || busy || manualTurnRef.current || !layoutReady || target === currentPage) return;
    manualTurnRef.current = true;
    preparingRef.current = true;
    setRequestedPage(target);
    setPreparing(true);
    setPageError(null);
    let started = false;
    try {
      await waitForBrochurePages(host, getBrochureTurnIndexes(currentPage, target, singlePage));
      if (!mountedRef.current) return;
      const book = bookRef.current?.pageFlip();
      if (!book) throw new Error("Book is not ready");
      preparingRef.current = false;
      if (direction === "previous") book.flipPrev("bottom");
      else if (direction === "next") book.flipNext("bottom");
      else { book.turnToPage(target); manualTurnRef.current = false; }
      started = true;
    } catch {
      if (mountedRef.current) setPageError("That page couldn't load. Please try again.");
    } finally {
      preparingRef.current = false;
      if (!started) manualTurnRef.current = false;
      if (mountedRef.current) setPreparing(false);
    }
  }, [busy, layoutReady, currentPage, singlePage]);
  const turn = useCallback((direction: "previous" | "next") => {
    if (direction === "previous" ? !canGoBack : !canGoNext) return;
    void requestPage(getBrochureTurnTarget(currentPage, direction, singlePage), direction);
  }, [canGoBack, canGoNext, currentPage, singlePage, requestPage]);
  const nativePagesReady = () => {
    const required = ["previous", "next"].flatMap(direction => getBrochureTurnIndexes(currentPage,
      getBrochureTurnTarget(currentPage, direction as "previous" | "next", singlePage), singlePage));
    return layoutReady && areBrochurePagesDecoded(hostRef.current, [...new Set(required)]);
  };
  const stopNative = (event: SyntheticEvent) => { event.stopPropagation(); };
  const prepareNativeTurn = (event: SyntheticEvent<HTMLElement>, clientX: number) => {
    if (manualTurnRef.current || busy || !layoutReady) { stopNative(event); return; }
    if (nativePagesReady()) return;
    stopNative(event);
    const rect = event.currentTarget.getBoundingClientRect();
    turn(currentPage === 0 || clientX >= rect.left + rect.width / 2 ? "next" : "previous");
  };

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey ||
        (event.target instanceof HTMLElement && event.target.closest("input, textarea, select, [contenteditable=true], dialog"))) return;
      if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
        event.preventDefault();
        turn(event.key === "ArrowLeft" ? "previous" : "next");
      } else if (!busy && (event.key === "Home" || event.key === "End")) {
        event.preventDefault();
        void requestPage(event.key === "Home" ? 0 : lastPageIndex);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [busy, lastPageIndex, turn, requestPage]);

  useEffect(() => {
    if (!firstPagesReady) return;
    // Far pages warm the HTTP cache only, after visible pages have won priority.
    // They aren't mounted/decoded until they enter the bounded nearby window.
    return scheduleBrochureImageWarmup(BROCHURE_PAGES.slice(7).map(page => page.src), {
      cacheOnly: true, criticalCount: 0, concurrency: 2,
    });
  }, [firstPagesReady]);

  const pages = useMemo(() => BROCHURE_PAGES.map((page, index) => (
    <BrochureImagePage key={page.id} src={page.src} alt={page.alt} pageLabel={page.label}
      pageIndex={index} priority={index < 3} imageFit="contain" width={page.width} height={page.height} />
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
    <section className={styles.reader} aria-label="AIRA by Ranav brochure" aria-roledescription="book reader"
      data-brochure-ready={layoutReady} data-brochure-preparing={preparing} data-brochure-state={bookState}>
      <Image src={PROJECT_OVERVIEW_BACKGROUND} alt="" fill sizes="100vw" unoptimized
        className={styles.background} aria-hidden="true" />
      <div className={styles.glass} aria-hidden="true" />
      <h1 className="sr-only">AIRA by Ranav brochure</h1>
      <div ref={hostRef} className={styles.viewport}>
        {size && space ? (
          <div className={styles.frame} data-brochure-spread={spread.map(index => index + 1).join("-")}
            data-brochure-layout={singlePage ? "single" : "spread"}
            style={{ width: size.width * spread.length, height: size.height }}>
            <BrochureLoadContext.Provider value={loadContext}>
            <div className={styles.bookPosition} style={{ visibility: layoutReady ? "visible" : "hidden" }}
              onMouseDownCapture={event => prepareNativeTurn(event, event.clientX)}
              onTouchStartCapture={event => prepareNativeTurn(event, event.touches[0]?.clientX ?? 0)}
              onMouseUpCapture={event => { if (manualTurnRef.current) stopNative(event); }}
              onTouchEndCapture={event => { if (manualTurnRef.current) stopNative(event); }}
              onMouseMoveCapture={event => { if (!nativePagesReady() || manualTurnRef.current) stopNative(event); }}>
              <div className={styles.bookOffset} style={{ transform: `translateX(${coverShift}px)` }}>
                <HTMLFlipBook key={`${size.width}-${size.height}-${singlePage}`} ref={bookRef}
                  width={size.width} height={size.height} size="fixed"
                  minWidth={size.width} maxWidth={size.width} minHeight={size.height} maxHeight={size.height}
                  showCover usePortrait={singlePage} autoSize={false} startPage={currentPage}
                  drawShadow maxShadowOpacity={0.18} flippingTime={reducedMotion ? 1 : 550}
                  mobileScrollSupport={false} startZIndex={1} clickEventForward useMouseEvents
                  swipeDistance={30} showPageCorners={false} disableFlipByClick={false}
                  onInit={() => setBookState("read")}
                  onFlip={event => handleFlip(event.data)}
                  onChangeState={event => {
                    setBookState(event.data as FlipBookState);
                    if (event.data === "read" && !preparingRef.current) manualTurnRef.current = false;
                  }}
                  className={styles.book} style={{ width: size.width * (singlePage ? 1 : 2), height: size.height }}>
                  {pages}
                </HTMLFlipBook>
              </div>
            </div>
            </BrochureLoadContext.Provider>
            {!layoutReady ? <div className={styles.loadingCover}>
              {spread.map(index => <div key={index} style={{ width: `${100 / spread.length}%`, height: "100%" }}>
                <BrochureImagePage src={BROCHURE_PAGES[index].src} alt={BROCHURE_PAGES[index].alt}
                  pageLabel={BROCHURE_PAGES[index].label} priority mode="stacked" imageFit="contain" />
              </div>)}
            </div> : null}
            <button type="button" className={`${styles.arrow} ${styles.previous}`}
              onClick={() => turn("previous")} disabled={!layoutReady || !canGoBack || busy}
              aria-label="Previous brochure pages" aria-controls="brochure-page-status">
              <ChevronLeft size={24} strokeWidth={1.6} aria-hidden="true" />
            </button>
            <button type="button" className={`${styles.arrow} ${styles.next}`}
              onClick={() => turn("next")} disabled={!layoutReady || !canGoNext || busy}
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
      {!layoutReady || preparing || pageError ? <div className={styles.loadStatus} role="status">
        {pageError ?? (!layoutReady ? "Preparing brochure…" : "Preparing next pages…")}
        {pageError ? <button type="button" onClick={() => window.location.reload()}>Retry</button> : null}
      </div> : null}
      <p id="brochure-page-status" className="sr-only" aria-live="polite" aria-atomic="true">{status}</p>
    </section>
  );
}
