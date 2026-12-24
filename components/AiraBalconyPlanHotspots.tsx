"use client";

import Link from "next/link";
import artwork from "@/data/aira-floor-plan-assets.json";
import { getAiraBalconyHref, getAiraBalconyPlanPoints } from "@/lib/aira-balcony-catalog";

/** The containing viewport must have container-type:size, matching object-contain. */
export default function AiraBalconyPlanHotspots({ unitNumber, variantId }: { unitNumber: string; variantId: string }) {
  const plan = artwork.assets.find(asset => asset.variantId === variantId);
  if (!plan) return null;
  const points = getAiraBalconyPlanPoints(unitNumber, variantId);
  const ratio = plan.previewWidth / plan.previewHeight;
  return (
    <div className="pointer-events-none absolute inset-0" data-aira-balcony-plan={unitNumber}>
      <div className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2"
        style={{ width: `min(100cqw, ${100 * ratio}cqh)`, height: `min(100cqh, ${100 / ratio}cqw)` }}>
        {points.map(point => (
          <Link key={point.id} href={getAiraBalconyHref(unitNumber, point.camera)} prefetch={false}
            aria-label={`Explore ${point.label}`} title={point.label} data-aira-balcony-camera={point.camera}
            className="pointer-events-auto absolute flex h-8 w-8 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-600"
            style={{ left: `${point.left}%`, top: `${point.top}%` }}
            onPointerDown={event => event.stopPropagation()} onClick={event => event.stopPropagation()}>
            <span aria-hidden className="h-2.5 w-2.5 rounded-full border-2 border-white bg-sky-400 shadow-[0_0_0_3px_#38bdf833,0_1px_5px_#0006] transition-transform hover:scale-125" />
          </Link>
        ))}
      </div>
    </div>
  );
}
