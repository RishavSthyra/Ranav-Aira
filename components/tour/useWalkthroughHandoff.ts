"use client";

import { useEffect, type RefObject } from "react";
import { useRouter } from "next/navigation";
import type { Viewer } from "@photo-sphere-viewer/core";
import { beginWalkthroughHandoff } from "@/lib/exterior-tour/walkthrough-handoff";

/** Handles both the floor pointer and the shared top-nav return link. */
export function useWalkthroughHandoff(viewerRef: RefObject<Viewer | null>, nodeId: string,
  enabled: boolean, path: string) {
  const router = useRouter();
  useEffect(() => {
    if (!enabled) return;
    const target = path === "/clubhouse-walkthrough" ? "/exterior-walkthrough" : "/clubhouse-walkthrough";
    const handleClick = (event: MouseEvent) => {
      const link = event.target instanceof Element ? event.target.closest("a") : null;
      const viewer = viewerRef.current;
      if (!viewer || !link || link.getAttribute("href") !== target || event.button !== 0 ||
        event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) return;
      event.preventDefault(); event.stopImmediatePropagation();
      void beginWalkthroughHandoff(viewer, target, nodeId).then(started => { if (started) router.push(target); });
    };
    document.addEventListener("click", handleClick, true);
    router.prefetch(target);
    return () => document.removeEventListener("click", handleClick, true);
  }, [viewerRef, nodeId, enabled, path, router]);
}
