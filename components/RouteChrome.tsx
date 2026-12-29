"use client";

import { COMPACT_LAYOUT_QUERY } from "@/lib/responsive-layout";

import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import QuoteRequestController from "@/components/QuoteRequestController";
import SiteNavigation from "@/components/HomeFloatingDock";
import MobileSiteNav from "@/components/MobileSiteNav";
import { isAiraPanoWalkthroughPath, isExteriorWalkthroughPath } from "@/lib/site-navigation";
import { clearWalkthroughHandoff } from "@/lib/exterior-tour/walkthrough-handoff";

export default function RouteChrome() {
  const pathname = usePathname();
  const [shouldMergeDockIntoCta, setShouldMergeDockIntoCta] = useState(false);
  const isAdminRoute = pathname.startsWith("/admin");
  const isHomeRoute = pathname === "/";
  const isAmenitiesRoute = pathname === "/amenities";
  const isAreaMapRoute = pathname === "/area-map";
  const isProjectOverviewRoute = pathname === "/project-overview";
  const isExteriorRoute = isExteriorWalkthroughPath(pathname);
  const useTopNavigation = isAiraPanoWalkthroughPath(pathname);
  const isImmersiveRoute =
    pathname === "/tower-hover-test" ||
    pathname === "/project-layout" ||
    pathname === "/landscape-free-roam";

  useEffect(() => {
    if (!isAiraPanoWalkthroughPath(pathname)) clearWalkthroughHandoff();
  }, [pathname]);

  useEffect(() => {
    if (typeof window === "undefined") {
      return;
    }

    const compactViewportMedia = window.matchMedia(COMPACT_LAYOUT_QUERY);
    const syncTouchViewport = () => {
      setShouldMergeDockIntoCta(compactViewportMedia.matches);
    };

    syncTouchViewport();
    compactViewportMedia.addEventListener("change", syncTouchViewport);

    return () => {
      compactViewportMedia.removeEventListener("change", syncTouchViewport);
    };
  }, []);

  // Admin/developer tools keep their own navigation; visitor routes share links.
  if (isAdminRoute || pathname.startsWith("/developer")) {
    return null;
  }

  return (
    <>
      {!isExteriorRoute ? <SiteNavigation showOverviewUtilities={isProjectOverviewRoute} /> : null}
      <MobileSiteNav key={pathname} />

      <QuoteRequestController
        mergeRouteLinks={isExteriorRoute}
        showCta={
          !isProjectOverviewRoute && ((useTopNavigation && !shouldMergeDockIntoCta) || (!shouldMergeDockIntoCta &&
          !isAmenitiesRoute &&
          !isImmersiveRoute &&
          !isHomeRoute &&
          !isAreaMapRoute))
        }
      />
    </>
  );
}
