"use client";

import { useState } from "react";
import SignedImage, { type SignedImageProps } from "@/src/components/common/SignedImage";
import { getUnitPlanFrameStyle, getUnitPlanRotation } from "@/lib/unit-plan-orientation";
import { getUnitPlanPresentation } from "@/lib/unit-plan-presentation";
import type { InventoryApartment } from "@/types/inventory";

type Props = Omit<SignedImageProps, "src" | "fill" | "width" | "height"> & {
  plan: Pick<InventoryApartment, "floorPlanImage" | "floorPlanPreviewImage" | "floorPlanSourcePath">;
  fullResolution?: boolean;
};

/** Fills a positioned viewport, preserving the original artwork orientation.
 * Keep zoom/pan transforms outside this component so their axes stay natural.
 * This is only for unit plans, never the walkthrough's hotspot minimap.
 */
export default function UnitFloorPlanImage({ plan, alt, fullResolution = false, ...props }: Props) {
  const rotation = getUnitPlanRotation(plan.floorPlanSourcePath);
  const presentation = getUnitPlanPresentation(plan, fullResolution);
  const [loadedImage, setLoadedImage] = useState<string | null>(null);
  // Keep padding and hover transforms identical on the bitmap and its label.
  const originalClassName = plan.floorPlanImage.startsWith("/unit-plans/aira/")
    ? props.className?.replace(/\bmix-blend-multiply\b/g, "mix-blend-normal")
    : props.className;
  const imageClassName = presentation.label
    ? originalClassName?.replaceAll("hover:", "group-hover/unit-plan:")
    : originalClassName;
  if (!plan.floorPlanImage.trim()) {
    return (
      <span className="absolute inset-0 flex items-center justify-center p-2 text-center text-[11px] text-current opacity-60"
        role={alt ? "img" : undefined} aria-label={alt ? `${alt}: not provided` : undefined}
        aria-hidden={alt ? undefined : true}>
        Plan not provided
      </span>
    );
  }
  return (
    <span
      className="absolute inset-0 block [container-type:size]"
      data-unit-plan-rotation={rotation}
    >
      <span
        className="group/unit-plan absolute left-1/2 top-1/2 block"
        data-unit-plan-frame
        style={getUnitPlanFrameStyle(rotation)}
      >
        <SignedImage
          {...props}
          loading={fullResolution ? "eager" : props.loading}
          className={imageClassName}
          src={presentation.image}
          alt={alt}
          fill
          onLoad={(event) => {
            // Ignore the transparent loading placeholder.
            if (!event.currentTarget.currentSrc.startsWith("data:")) setLoadedImage(presentation.image);
            props.onLoad?.(event);
          }}
        />
        {presentation.label && loadedImage === presentation.image ? (
          <svg
            aria-hidden="true"
            data-unit-plan-label={presentation.label.text}
            className={`${imageClassName ?? ""} pointer-events-none absolute inset-0 h-full w-full`}
            style={{ ...props.style, background: "transparent", mixBlendMode: "normal", filter: "none" }}
            viewBox={presentation.label.viewBox}
            preserveAspectRatio="xMidYMid meet"
          >
            <rect x={presentation.label.x} y={presentation.label.y} width={presentation.label.width} height={presentation.label.height} fill="#f5f3e8" />
            <text x={presentation.label.textX} y={presentation.label.textY} textAnchor="middle" fontFamily="Arial, sans-serif" fontSize="23" fontWeight="700" fill="#222623">
              {presentation.label.text}
            </text>
          </svg>
        ) : null}
      </span>
    </span>
  );
}
