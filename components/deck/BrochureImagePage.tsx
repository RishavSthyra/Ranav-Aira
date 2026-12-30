"use client";

import { forwardRef, useCallback, useContext, useEffect, useRef, useState } from "react";
import { BrochureLoadContext } from "./BrochureLoadContext";
import {
  BROCHURE_PAGE_HEIGHT,
  BROCHURE_PAGE_WIDTH,
} from "@/lib/brochure-pages";

type BrochureImagePageProps = {
  src: string;
  alt: string;
  pageLabel: string;
  priority?: boolean;
  mode?: "flipbook" | "stacked";
  imageFit?: "contain" | "cover";
  width?: number;
  height?: number;
  pageIndex?: number;
};

const FALLBACK_CLASS_NAME =
  "flex h-full w-full items-center justify-center bg-[linear-gradient(180deg,#f8f3ea_0%,#efe3d1_100%)] px-6 text-center text-[#5b4b37]";

const BrochureImagePage = forwardRef<HTMLDivElement, BrochureImagePageProps>(
  (
    {
      src,
      alt,
      pageLabel,
      priority = false,
      mode = "flipbook",
      imageFit = "contain",
      width = BROCHURE_PAGE_WIDTH,
      height = BROCHURE_PAGE_HEIGHT,
      pageIndex = -1,
    },
    ref,
  ) => {
    const [hasFailed, setHasFailed] = useState(false);
    const isStacked = mode === "stacked";
    const imageRef = useRef<HTMLImageElement>(null);
    const loading = useContext(BrochureLoadContext);
    const shouldLoad = !loading || pageIndex < 0 || loading.activeIndexes.has(pageIndex);
    const onDecoded = loading?.onDecoded;
    const onPageError = loading?.onError;
    const handleError = useCallback(() => {
      setHasFailed(true);
      onPageError?.(pageIndex);
    }, [onPageError, pageIndex]);
    const markDecoded = useCallback(async (image: HTMLImageElement) => {
      try {
        await image.decode();
        if (!image.complete || !image.naturalWidth || !image.isConnected) return;
        image.dataset.brochureDecoded = "true";
        onDecoded?.(pageIndex);
      } catch { if (image.isConnected) handleError(); }
    }, [onDecoded, pageIndex, handleError]);
    useEffect(() => {
      const image = imageRef.current;
      if (image?.complete && image.naturalWidth > 0) void markDecoded(image);
    }, [markDecoded, shouldLoad]);

    return (
      <div
        ref={ref}
        data-brochure-page-index={pageIndex}
        className={
          isStacked
            ? "w-full overflow-hidden rounded-[28px] border border-white/55 bg-white shadow-[0_20px_60px_rgba(58,36,14,0.16)]"
            : "h-full w-full overflow-hidden bg-[#e9e2d4]"
        }
        style={
          isStacked
            ? {
                aspectRatio: `${width} / ${height}`,
              }
            : undefined
        }
      >
        {hasFailed ? (
          <div className={FALLBACK_CLASS_NAME}>
            <div>
              <p className="text-[0.68rem] font-semibold uppercase tracking-[0.32em] text-[#90795f]">
                Brochure page unavailable
              </p>
              <p className="mt-3 text-lg font-medium">{pageLabel}</p>
            </div>
          </div>
        ) : shouldLoad ? (
          <div className="relative h-full w-full">
            {/* Explicit eager loading is required inside hidden/rotating book pages. */}
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img ref={imageRef} data-brochure-image-index={pageIndex}
              src={src}
              alt={alt}
              width={width} height={height} loading="eager" decoding="async"
              fetchPriority={priority || loading?.priorityIndexes.has(pageIndex) ? "high" : "low"}
              className={`absolute inset-0 h-full w-full ${imageFit === "cover" ? "object-cover" : "object-contain"} object-center`}
              onLoad={event => void markDecoded(event.currentTarget)}
              onError={handleError}
            />
          </div>
        ) : null}
      </div>
    );
  },
);

BrochureImagePage.displayName = "BrochureImagePage";

export default BrochureImagePage;
