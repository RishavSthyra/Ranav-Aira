"use client";

import { COMPACT_LAYOUT_QUERY, COMPACT_DESKTOP_QUERY } from "@/lib/responsive-layout";

import filterStyles from "./MasterPlanFilters.module.css";
import { useRouter } from "next/navigation";
import {
  startTransition,
  useCallback,
  useDeferredValue,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
} from "react";
import InfiniteScroll from "react-infinite-scroll-component";
import {
  motion,
  AnimatePresence,
  useReducedMotion,
  type Easing,
} from "framer-motion";
import MasterPlanTopViewStage from "./MasterPlanTopViewStage";
import MasterPlanFrameHoverStage from "./MasterPlanFrameHoverStage";
import MasterPlanHotspotControls from "./MasterPlanHotspotControls";
import SelectedFlatDetailsPanel from "./SelectedFlatDetailsPanel";
import FloorPlanFacingCompass from "./FloorPlanFacingCompass";
import {
  ArrowLeft,
  BedDouble,
  Building2,
  ChevronDown,
  ChevronUp,
  MapPin,
  Minus,
  Plus,
  RotateCcw,
  Search,
  SlidersHorizontal,
  X,
} from "lucide-react";
import TowerSelect from "./TowerSelect";
import residenceStyles from "./SelectedFlatDetailsPanel.module.css";
import { scheduleAmenityVideoWarmup } from "@/lib/amenity-video-warmup";
import {
  MASTER_PLAN_HOTSPOT_FRAMES,
  MASTER_PLAN_HOTSPOT_KEYS,
  getNearestMasterPlanHotspot,
  isInventoryApartmentAllowedAtHotspot,
  type MasterPlanHotspotKey,
} from "@/lib/master-plan-hotspots";
import { readJsonResponse } from "@/lib/utils";
import { getApartmentSignature } from "@/lib/inventory-plan-refresh";
import { getInventoryApiPath, getInventoryFilterOptions, matchesInventoryStatus, type InventoryStatusFilter } from "@/lib/inventory-filter-options";
import type { InventoryApartment, TowerType } from "@/types/inventory";
import type { MasterPlanDeveloperConfig } from "@/types/developer-config";
import UnitFloorPlanImage from "./UnitFloorPlanImage";
import AiraBalconyPlanHotspots from "./AiraBalconyPlanHotspots";
import { primeSignedAssetUrls } from "@/src/lib/signed-assets";
import { useSignedAssetUrls } from "@/src/lib/use-signed-assets";

const facingOptions = ["All", "North", "South", "East", "West"] as const;
const statusOptions = ["All", "Available", "Reserved", "Sold"] as const;
const bhkOptions = ["All", "2", "3", "3.5", "4"] as const;
type BhkFilterValue = string | null;
type FacingFilterValue = (typeof facingOptions)[number] | null;
type StatusFilterValue = InventoryStatusFilter | null;
const legacyFilterOptions: ReturnType<typeof getInventoryFilterOptions> = {
  bedrooms: [...bhkOptions], facings: [...facingOptions], statuses: [...statusOptions],
};
// Keep the tower-selection screen available, but open directly to filters.
const ENABLE_TOWER_SELECTION = false;
const FLOOR_ALL_VALUE = "All";
const INVENTORY_REFRESH_INTERVAL = 15000;
const MATCHING_FLATS_PAGE_SIZE = 24;
const FALLBACK_AREA_RANGE = { min: 1376.73, max: 2801.81 } as const;
const AREA_RANGE_STEP = 0.01;
const TOTAL_MASTER_PLAN_FRAMES = 360;
function normalizeMasterPlanSnapFrames(frames: readonly number[]) {
  return frames
    .map((frame) =>
      frame === 0
        ? TOTAL_MASTER_PLAN_FRAMES
        : ((frame - 1 + TOTAL_MASTER_PLAN_FRAMES) %
            TOTAL_MASTER_PLAN_FRAMES) +
          1,
    )
    .sort((left, right) => left - right);
}

const SPECIAL_UNIT_VIDEO_TOWER: TowerType = "Tower B";
const SPECIAL_UNIT_VIDEO_HOTSPOT = "A1";
const SPECIAL_UNIT_VIDEO_FRAME = 1;
type SpecialUnitVideoConfig = {
  forwardUrl: string;
  reverseUrl: string;
};

const SPECIAL_UNIT_VIDEO_CONFIGS: Record<string, SpecialUnitVideoConfig> = {
  "3601": {
    forwardUrl: "videos/Unit  View.mp4",
    reverseUrl: "videos/Unit View 3S Reversed New_Compressed.mp4",
  },
  "3001": {
    forwardUrl: "videos/Unit  View4sec.mp4",
    reverseUrl: "videos/Unit_View4sec_reversed_SMALL.mp4",
  },
};
const MASTER_PLAN_STAGE_FALLBACK_IMAGE = "images/first_frame_again.png";
const SPECIAL_UNIT_VIDEO_NAVIGATION_DELAY_MS = 760;
const HOTSPOT_NAVIGATION_MIN_DURATION_MS = 480;
const HOTSPOT_NAVIGATION_MAX_DURATION_MS = 1800;
const HOTSPOT_NAVIGATION_MS_PER_FRAME = 10.5;
const smoothEase: Easing = [0.22, 1, 0.36, 1];
const sharedInventoryRequests = new Map<string, Promise<InventoryApartment[]>>();

type AreaRange = {
  min: number;
  max: number;
};

type SelectedAreaRange = {
  min: number | null;
  max: number | null;
};

const areaFormatter = new Intl.NumberFormat("en-IN", {
  minimumFractionDigits: 0,
  maximumFractionDigits: 0,
});

function formatAreaSqft(value: number) {
  return areaFormatter.format(value);
}

function getApartmentMeshId(apartment: InventoryApartment) {
  const towerCode = apartment.tower.slice(-1);
  const modelFloor = apartment.floor === 14 ? 13 : apartment.floor;
  const floorCode = String(modelFloor)
    .replace(/[^0-9]/g, "")
    .padStart(2, "0");
  const publicUnitCode = apartment.title
    .replace(/^[A-D]-/i, "")
    .replace(/[^0-9A-Za-z]/g, "")
    .toUpperCase();
  const modelUnitCode =
    apartment.floor === 14
      ? publicUnitCode.replace(/^14(?=\d{2}$)/, "13")
      : publicUnitCode;

  if (!floorCode || !modelUnitCode) {
    return null;
  }

  return `Tower_${towerCode}_${floorCode}_${modelUnitCode}`;
}

type MasterPlanLayoutProps = {
  staticImageSrc?: string;
  initialApartments?: InventoryApartment[];
  initialSignedAssetUrls?: Record<string, string>;
  masterPlanConfig?: MasterPlanDeveloperConfig;
};

type FloorFilterOption = {
  value: string;
  label: string;
};

type FilterableApartmentRow = {
  apartment: InventoryApartment;
  floorValue: string;
  searchText: string;
};

type WarmVideoHandle = {
  preloadLink: HTMLLinkElement;
  warmVideo: HTMLVideoElement;
};

function createVideoWarmup(src: string) {
  const preloadLink = document.createElement("link");
  preloadLink.rel = "preload";
  preloadLink.as = "video";
  preloadLink.href = src;
  preloadLink.crossOrigin = "anonymous";
  document.head.appendChild(preloadLink);

  const warmVideo = document.createElement("video");
  warmVideo.preload = "auto";
  warmVideo.muted = true;
  warmVideo.playsInline = true;
  warmVideo.crossOrigin = "anonymous";
  warmVideo.src = src;
  warmVideo.load();

  return {
    preloadLink,
    warmVideo,
  };
}

function cleanupVideoWarmup(handle: WarmVideoHandle | null) {
  if (!handle) {
    return;
  }

  handle.preloadLink.remove();
  handle.warmVideo.pause();
  handle.warmVideo.removeAttribute("src");
  handle.warmVideo.load();
}

async function fetchSharedInventory(source?: "aira") {
  const endpoint = getInventoryApiPath(source);
  let request = sharedInventoryRequests.get(endpoint);
  if (!request) {
    request = fetch(endpoint, {
      cache: "no-store",
    })
      .then(async (response) => {
        const result = await readJsonResponse<{
          apartments?: InventoryApartment[];
          message?: string;
        }>(response, "Inventory API");

        if (!response.ok || !result.apartments) {
          throw new Error(result.message || "Failed to fetch inventory.");
        }

        return result.apartments;
      })
      .finally(() => {
        sharedInventoryRequests.delete(endpoint);
      });
    sharedInventoryRequests.set(endpoint, request);
  }

  return request;
}

function getApartmentFlatToken(apartment: InventoryApartment) {
  return (apartment.flatNumber || apartment.title || "")
    .replace(/[^0-9]/g, "")
    .trim();
}

function compareMasterPlanApartments(
  left: InventoryApartment,
  right: InventoryApartment,
) {
  if (left.floor !== right.floor) {
    return left.floor - right.floor;
  }

  const leftFlatKey = left.flatNumber || left.title;
  const rightFlatKey = right.flatNumber || right.title;
  const flatComparison = leftFlatKey.localeCompare(rightFlatKey, undefined, {
    numeric: true,
    sensitivity: "base",
  });

  if (flatComparison !== 0) {
    return flatComparison;
  }

  return left.title.localeCompare(right.title, undefined, {
    numeric: true,
    sensitivity: "base",
  });
}

function wrapMasterPlanFrame(
  frame: number,
  totalFrames = TOTAL_MASTER_PLAN_FRAMES,
) {
  return ((frame - 1 + totalFrames) % totalFrames) + 1;
}

function getShortestMasterPlanFrameDistance(
  fromFrame: number,
  toFrame: number,
  totalFrames = TOTAL_MASTER_PLAN_FRAMES,
) {
  const normalizedFromFrame = wrapMasterPlanFrame(fromFrame, totalFrames);
  const normalizedToFrame = wrapMasterPlanFrame(toFrame, totalFrames);
  const directDistance = Math.abs(normalizedToFrame - normalizedFromFrame);

  return Math.min(directDistance, totalFrames - directDistance);
}

function getMasterPlanFrameTransitionDuration(
  fromFrame: number,
  toFrame: number,
) {
  const frameDistance = getShortestMasterPlanFrameDistance(fromFrame, toFrame);

  return Math.min(
    HOTSPOT_NAVIGATION_MAX_DURATION_MS,
    Math.max(
      HOTSPOT_NAVIGATION_MIN_DURATION_MS,
      frameDistance * HOTSPOT_NAVIGATION_MS_PER_FRAME,
    ),
  );
}

function isSpecialVideoApartment(
  apartment: InventoryApartment | null,
  configs: Record<string, SpecialUnitVideoConfig>,
) {
  if (!apartment) {
    return false;
  }

  return (
    apartment.tower === SPECIAL_UNIT_VIDEO_TOWER &&
    Boolean(configs[getApartmentFlatToken(apartment)])
  );
}

function getSpecialUnitVideoConfig(
  flatToken: string,
  configs: Record<string, SpecialUnitVideoConfig>,
) {
  return configs[flatToken] ?? null;
}

const FLOOR_PLAN_MIN_ZOOM = 1;
const FLOOR_PLAN_MAX_ZOOM = 5;
const FLOOR_PLAN_ZOOM_STEP = 0.4;

type FloorPlanPan = {
  x: number;
  y: number;
};

function clampFloorPlanZoom(value: number) {
  return Math.min(FLOOR_PLAN_MAX_ZOOM, Math.max(FLOOR_PLAN_MIN_ZOOM, value));
}

function getPointerDistance(
  first: { x: number; y: number },
  second: { x: number; y: number },
) {
  return Math.hypot(second.x - first.x, second.y - first.y);
}

function getPointerMidpoint(
  first: { x: number; y: number },
  second: { x: number; y: number },
) {
  return {
    x: (first.x + second.x) / 2,
    y: (first.y + second.y) / 2,
  };
}

function ZoomableFloorPlanModal({
  apartment,
  onClose,
}: {
  apartment: InventoryApartment;
  onClose: () => void;
}) {
  const viewportRef = useRef<HTMLDivElement | null>(null);
  const zoomRef = useRef(FLOOR_PLAN_MIN_ZOOM);
  const panRef = useRef<FloorPlanPan>({ x: 0, y: 0 });
  const pointersRef = useRef(new Map<number, { x: number; y: number }>());
  const dragRef = useRef<{
    pointerId: number;
    startPointer: { x: number; y: number };
    startPan: FloorPlanPan;
  } | null>(null);
  const pinchRef = useRef<{
    startDistance: number;
    startZoom: number;
    contentPoint: { x: number; y: number };
  } | null>(null);
  const [zoom, setZoom] = useState(FLOOR_PLAN_MIN_ZOOM);
  const [pan, setPan] = useState<FloorPlanPan>({ x: 0, y: 0 });
  const [isDragging, setIsDragging] = useState(false);

  const clampPan = useCallback((nextPan: FloorPlanPan, nextZoom: number) => {
    const viewport = viewportRef.current;
    if (!viewport || nextZoom <= FLOOR_PLAN_MIN_ZOOM) {
      return { x: 0, y: 0 };
    }

    const maxX = ((nextZoom - 1) * viewport.clientWidth) / 2;
    const maxY = ((nextZoom - 1) * viewport.clientHeight) / 2;
    return {
      x: Math.min(maxX, Math.max(-maxX, nextPan.x)),
      y: Math.min(maxY, Math.max(-maxY, nextPan.y)),
    };
  }, []);

  const updateView = useCallback(
    (nextZoom: number, nextPan: FloorPlanPan) => {
      const clampedZoom = clampFloorPlanZoom(nextZoom);
      const clampedPan = clampPan(nextPan, clampedZoom);
      zoomRef.current = clampedZoom;
      panRef.current = clampedPan;
      setZoom(clampedZoom);
      setPan(clampedPan);
    },
    [clampPan],
  );

  const zoomAroundPoint = useCallback(
    (requestedZoom: number, point: { x: number; y: number }) => {
      const currentZoom = zoomRef.current;
      const nextZoom = clampFloorPlanZoom(requestedZoom);
      if (Math.abs(nextZoom - currentZoom) < 0.001) return;

      const currentPan = panRef.current;
      const ratio = nextZoom / currentZoom;
      updateView(nextZoom, {
        x: point.x - (point.x - currentPan.x) * ratio,
        y: point.y - (point.y - currentPan.y) * ratio,
      });
    },
    [updateView],
  );

  const resetView = useCallback(() => {
    updateView(FLOOR_PLAN_MIN_ZOOM, { x: 0, y: 0 });
  }, [updateView]);

  useEffect(() => {
    const viewport = viewportRef.current;
    if (!viewport) return;

    const handleWheel = (event: WheelEvent) => {
      event.preventDefault();
      event.stopPropagation();

      const rect = viewport.getBoundingClientRect();
      const point = {
        x: event.clientX - (rect.left + rect.width / 2),
        y: event.clientY - (rect.top + rect.height / 2),
      };
      const zoomFactor = Math.exp(-event.deltaY * 0.0015);
      zoomAroundPoint(zoomRef.current * zoomFactor, point);
    };

    viewport.addEventListener("wheel", handleWheel, { passive: false });
    return () => viewport.removeEventListener("wheel", handleWheel);
  }, [zoomAroundPoint]);

  useEffect(() => {
    const handleResize = () => updateView(zoomRef.current, panRef.current);
    window.addEventListener("resize", handleResize);
    return () => window.removeEventListener("resize", handleResize);
  }, [updateView]);

  const startPinch = useCallback(() => {
    const viewport = viewportRef.current;
    const pointerValues = Array.from(pointersRef.current.values());
    if (!viewport || pointerValues.length < 2) return;

    const [first, second] = pointerValues;
    const midpoint = getPointerMidpoint(first, second);
    const rect = viewport.getBoundingClientRect();
    const localMidpoint = {
      x: midpoint.x - (rect.left + rect.width / 2),
      y: midpoint.y - (rect.top + rect.height / 2),
    };
    const currentZoom = zoomRef.current;
    const currentPan = panRef.current;

    pinchRef.current = {
      startDistance: Math.max(1, getPointerDistance(first, second)),
      startZoom: currentZoom,
      contentPoint: {
        x: (localMidpoint.x - currentPan.x) / currentZoom,
        y: (localMidpoint.y - currentPan.y) / currentZoom,
      },
    };
    dragRef.current = null;
    setIsDragging(true);
  }, []);

  const handlePointerDown = useCallback(
    (event: React.PointerEvent<HTMLDivElement>) => {
      event.preventDefault();
      event.stopPropagation();
      event.currentTarget.setPointerCapture(event.pointerId);
      pointersRef.current.set(event.pointerId, {
        x: event.clientX,
        y: event.clientY,
      });

      if (pointersRef.current.size >= 2) {
        startPinch();
        return;
      }

      dragRef.current = {
        pointerId: event.pointerId,
        startPointer: { x: event.clientX, y: event.clientY },
        startPan: panRef.current,
      };
      setIsDragging(zoomRef.current > FLOOR_PLAN_MIN_ZOOM);
    },
    [startPinch],
  );

  const handlePointerMove = useCallback(
    (event: React.PointerEvent<HTMLDivElement>) => {
      if (!pointersRef.current.has(event.pointerId)) return;
      event.preventDefault();
      event.stopPropagation();
      pointersRef.current.set(event.pointerId, {
        x: event.clientX,
        y: event.clientY,
      });

      const viewport = viewportRef.current;
      const pointerValues = Array.from(pointersRef.current.values());
      const pinch = pinchRef.current;
      if (viewport && pointerValues.length >= 2 && pinch) {
        const [first, second] = pointerValues;
        const midpoint = getPointerMidpoint(first, second);
        const rect = viewport.getBoundingClientRect();
        const localMidpoint = {
          x: midpoint.x - (rect.left + rect.width / 2),
          y: midpoint.y - (rect.top + rect.height / 2),
        };
        const nextZoom = clampFloorPlanZoom(
          pinch.startZoom *
            (getPointerDistance(first, second) / pinch.startDistance),
        );
        updateView(nextZoom, {
          x: localMidpoint.x - pinch.contentPoint.x * nextZoom,
          y: localMidpoint.y - pinch.contentPoint.y * nextZoom,
        });
        return;
      }

      const drag = dragRef.current;
      if (drag?.pointerId !== event.pointerId) return;
      updateView(zoomRef.current, {
        x: drag.startPan.x + event.clientX - drag.startPointer.x,
        y: drag.startPan.y + event.clientY - drag.startPointer.y,
      });
    },
    [updateView],
  );

  const handlePointerEnd = useCallback(
    (event: React.PointerEvent<HTMLDivElement>) => {
      pointersRef.current.delete(event.pointerId);
      pinchRef.current = null;

      const remainingPointer = Array.from(pointersRef.current.entries())[0];
      if (remainingPointer) {
        const [pointerId, point] = remainingPointer;
        dragRef.current = {
          pointerId,
          startPointer: point,
          startPan: panRef.current,
        };
        setIsDragging(zoomRef.current > FLOOR_PLAN_MIN_ZOOM);
      } else {
        dragRef.current = null;
        setIsDragging(false);
      }
    },
    [],
  );

  return (
    <motion.div
      className="fixed inset-0 z-[160] flex items-center justify-center overflow-hidden bg-black/62 p-3 backdrop-blur-[3px] sm:p-6"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.22 }}
      data-preserve-flat-selection="true"
      role="dialog"
      aria-modal="true"
      aria-label={`${apartment.title} interactive floor plan`}
    >
      <button
        type="button"
        onClick={onClose}
        className="absolute inset-0"
        aria-label="Close enlarged floor plan"
      />

      <div className="pointer-events-none absolute right-4 top-4 z-30 sm:right-6 sm:top-6">
        <FloorPlanFacingCompass facing={apartment.facing} />
      </div>

      <button
        type="button"
        onClick={onClose}
        className="pointer-events-auto absolute left-4 top-4 z-30 inline-flex h-11 w-11 items-center justify-center rounded-full border border-white/45 bg-black/35 text-white shadow-lg backdrop-blur-xl transition hover:bg-black/55 sm:left-6 sm:top-6"
        aria-label="Close enlarged floor plan"
      >
        <X className="h-5 w-5" />
      </button>

      <motion.div
        initial={{ opacity: 0, scale: 0.9 }}
        animate={{ opacity: 1, scale: 1 }}
        exit={{ opacity: 0, scale: 0.94 }}
        transition={{ duration: 0.3, ease: smoothEase }}
        className="pointer-events-auto relative h-[calc(100dvh-1.5rem)] w-[min(calc(100vw-8rem),82rem)] overflow-hidden sm:h-[calc(100dvh-3rem)] sm:w-[min(calc(100vw-10rem),82rem)]"
      >
        <div
          ref={viewportRef}
          data-scroll-area="floor-plan-zoom"
          className={`relative h-full w-full overscroll-contain [touch-action:none] [user-select:none] ${
            zoom > FLOOR_PLAN_MIN_ZOOM
              ? isDragging
                ? "cursor-grabbing"
                : "cursor-grab"
              : "cursor-zoom-in"
          }`}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerEnd}
          onPointerCancel={handlePointerEnd}
          onDoubleClick={(event) => {
            event.preventDefault();
            event.stopPropagation();
            if (zoomRef.current > FLOOR_PLAN_MIN_ZOOM) {
              resetView();
              return;
            }
            const viewport = viewportRef.current;
            if (!viewport) return;
            const rect = viewport.getBoundingClientRect();
            zoomAroundPoint(2, {
              x: event.clientX - (rect.left + rect.width / 2),
              y: event.clientY - (rect.top + rect.height / 2),
            });
          }}
        >
          <div
            className="pointer-events-none absolute inset-0 will-change-transform [container-type:size]"
            style={{
              transform: `translate3d(${pan.x}px, ${pan.y}px, 0) scale(${zoom})`,
              transformOrigin: "50% 50%",
            }}
          >
            <UnitFloorPlanImage
              plan={apartment}
              fullResolution
              placeholderSrc={null}
              alt={`${apartment.title} enlarged floor plan`}
              sizes="96vw"
              draggable={false}
              className="pointer-events-none select-none object-contain drop-shadow-[0_28px_70px_rgba(0,0,0,0.46)]"
            />
            {apartment.projectId === "aira" && apartment.specificationGroup && (
              <AiraBalconyPlanHotspots unitNumber={apartment.flatNumber} variantId={apartment.specificationGroup} />
            )}
          </div>
        </div>
      </motion.div>

      <div
        role="group"
        aria-label="Floor plan zoom controls"
        className="pointer-events-auto absolute bottom-[max(1rem,env(safe-area-inset-bottom))] right-[max(0.75rem,env(safe-area-inset-right))] z-30 flex w-11 flex-col items-center overflow-hidden rounded-xl border border-white/30 bg-black/55 text-white shadow-lg backdrop-blur-xl sm:bottom-6 sm:right-[max(1.5rem,env(safe-area-inset-right))]"
      >
        <button
          type="button"
          onClick={() => zoomAroundPoint(zoomRef.current + FLOOR_PLAN_ZOOM_STEP, { x: 0, y: 0 })}
          disabled={zoom >= FLOOR_PLAN_MAX_ZOOM}
          className="inline-flex h-11 w-full items-center justify-center transition hover:bg-white/15 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-white disabled:cursor-not-allowed disabled:opacity-35"
          aria-label="Zoom floor plan in"
          title="Zoom in"
        >
          <Plus className="h-4 w-4" />
        </button>
        <button
          type="button"
          onClick={() => zoomAroundPoint(zoomRef.current - FLOOR_PLAN_ZOOM_STEP, { x: 0, y: 0 })}
          disabled={zoom <= FLOOR_PLAN_MIN_ZOOM}
          className="inline-flex h-11 w-full items-center justify-center border-t border-white/15 transition hover:bg-white/15 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-white disabled:cursor-not-allowed disabled:opacity-35"
          aria-label="Zoom floor plan out"
          title="Zoom out"
        >
          <Minus className="h-4 w-4" />
        </button>
        <button
          type="button"
          onClick={resetView}
          disabled={zoom <= FLOOR_PLAN_MIN_ZOOM}
          className="inline-flex h-11 w-full items-center justify-center border-t border-white/15 transition hover:bg-white/15 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-white disabled:cursor-not-allowed disabled:opacity-60"
          aria-label="Reset floor plan zoom"
          title="Reset zoom"
        >
          <RotateCcw className="h-4 w-4" />
        </button>
        <span
          className="pb-2 text-[10px] font-semibold leading-none tabular-nums text-white/75"
          aria-label={`Zoom ${Math.round(zoom * 100)} percent`}
        >
          {Math.round(zoom * 100)}%
        </span>
      </div>
    </motion.div>
  );
}

function MasterPlanModeToggle({
  isTopViewMode,
  onNormalView,
  onTopView,
}: {
  isTopViewMode: boolean;
  onNormalView: () => void;
  onTopView: () => void;
}) {
  return (
    <div className="pointer-events-auto inline-flex items-center gap-1.5 rounded-full border border-white/30 bg-black/68 p-1.5 text-white shadow-[0_18px_46px_rgba(0,0,0,0.3)] backdrop-blur-xl">
      <button
        type="button"
        onClick={() => {
          if (isTopViewMode) {
            onNormalView();
          }
        }}
        className={`rounded-full px-4 py-2 text-[11px] font-semibold uppercase tracking-[0.18em] transition ${
          !isTopViewMode
            ? "bg-white text-black shadow-[0_10px_20px_rgba(255,255,255,0.18)]"
            : "text-white/72 hover:text-white"
        }`}
      >
        Normal View
      </button>
      <button
        type="button"
        onClick={() => {
          if (!isTopViewMode) {
            onTopView();
          }
        }}
        className={`rounded-full px-4 py-2 text-[11px] font-semibold uppercase tracking-[0.18em] transition ${
          isTopViewMode
            ? "bg-white text-black shadow-[0_10px_20px_rgba(255,255,255,0.18)]"
            : "text-white/72 hover:text-white"
        }`}
      >
        Top View
      </button>
    </div>
  );
}

export default function MasterPlanLayout({
  staticImageSrc,
  initialApartments = [],
  initialSignedAssetUrls = {},
  masterPlanConfig,
}: MasterPlanLayoutProps) {
  const router = useRouter();
  const reduceSidebarMotion = useReducedMotion();
  const masterPlanHotspotFrames = useMemo(
    () =>
      masterPlanConfig?.hotspotFrames?.length
        ? [...masterPlanConfig.hotspotFrames]
        : [...MASTER_PLAN_HOTSPOT_FRAMES],
    [masterPlanConfig?.hotspotFrames],
  );
  const masterPlanSnapFrames = useMemo(
    () => normalizeMasterPlanSnapFrames(masterPlanHotspotFrames),
    [masterPlanHotspotFrames],
  );
  const masterPlanHotspotKeys = useMemo(() => {
    const configuredKeys = masterPlanConfig?.hotspots
      ?.map((hotspot) => hotspot.key)
      .filter((key): key is MasterPlanHotspotKey =>
        MASTER_PLAN_HOTSPOT_KEYS.includes(key as MasterPlanHotspotKey),
      );

    if (
      configuredKeys?.length === masterPlanHotspotFrames.length &&
      new Set(configuredKeys).size === configuredKeys.length
    ) {
      return configuredKeys;
    }

    return [...MASTER_PLAN_HOTSPOT_KEYS];
  }, [masterPlanConfig?.hotspots, masterPlanHotspotFrames.length]);
  const masterPlanNavigationStops = useMemo(
    () => masterPlanHotspotFrames.map((frame) => ({
      frame,
      key: getNearestMasterPlanHotspot(
        frame,
        masterPlanConfig?.reverseHotspotDirection,
        masterPlanHotspotFrames,
        masterPlanHotspotKeys,
      ),
    })),
    [masterPlanHotspotFrames, masterPlanHotspotKeys, masterPlanConfig?.reverseHotspotDirection],
  );
  primeSignedAssetUrls(initialSignedAssetUrls);
  const specialUnitVideoConfigs = masterPlanConfig
    ? Object.fromEntries(
        Object.entries(masterPlanConfig.unitViewVideos).map(([flat, video]) => [
          flat,
          { forwardUrl: video.forwardKey, reverseUrl: video.reverseKey },
        ]),
      )
    : SPECIAL_UNIT_VIDEO_CONFIGS;
  const masterPlanFallbackImageKey =
    masterPlanConfig?.fallbackImageKey ?? MASTER_PLAN_STAGE_FALLBACK_IMAGE;
  const rootRef = useRef<HTMLDivElement | null>(null);
  const selectedFlatPanelRef = useRef<HTMLDivElement | null>(null);
  const specialUnitVideoRef = useRef<HTMLVideoElement | null>(null);
  const specialUnitWarmupRef = useRef<WarmVideoHandle | null>(null);
  const specialUnitReverseWarmupRef = useRef<WarmVideoHandle | null>(null);
  const specialVideoLoadedUrlRef = useRef<string | null>(null);
  const specialUnitVideoTimeoutRef = useRef<number | null>(null);
  const leavingRef = useRef(false);
  const lastApartmentSelectionAtRef = useRef(0);
  const inventorySignatureRef = useRef("");
  const currentFrameRef = useRef(1);
  const lastHandledCameraFilterRef = useRef("");
  const signedAssetUrls = useSignedAssetUrls([
    masterPlanFallbackImageKey,
    ...Object.values(specialUnitVideoConfigs).flatMap((config) => [
      config.forwardUrl,
      config.reverseUrl,
    ]),
  ]);

  const [search, setSearch] = useState("");
  const [selectedTower, setSelectedTower] = useState<TowerType | null>(null);
  const showMasterPlanFilters = !ENABLE_TOWER_SELECTION || selectedTower !== null;
  const [apartments, setApartments] =
    useState<InventoryApartment[]>(initialApartments);
  const [isInventoryLoading, setIsInventoryLoading] = useState(
    initialApartments.length === 0,
  );
  const [inventoryError, setInventoryError] = useState<string | null>(null);
  const inventorySource = masterPlanConfig?.inventorySource;
  const filterOptions = useMemo(
    () => inventorySource === "aira" ? getInventoryFilterOptions(apartments) : legacyFilterOptions,
    [apartments, inventorySource],
  );
  const [bhk, setBhk] = useState<BhkFilterValue>(null);
  const [facing, setFacing] = useState<FacingFilterValue>(null);
  const [status, setStatus] = useState<StatusFilterValue>(null);
  const [floor, setFloor] = useState(FLOOR_ALL_VALUE);
  const [selectedAreaRange, setSelectedAreaRange] = useState<SelectedAreaRange>(
    { min: null, max: null },
  );

  const isLeaving = false;
  const [isMobileSheetOpen, setIsMobileSheetOpen] = useState(true);
  const [isCompactViewport, setIsCompactViewport] = useState(false);
  const [isMobileViewport, setIsMobileViewport] = useState(false);
  const [isDesktopCompactViewport, setIsDesktopCompactViewport] =
    useState(false);
  const [isDesktopSidebarOpen, setIsDesktopSidebarOpen] = useState(true);
  const [isTouchTabletViewport, setIsTouchTabletViewport] = useState(false);
  const [isTopViewMode, setIsTopViewMode] = useState(false);
  const [currentFrame, setCurrentFrame] = useState(1);
  const [isStageInteracting, setIsStageInteracting] = useState(false);
  const [selectedApartment, setSelectedApartment] =
    useState<InventoryApartment | null>(null);
  const [expandedFloorPlan, setExpandedFloorPlan] =
    useState<InventoryApartment | null>(null);
  const [selectedApartmentMeshId, setSelectedApartmentMeshId] = useState<
    string | null
  >(null);
  const [isSpecialVideoOpen, setIsSpecialVideoOpen] = useState(false);
  const [isSpecialVideoLaunching, setIsSpecialVideoLaunching] = useState(false);
  const [isSpecialVideoReady, setIsSpecialVideoReady] = useState(false);
  const [isSpecialVideoQueuedToOpen, setIsSpecialVideoQueuedToOpen] =
    useState(false);
  const [shouldAutoplaySpecialVideo, setShouldAutoplaySpecialVideo] =
    useState(false);
  const [isSpecialVideoCompleted, setIsSpecialVideoCompleted] = useState(false);
  const [isSpecialVideoReversing, setIsSpecialVideoReversing] = useState(false);
  const [specialVideoApartment, setSpecialVideoApartment] =
    useState<InventoryApartment | null>(null);
  const [specialVideoFreezeFrameUrl, setSpecialVideoFreezeFrameUrl] = useState<
    string | null
  >(null);
  const [
    isSpecialVideoFreezeFrameVisible,
    setIsSpecialVideoFreezeFrameVisible,
  ] = useState(false);
  const deferredSearch = useDeferredValue(search);
  const selectedApartmentInventoryId = selectedApartment?.id ?? null;
  const activeHotspot = useMemo(
    () =>
      getNearestMasterPlanHotspot(
        currentFrame,
        masterPlanConfig?.reverseHotspotDirection,
        masterPlanHotspotFrames,
        masterPlanHotspotKeys,
      ),
    [
      currentFrame,
      masterPlanConfig?.reverseHotspotDirection,
      masterPlanHotspotFrames,
      masterPlanHotspotKeys,
    ],
  );
  const isSpecialVideoExperienceActive =
    isSpecialVideoLaunching || isSpecialVideoOpen;
  const isSpecialVideoOverlayMounted =
    Boolean(specialVideoApartment) ||
    isSpecialVideoLaunching ||
    isSpecialVideoOpen;
  const shouldUseCompactLayout = isCompactViewport || isTouchTabletViewport;
  const shouldRenderCompactSpecialVideoStage =
    shouldUseCompactLayout && Boolean(specialVideoApartment);
  const shouldShowCompactSpecialVideoPanel =
    shouldUseCompactLayout &&
    Boolean(specialVideoApartment) &&
    !isSpecialVideoReversing;
  const isFlatPanelOpen = Boolean(
    selectedApartment ||
    specialVideoApartment ||
    isSpecialVideoLaunching ||
    isSpecialVideoOpen,
  );
  const compactTouchHighlightProfile = isMobileViewport
    ? "mobile"
    : isTouchTabletViewport
      ? "tablet"
      : "desktop";
  const compactStageHeightClassName = shouldUseCompactLayout
    ? "h-[clamp(8rem,30dvh,24rem)] sm:h-[clamp(8rem,38dvh,24rem)]"
    : "h-[clamp(20rem,50svh,32rem)]";
  const compactLowerContentClassName = shouldUseCompactLayout
    ? "-mt-1 min-h-0 flex-1 px-0 pb-0"
    : "mt-2 min-h-0 flex-1 px-3 pb-3";
  const shouldShowDesktopSidebar =
    !shouldUseCompactLayout && !isLeaving && !isFlatPanelOpen;
  const shouldShowTopViewFullscreen =
    isTopViewMode &&
    !selectedTower &&
    !selectedApartment &&
    !isSpecialVideoExperienceActive;
  const shouldHideInlineCompactShell =
    !shouldUseCompactLayout && isSpecialVideoOpen;
  const activeSpecialVideoFlatToken = specialVideoApartment
    ? getApartmentFlatToken(specialVideoApartment)
    : null;
  const activeSpecialVideoConfig = useMemo(() => {
    if (!specialVideoApartment) {
      return null;
    }

    const rawConfig = getSpecialUnitVideoConfig(
      activeSpecialVideoFlatToken!,
      specialUnitVideoConfigs,
    );

    if (!rawConfig) {
      return null;
    }

    const signedForwardUrl = signedAssetUrls[rawConfig.forwardUrl];
    const signedReverseUrl = signedAssetUrls[rawConfig.reverseUrl];

    if (!signedForwardUrl || !signedReverseUrl) {
      return null;
    }

    return {
      forwardUrl: signedForwardUrl,
      reverseUrl: signedReverseUrl,
    };
  }, [
    activeSpecialVideoFlatToken,
    signedAssetUrls,
    specialUnitVideoConfigs,
    specialVideoApartment,
  ]);
  const signedMasterPlanStageFallbackImage =
    signedAssetUrls[masterPlanFallbackImageKey] ?? null;
  const activeSpecialVideoUrl = isSpecialVideoReversing
    ? (activeSpecialVideoConfig?.reverseUrl ?? null)
    : (activeSpecialVideoConfig?.forwardUrl ?? null);

  const captureSpecialVideoFreezeFrame = useCallback(() => {
    const video = specialUnitVideoRef.current;
    if (!video || video.videoWidth <= 0 || video.videoHeight <= 0) {
      return;
    }

    try {
      const canvas = document.createElement("canvas");
      canvas.width = video.videoWidth;
      canvas.height = video.videoHeight;
      const context = canvas.getContext("2d");

      if (!context) {
        return;
      }

      context.drawImage(video, 0, 0, canvas.width, canvas.height);
      setSpecialVideoFreezeFrameUrl(canvas.toDataURL("image/jpeg", 0.92));
      setIsSpecialVideoFreezeFrameVisible(true);
    } catch (error) {
      console.warn("Failed to capture special unit video freeze frame:", error);
      setSpecialVideoFreezeFrameUrl(null);
      setIsSpecialVideoFreezeFrameVisible(false);
    }
  }, []);

  useEffect(() => {
    currentFrameRef.current = currentFrame;
  }, [currentFrame]);

  useEffect(() => {
    if (initialApartments.length > 0) {
      const nextSignature = getApartmentSignature(initialApartments);
      // A server refresh can deliver a new client-confirmed AIRA status while
      // React preserves this component's state. Apply the data, not just its signature.
      if (inventorySource === "aira" && inventorySignatureRef.current !== nextSignature) {
        startTransition(() => setApartments(initialApartments));
      }
      inventorySignatureRef.current = nextSignature;
    }
  }, [initialApartments, inventorySource]);

  useEffect(() => {
    if (typeof document === "undefined") {
      return;
    }

    document.body.dataset.masterPlanFlatOpen = isFlatPanelOpen
      ? "true"
      : "false";

    return () => {
      delete document.body.dataset.masterPlanFlatOpen;
    };
  }, [isFlatPanelOpen]);

  useEffect(() => {
    if (!activeSpecialVideoConfig?.forwardUrl) {
      return;
    }

    cleanupVideoWarmup(specialUnitWarmupRef.current);
    specialUnitWarmupRef.current = createVideoWarmup(
      activeSpecialVideoConfig.forwardUrl,
    );

    return () => {
      if (specialUnitVideoTimeoutRef.current !== null) {
        window.clearTimeout(specialUnitVideoTimeoutRef.current);
        specialUnitVideoTimeoutRef.current = null;
      }

      cleanupVideoWarmup(specialUnitWarmupRef.current);
      specialUnitWarmupRef.current = null;
    };
  }, [activeSpecialVideoConfig?.forwardUrl]);

  useEffect(() => {
    if (typeof window === "undefined") {
      return;
    }

    const timer = window.setTimeout(() => {
      scheduleAmenityVideoWarmup({ profile: "master-plan" });
    }, 1800);

    return () => {
      window.clearTimeout(timer);
    };
  }, []);

  useEffect(() => {
    if (
      !isSpecialVideoOpen ||
      isSpecialVideoReversing ||
      !activeSpecialVideoConfig?.reverseUrl
    ) {
      return;
    }

    cleanupVideoWarmup(specialUnitReverseWarmupRef.current);
    specialUnitReverseWarmupRef.current = createVideoWarmup(
      activeSpecialVideoConfig.reverseUrl,
    );

    return () => {
      cleanupVideoWarmup(specialUnitReverseWarmupRef.current);
      specialUnitReverseWarmupRef.current = null;
    };
  }, [
    activeSpecialVideoConfig?.reverseUrl,
    isSpecialVideoOpen,
    isSpecialVideoReversing,
  ]);

  useEffect(() => {
    if (!isSpecialVideoOverlayMounted || !activeSpecialVideoUrl) {
      return;
    }

    const video = specialUnitVideoRef.current;

    if (!video) {
      return;
    }

    const markReady = () => {
      specialVideoLoadedUrlRef.current = activeSpecialVideoUrl;
      setIsSpecialVideoReady(true);
    };

    if (video.getAttribute("src") !== activeSpecialVideoUrl) {
      specialVideoLoadedUrlRef.current = null;
      setIsSpecialVideoReady(false);
      video.pause();
      video.currentTime = 0;
      video.src = activeSpecialVideoUrl;
      video.load();
    } else if (
      specialVideoLoadedUrlRef.current === activeSpecialVideoUrl ||
      video.readyState >= 3
    ) {
      markReady();
    }

    video.addEventListener("loadeddata", markReady);
    video.addEventListener("canplay", markReady);

    return () => {
      video.removeEventListener("loadeddata", markReady);
      video.removeEventListener("canplay", markReady);
    };
  }, [activeSpecialVideoUrl, isSpecialVideoOverlayMounted]);

  useEffect(() => {
    if (typeof window === "undefined") {
      return;
    }

    const compactViewportMedia = window.matchMedia(COMPACT_LAYOUT_QUERY);
    const mobileViewportMedia = window.matchMedia("(max-width: 767px)");
    const desktopCompactViewportMedia = window.matchMedia(
      COMPACT_DESKTOP_QUERY,
    );
    const touchViewportMedia = window.matchMedia(COMPACT_LAYOUT_QUERY);
    const syncCompactViewport = () => {
      setIsCompactViewport(compactViewportMedia.matches);
      setIsMobileViewport(mobileViewportMedia.matches);
      setIsDesktopCompactViewport(desktopCompactViewportMedia.matches);
      setIsTouchTabletViewport(
        touchViewportMedia.matches && window.navigator.maxTouchPoints > 0,
      );
    };

    syncCompactViewport();
    compactViewportMedia.addEventListener("change", syncCompactViewport);
    mobileViewportMedia.addEventListener("change", syncCompactViewport);
    desktopCompactViewportMedia.addEventListener("change", syncCompactViewport);
    touchViewportMedia.addEventListener("change", syncCompactViewport);

    return () => {
      compactViewportMedia.removeEventListener("change", syncCompactViewport);
      mobileViewportMedia.removeEventListener("change", syncCompactViewport);
      desktopCompactViewportMedia.removeEventListener(
        "change",
        syncCompactViewport,
      );
      touchViewportMedia.removeEventListener("change", syncCompactViewport);
    };
  }, []);

  useEffect(() => {
    let isMounted = true;
    let refreshTimeoutId: number | null = null;
    const isVisibleRef = {
      current: document.visibilityState === "visible",
    };

    const clearRefreshTimeout = () => {
      if (refreshTimeoutId !== null) {
        window.clearTimeout(refreshTimeoutId);
        refreshTimeoutId = null;
      }
    };

    const loadInventory = async (showLoadingState: boolean) => {
      if (showLoadingState && isMounted) {
        setIsInventoryLoading(true);
      }

      try {
        const nextApartments = await fetchSharedInventory(inventorySource);
        if (!isMounted) {
          return;
        }

        const nextSignature = getApartmentSignature(nextApartments);

        if (nextSignature !== inventorySignatureRef.current) {
          inventorySignatureRef.current = nextSignature;

          if (showLoadingState) {
            setApartments(nextApartments);
          } else {
            startTransition(() => {
              setApartments(nextApartments);
            });
          }
        }

        setInventoryError(null);
      } catch (error) {
        if (!isMounted) {
          return;
        }

        setInventoryError(
          error instanceof Error
            ? error.message
            : "Failed to load inventory from the database.",
        );
      } finally {
        if (showLoadingState && isMounted) {
          setIsInventoryLoading(false);
        }
      }
    };

    if (initialApartments.length === 0) {
      void loadInventory(true);
    }

    const queueNextRefresh = () => {
      clearRefreshTimeout();
      if (!isVisibleRef.current || !isMounted) {
        return;
      }

      const jitterMs = Math.round(Math.random() * 3500);
      refreshTimeoutId = window.setTimeout(() => {
        refreshInventory();
        if (isVisibleRef.current) {
          queueNextRefresh();
        }
      }, INVENTORY_REFRESH_INTERVAL + jitterMs);
    };

    const refreshInventory = () => {
      if (!isVisibleRef.current || isStageInteracting) {
        return;
      }

      void loadInventory(false);
    };

    const handleVisibilityChange = () => {
      isVisibleRef.current = document.visibilityState === "visible";

      if (!isVisibleRef.current) {
        clearRefreshTimeout();
        return;
      }

      refreshInventory();
      queueNextRefresh();
    };

    const handleWindowFocus = () => {
      if (document.visibilityState !== "visible") {
        return;
      }

      isVisibleRef.current = true;
      refreshInventory();
      queueNextRefresh();
    };

    queueNextRefresh();
    document.addEventListener("visibilitychange", handleVisibilityChange);
    window.addEventListener("focus", handleWindowFocus);

    return () => {
      isMounted = false;
      clearRefreshTimeout();
      document.removeEventListener("visibilitychange", handleVisibilityChange);
      window.removeEventListener("focus", handleWindowFocus);
    };
  }, [initialApartments.length, isStageInteracting, inventorySource]);

  const normalizedDeferredSearch = useMemo(
    () => deferredSearch.trim().toLowerCase(),
    [deferredSearch],
  );
  const selectedBhkNumber = useMemo(
    () => (bhk === null || bhk === "All" ? null : Number(bhk)),
    [bhk],
  );
  const areaBounds = useMemo<AreaRange>(() => {
    const validAreas = apartments
      .map((apartment) => apartment.areaSqft)
      .filter((area) => Number.isFinite(area) && area > 0);

    if (validAreas.length === 0) {
      return FALLBACK_AREA_RANGE;
    }

    return {
      min: Math.min(...validAreas),
      max: Math.max(...validAreas),
    };
  }, [apartments]);
  const minArea = Math.min(
    Math.max(selectedAreaRange.min ?? areaBounds.min, areaBounds.min),
    areaBounds.max,
  );
  const maxArea = Math.max(
    Math.min(selectedAreaRange.max ?? areaBounds.max, areaBounds.max),
    minArea,
  );
  const isAreaFiltered =
    selectedAreaRange.min !== null || selectedAreaRange.max !== null;
  const handleAreaRangeChange = useCallback(
    (nextRange: AreaRange) => {
      setSelectedAreaRange({
        min:
          nextRange.min <= areaBounds.min + AREA_RANGE_STEP / 2
            ? null
            : nextRange.min,
        max:
          nextRange.max >= areaBounds.max - AREA_RANGE_STEP / 2
            ? null
            : nextRange.max,
      });
    },
    [areaBounds],
  );
  // A single project-wide inventory: selecting a block is no longer required.
  const filterableApartments = useMemo<FilterableApartmentRow[]>(
    () => apartments.map((apartment) => ({
      apartment,
      floorValue: String(apartment.floor),
      searchText: `${apartment.title} ${apartment.flatNumber}`.toLowerCase(),
    })).sort((left, right) =>
      compareMasterPlanApartments(left.apartment, right.apartment),
    ),
    [apartments],
  );
  const hasExplicitUnitFilter =
    normalizedDeferredSearch.length > 0 ||
    bhk !== null ||
    facing !== null ||
    status !== null ||
    floor !== FLOOR_ALL_VALUE ||
    isAreaFiltered;

  const allFilteredApartments = useMemo(() => {
    if (!hasExplicitUnitFilter) {
      return [];
    }

    const hasSearch = normalizedDeferredSearch.length > 0;

    return filterableApartments.reduce<InventoryApartment[]>((matches, row) => {
      const { apartment } = row;
      const matchesSearch =
        !hasSearch || row.searchText.includes(normalizedDeferredSearch);
      const matchesFloor =
        apartment.floor >= 0 &&
        (floor === FLOOR_ALL_VALUE || row.floorValue === floor);
      const matchesBhk =
        selectedBhkNumber === null || apartment.bhk === selectedBhkNumber;
      const matchesFacing =
        facing === null || facing === "All" || apartment.facing === facing;
      const matchesStatus = matchesInventoryStatus(apartment, status);
      const matchesArea =
        apartment.areaSqft >= minArea && apartment.areaSqft <= maxArea;

      if (
        matchesFloor &&
        matchesSearch &&
        matchesBhk &&
        matchesFacing &&
        matchesStatus &&
        matchesArea
      ) {
        matches.push(apartment);
      }

      return matches;
    }, []);
  }, [
    filterableApartments,
    hasExplicitUnitFilter,
    normalizedDeferredSearch,
    selectedBhkNumber,
    facing,
    status,
    floor,
    minArea,
    maxArea,
  ]);
  const activeInventoryHotspot = useMemo(
    () =>
      getNearestMasterPlanHotspot(
        currentFrame,
        masterPlanConfig?.reverseHotspotDirection,
        masterPlanHotspotFrames,
        masterPlanHotspotKeys,
      ),
    [
      currentFrame,
      masterPlanHotspotKeys,
      masterPlanHotspotFrames,
      masterPlanConfig?.reverseHotspotDirection,
    ],
  );
  const filteredApartments = useMemo(
    () =>
      allFilteredApartments.filter((apartment) =>
        isInventoryApartmentAllowedAtHotspot(
          apartment,
          activeInventoryHotspot,
          masterPlanConfig?.hotspotAllowlist,
        ),
      ),
    [activeInventoryHotspot, allFilteredApartments, masterPlanConfig?.hotspotAllowlist],
  );
  const cameraFilterSignature = useMemo(
    () =>
      [
        normalizedDeferredSearch,
        bhk ?? "none",
        facing ?? "none",
        status ?? "none",
        floor,
        minArea,
        maxArea,
        allFilteredApartments.map((apartment) => apartment.id).join(","),
      ].join("|"),
    [
      allFilteredApartments,
      bhk,
      facing,
      floor,
      maxArea,
      minArea,
      normalizedDeferredSearch,
      status,
    ],
  );
  const floorOptions = useMemo<FloorFilterOption[]>(() => {
    const floors = new Map<number, string>();

    filterableApartments.forEach(({ apartment }) => {
      if (apartment.floor < 0) {
        return;
      }

      floors.set(
        apartment.floor,
        apartment.floor === 0
          ? apartment.floorLabel || "G"
          : apartment.floorLabel || String(apartment.floor),
      );
    });

    return [
      { value: FLOOR_ALL_VALUE, label: "All floors" },
      ...Array.from(floors.entries())
        .sort(([a], [b]) => a - b)
        .map(([value, label]) => ({
          value: String(value),
          label: value === 0 ? "G" : label,
        })),
    ];
  }, [filterableApartments]);
  useEffect(() => {
    if (!floorOptions.some((option) => option.value === floor)) {
      setFloor(FLOOR_ALL_VALUE);
    }
  }, [floor, floorOptions]);

  useEffect(() => {
    if (!shouldUseCompactLayout || !isFlatPanelOpen) {
      return;
    }

    const resetScroll = () => {
      const panelNode = selectedFlatPanelRef.current;
      panelNode?.scrollTo({ top: 0, behavior: "auto" });

      const compactSheet = panelNode?.closest(
        '[data-scroll-area="compact-panel"]',
      );
      if (compactSheet instanceof HTMLElement) {
        compactSheet.scrollTo({ top: 0, behavior: "auto" });
      }
    };

    const frameId = window.requestAnimationFrame(resetScroll);
    return () => window.cancelAnimationFrame(frameId);
  }, [isFlatPanelOpen, selectedApartmentInventoryId, shouldUseCompactLayout]);

  const hasActiveInventoryFilters = hasExplicitUnitFilter;

  const resetFilters = () => {
    setSearch("");
    setBhk(null);
    setFacing(null);
    setStatus(null);
    setFloor(FLOOR_ALL_VALUE);
    setSelectedAreaRange({ min: null, max: null });
  };

  const handleCompareFlats = () => {
    const searchParams = new URLSearchParams();
    if (selectedApartment) {
      searchParams.append("units", selectedApartment.id);
    }
    searchParams.set("frame", String(currentFrame));
    if (inventorySource === "aira") searchParams.set("project", "aira");
    router.push(`/master-plan/compare?${searchParams.toString()}`);
  };

  const handleTowerSelect = (tower: TowerType) => {
    setIsTopViewMode(false);
    setSelectedTower(tower);
    setIsDesktopSidebarOpen(true);
    setIsMobileSheetOpen(true);
  };

  const handleTopViewToggle = useCallback(() => {
    setSelectedApartment(null);
    setSelectedApartmentMeshId(null);
    setSelectedTower(null);
    setIsMobileSheetOpen(true);
    setIsTopViewMode((currentValue) => !currentValue);
  }, []);

  const clearSelectedApartment = useCallback(() => {
    setExpandedFloorPlan(null);
    setSelectedApartment(null);
    setSelectedApartmentMeshId(null);

    setIsDesktopSidebarOpen(true);
    setIsMobileSheetOpen(true);
  }, []);

  useEffect(() => {
    if (!expandedFloorPlan) {
      return;
    }

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setExpandedFloorPlan(null);
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [expandedFloorPlan]);

  const closeSpecialUnitVideo = useCallback(() => {
    if (specialUnitVideoTimeoutRef.current !== null) {
      window.clearTimeout(specialUnitVideoTimeoutRef.current);
      specialUnitVideoTimeoutRef.current = null;
    }

    const video = specialUnitVideoRef.current;
    if (video) {
      video.pause();
      video.currentTime = 0;
    }

    setIsSpecialVideoLaunching(false);
    setIsSpecialVideoQueuedToOpen(false);
    setIsSpecialVideoReady(false);
    setShouldAutoplaySpecialVideo(false);
    setIsSpecialVideoOpen(false);
    setIsSpecialVideoCompleted(false);
    setIsSpecialVideoReversing(false);
    setSpecialVideoApartment(null);
    setSpecialVideoFreezeFrameUrl(null);
    setIsSpecialVideoFreezeFrameVisible(false);
    setIsDesktopSidebarOpen(true);
    specialVideoLoadedUrlRef.current = null;
  }, []);

  const handleNormalViewToggle = useCallback(() => {
    closeSpecialUnitVideo();
    setSelectedApartment(null);
    setSelectedApartmentMeshId(null);
    setSelectedTower(null);
    currentFrameRef.current = SPECIAL_UNIT_VIDEO_FRAME;
    setCurrentFrame(SPECIAL_UNIT_VIDEO_FRAME);
    setIsMobileSheetOpen(true);
    setIsTopViewMode(false);
  }, [closeSpecialUnitVideo]);

  const handleSpecialVideoBack = useCallback(() => {
    if (isSpecialVideoReversing) {
      return;
    }

    captureSpecialVideoFreezeFrame();
    setSelectedApartment(null);
    setSelectedApartmentMeshId(null);
    setIsSpecialVideoCompleted(false);
    setIsSpecialVideoReversing(true);
    setShouldAutoplaySpecialVideo(true);
  }, [captureSpecialVideoFreezeFrame, isSpecialVideoReversing]);

  const handleApartmentSelect = useCallback(
    (apartment: InventoryApartment | null, apartmentMeshId: string | null) => {
      if (!apartment || !apartmentMeshId) {
        return;
      }

      lastApartmentSelectionAtRef.current =
        typeof performance !== "undefined" ? performance.now() : Date.now();

      setSelectedTower(apartment.tower);

      if (isSpecialVideoApartment(apartment, specialUnitVideoConfigs)) {
        setIsDesktopSidebarOpen(false);
        setSelectedApartment(null);
        setSelectedApartmentMeshId(null);
        setIsMobileSheetOpen(false);
        setIsSpecialVideoCompleted(false);
        setIsSpecialVideoReversing(false);
        setIsSpecialVideoReady(false);
        setIsSpecialVideoQueuedToOpen(false);
        setShouldAutoplaySpecialVideo(true);
        setSpecialVideoApartment(apartment);
        setSpecialVideoFreezeFrameUrl(null);
        setIsSpecialVideoFreezeFrameVisible(false);
        specialVideoLoadedUrlRef.current = null;

        if (specialUnitVideoTimeoutRef.current !== null) {
          window.clearTimeout(specialUnitVideoTimeoutRef.current);
          specialUnitVideoTimeoutRef.current = null;
        }

        if (activeHotspot === SPECIAL_UNIT_VIDEO_HOTSPOT) {
          setIsSpecialVideoLaunching(true);
          setIsSpecialVideoOpen(false);
          setIsSpecialVideoQueuedToOpen(true);
          return;
        }

        setIsSpecialVideoLaunching(true);
        setIsSpecialVideoOpen(false);
        const navigationDelayMs =
          getMasterPlanFrameTransitionDuration(
            currentFrameRef.current,
            SPECIAL_UNIT_VIDEO_FRAME,
          ) + 80;
        currentFrameRef.current = SPECIAL_UNIT_VIDEO_FRAME;
        setCurrentFrame(SPECIAL_UNIT_VIDEO_FRAME);
        specialUnitVideoTimeoutRef.current = window.setTimeout(
          () => {
            specialUnitVideoTimeoutRef.current = null;
            setIsSpecialVideoQueuedToOpen(true);
          },
          Math.max(navigationDelayMs, SPECIAL_UNIT_VIDEO_NAVIGATION_DELAY_MS),
        );
        return;
      }

      closeSpecialUnitVideo();
      setIsDesktopSidebarOpen(false);
      setSelectedApartment(apartment);
      setSelectedApartmentMeshId(apartmentMeshId);
      setIsMobileSheetOpen(false);
    },
    [activeHotspot, closeSpecialUnitVideo, specialUnitVideoConfigs],
  );

  const handleApartmentListSelect = useCallback(
    (apartment: InventoryApartment) => {
      const apartmentMeshId = getApartmentMeshId(apartment);

      if (!apartmentMeshId) {
        return;
      }

      handleApartmentSelect(apartment, apartmentMeshId);
    },
    [handleApartmentSelect],
  );

  useEffect(() => {
    if (!selectedApartment) {
      return;
    }

    if (selectedApartment.floor < 0) {
      clearSelectedApartment();
      return;
    }

    if (selectedTower && selectedApartment.tower !== selectedTower) {
      clearSelectedApartment();
    }
  }, [clearSelectedApartment, selectedApartment, selectedTower]);

  useEffect(() => {
    if (
      !isSpecialVideoLaunching ||
      !isSpecialVideoQueuedToOpen ||
      !isSpecialVideoReady
    ) {
      return;
    }

    setIsSpecialVideoLaunching(false);
    setIsSpecialVideoOpen(true);
    setIsSpecialVideoQueuedToOpen(false);
  }, [
    isSpecialVideoLaunching,
    isSpecialVideoQueuedToOpen,
    isSpecialVideoReady,
  ]);

  useEffect(() => {
    if (!selectedApartment) {
      return;
    }

    const syncedApartment =
      apartments.find((apartment) => apartment.id === selectedApartment.id) ??
      null;

    if (!syncedApartment) {
      setSelectedApartment(null);
      setSelectedApartmentMeshId(null);
      return;
    }

    if (syncedApartment !== selectedApartment) {
      setSelectedApartment(syncedApartment);
    }
  }, [apartments, selectedApartment]);

  useEffect(() => {
    if (!selectedApartment || shouldUseCompactLayout) {
      return;
    }

    const handlePointerDown = (event: PointerEvent) => {
      const selectionAgeMs =
        (typeof performance !== "undefined" ? performance.now() : Date.now()) -
        lastApartmentSelectionAtRef.current;

      if (selectionAgeMs < 450) {
        return;
      }

      const target = event.target;

      if (
        target instanceof Element &&
        target.closest('[data-preserve-flat-selection="true"]')
      ) {
        return;
      }

      if (
        selectedFlatPanelRef.current &&
        target instanceof Node &&
        selectedFlatPanelRef.current.contains(target)
      ) {
        return;
      }

      clearSelectedApartment();
    };

    document.addEventListener("pointerdown", handlePointerDown, true);

    return () => {
      document.removeEventListener("pointerdown", handlePointerDown, true);
    };
  }, [clearSelectedApartment, selectedApartment, shouldUseCompactLayout]);

  useEffect(() => {
    if (!isSpecialVideoOpen || !shouldAutoplaySpecialVideo) {
      return;
    }

    const video = specialUnitVideoRef.current;

    if (!video) {
      return;
    }

    if (!activeSpecialVideoUrl) {
      return;
    }

    if (video.getAttribute("src") !== activeSpecialVideoUrl) {
      video.src = activeSpecialVideoUrl;
      video.load();
    }

    const playVideo = () => {
      const handlePlaying = () => {
        video.removeEventListener("playing", handlePlaying);
        setIsSpecialVideoFreezeFrameVisible(false);
      };

      video.addEventListener("playing", handlePlaying);
      video.currentTime = 0;
      setShouldAutoplaySpecialVideo(false);
      void video.play().catch(() => {
        video.removeEventListener("playing", handlePlaying);
        // playback may still require a second user gesture on some devices
      });
    };

    if (video.readyState >= 3) {
      playVideo();
      return;
    }

    const handleCanPlay = () => {
      video.removeEventListener("canplay", handleCanPlay);
      playVideo();
    };

    video.addEventListener("canplay", handleCanPlay);

    return () => {
      video.removeEventListener("canplay", handleCanPlay);
    };
  }, [activeSpecialVideoUrl, isSpecialVideoOpen, shouldAutoplaySpecialVideo]);

  useEffect(() => {
    if (!isSpecialVideoOpen) {
      return;
    }

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        handleSpecialVideoBack();
      }
    };

    window.addEventListener("keydown", handleKeyDown);

    return () => {
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [handleSpecialVideoBack, isSpecialVideoOpen]);

  const wrapFrame = useCallback(
    (frame: number) =>
      ((frame - 1 + TOTAL_MASTER_PLAN_FRAMES) % TOTAL_MASTER_PLAN_FRAMES) + 1,
    [],
  );

  const setWrappedFrame = useCallback(
    (frame: number) => {
      const nextFrame = wrapFrame(frame);
      currentFrameRef.current = nextFrame;
      setCurrentFrame(nextFrame);
    },
    [wrapFrame],
  );

  const selectHotspot = useCallback(
    (frame: number) => {
      if (leavingRef.current) return;
      setWrappedFrame(frame);
    },
    [setWrappedFrame],
  );

  const getNextHotspotFrame = useCallback(
    (frame: number, direction: 1 | -1) => {
      const normalizedFrame = wrapFrame(frame);

      if (direction === 1) {
        return (
          masterPlanSnapFrames.find(
            (snapFrame) => snapFrame > normalizedFrame,
          ) ?? masterPlanSnapFrames[0]
        );
      }

      const previousSnapFrames = masterPlanSnapFrames.filter(
        (snapFrame) => snapFrame < normalizedFrame,
      );

      return previousSnapFrames.at(-1) ?? masterPlanSnapFrames.at(-1) ?? 1;
    },
    [masterPlanSnapFrames, wrapFrame],
  );

  const goToHotspot = useCallback(
    (direction: 1 | -1) => {
      if (leavingRef.current) return;

      const targetFrame = getNextHotspotFrame(
        currentFrameRef.current,
        direction,
      );
      if (targetFrame === currentFrameRef.current) {
        return;
      }
      currentFrameRef.current = targetFrame;
      setCurrentFrame(targetFrame);
    },
    [getNextHotspotFrame],
  );

  useEffect(() => {
    if (!hasActiveInventoryFilters) {
      lastHandledCameraFilterRef.current = "";
      return;
    }

    if (lastHandledCameraFilterRef.current === cameraFilterSignature) {
      return;
    }

    lastHandledCameraFilterRef.current = cameraFilterSignature;

    if (
      allFilteredApartments.length === 0 ||
      filteredApartments.length > 0
    ) {
      return;
    }

    const currentFrameValue = currentFrameRef.current;
    const targetView = masterPlanSnapFrames.map((frame) => {
      const hotspot = getNearestMasterPlanHotspot(
        frame,
        masterPlanConfig?.reverseHotspotDirection,
        masterPlanHotspotFrames,
        masterPlanHotspotKeys,
      );
      const matchCount = allFilteredApartments.reduce(
        (count, apartment) =>
          count +
          (isInventoryApartmentAllowedAtHotspot(apartment, hotspot, masterPlanConfig?.hotspotAllowlist) ? 1 : 0),
        0,
      );

      return {
        frame,
        matchCount,
        distance: getShortestMasterPlanFrameDistance(
          currentFrameValue,
          frame,
        ),
      };
    })
      .filter((view) => view.matchCount > 0)
      .sort(
        (left, right) =>
          left.distance - right.distance ||
          right.matchCount - left.matchCount ||
          left.frame - right.frame,
      )[0];

    if (!targetView || targetView.frame === currentFrameValue) {
      return;
    }

    currentFrameRef.current = targetView.frame;
    setCurrentFrame(targetView.frame);
  }, [
    allFilteredApartments,
    cameraFilterSignature,
    filteredApartments.length,
    hasActiveInventoryFilters,
    masterPlanHotspotKeys,
    masterPlanHotspotFrames,
    masterPlanConfig?.reverseHotspotDirection,
    masterPlanSnapFrames,
    masterPlanConfig?.hotspotAllowlist,
  ]);

  useEffect(() => {
    const getScrollAreaElement = (
      target: EventTarget | null,
      event?: Event,
    ) => {
      const composedPath = event?.composedPath?.() ?? [];

      for (const pathNode of composedPath) {
        if (pathNode instanceof HTMLElement && pathNode.dataset.scrollArea) {
          return pathNode;
        }

        if (pathNode instanceof Element) {
          const scrollArea = pathNode.closest("[data-scroll-area]");

          if (scrollArea instanceof HTMLElement) {
            return scrollArea;
          }
        }
      }

      if (target instanceof HTMLElement) {
        return target.closest("[data-scroll-area]");
      }

      if (target instanceof Node) {
        return target.parentElement?.closest("[data-scroll-area]") ?? null;
      }

      return null;
    };

    const isInsideScrollArea = (target: EventTarget | null, event?: Event) => {
      return Boolean(getScrollAreaElement(target, event));
    };
    const blockAllScrollLikeActions = (e: Event) => {
      if (leavingRef.current) {
        e.preventDefault();
        e.stopPropagation();
      }
    };

    const handleWheel = (e: WheelEvent) => {
      const target = e.target as HTMLElement | null;
      if (!target) return;

      if (leavingRef.current) {
        e.preventDefault();
        e.stopPropagation();
        return;
      }

      if (isInsideScrollArea(target, e)) return;
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (leavingRef.current) {
        const blockedKeys = ["ArrowUp", "PageUp", "Home", " "];

        if (blockedKeys.includes(e.key)) {
          e.preventDefault();
          e.stopPropagation();
        }
        return;
      }

      if (isInsideScrollArea(e.target)) return;

      if (e.key === "ArrowLeft") {
        e.preventDefault();
        goToHotspot(-1);
        return;
      }

      if (e.key === "ArrowRight") {
        e.preventDefault();
        goToHotspot(1);
        return;
      }
    };

    window.addEventListener("wheel", handleWheel, { passive: false });
    window.addEventListener("keydown", handleKeyDown, { passive: false });

    window.addEventListener("scroll", blockAllScrollLikeActions, {
      passive: false,
    });
    document.addEventListener(
      "gesturestart",
      blockAllScrollLikeActions as EventListener,
      { passive: false },
    );

    return () => {
      window.removeEventListener("wheel", handleWheel);
      window.removeEventListener("keydown", handleKeyDown);
      window.removeEventListener("scroll", blockAllScrollLikeActions);
      document.removeEventListener(
        "gesturestart",
        blockAllScrollLikeActions as EventListener,
      );
    };
  }, [goToHotspot]);

  return (
    <div
      ref={rootRef}
      className="relative app-screen w-full bg-black text-zinc-900 [overflow-anchor:none] dark:text-white"
    >
      {shouldShowTopViewFullscreen ? <MasterPlanTopViewStage /> : null}

      {!shouldUseCompactLayout && !shouldShowTopViewFullscreen ? (
        isTopViewMode && !selectedTower ? (
          <MasterPlanTopViewStage />
        ) : (
          <MasterPlanFrameHoverStage
            staticImageSrc={staticImageSrc}
            apartments={apartments}
            currentFrame={currentFrame}
            dragEnabled={!staticImageSrc}
            filteredApartments={
              hasActiveInventoryFilters ? filteredApartments : []
            }
            inventoryError={inventoryError}
            inventoryState={
              isInventoryLoading
                ? "loading"
                : inventoryError
                  ? "error"
                  : "ready"
            }
            onApartmentSelect={handleApartmentSelect}
            onInteractionChange={(isInteracting) => {
              setIsStageInteracting(isInteracting);

              // After the user begins rotating, keep the stage clear for selecting
              // flats. The existing Filters dock remains available to restore this rail.
              if (isInteracting) {
                setIsDesktopSidebarOpen(false);
              }
            }}
            onSetFrame={setWrappedFrame}
            selectedApartmentId={selectedApartmentMeshId}
            selectedTower={selectedTower}
            config={masterPlanConfig}
            touchHighlightProfile="desktop"
          />
        )
      ) : null}

      {!isTopViewMode &&
      !isLeaving &&
      !isSpecialVideoOpen &&
      !shouldRenderCompactSpecialVideoStage ? (
        <div
          className="pointer-events-none absolute inset-x-0 bottom-[max(env(safe-area-inset-bottom),1rem)] z-40 flex justify-center px-4"
        >
          <MasterPlanHotspotControls
            stops={masterPlanNavigationStops}
            activeHotspot={activeHotspot}
            onSelect={selectHotspot}
            uncontained={!shouldUseCompactLayout}
          />
        </div>
      ) : null}

      {!shouldUseCompactLayout && !isLeaving && !isSpecialVideoOpen && !selectedApartment ? (
        <button
          type="button"
          data-preserve-flat-selection="true"
          onClick={handleCompareFlats}
          className="absolute left-4 top-4 z-50 hidden h-10 items-center gap-2 rounded-full border border-white/45 bg-white/68 px-4 text-[10px] font-semibold uppercase tracking-[0.13em] text-[#66513c] shadow-[0_12px_30px_rgba(47,34,20,0.16)] backdrop-blur-xl transition hover:bg-white/85 sm:left-6 sm:top-6 sm:h-11 sm:text-[11px] lg:inline-flex"
        >
          <Building2 className="h-3.5 w-3.5" aria-hidden="true" />
          {selectedApartment ? "Compare this flat" : "Compare flats"}
        </button>
      ) : null}

      {shouldShowTopViewFullscreen ? (
        <div
          className={`pointer-events-none absolute inset-x-0 z-40 flex justify-center px-4 ${
            isDesktopCompactViewport ? "top-8" : "top-24 sm:top-28 md:top-30"
          }`}
        >
          <MasterPlanModeToggle
            isTopViewMode
            onNormalView={handleNormalViewToggle}
            onTopView={handleTopViewToggle}
          />
        </div>
      ) : null}

      {shouldUseCompactLayout && !shouldShowTopViewFullscreen ? (
        <div
          className={`relative z-10 h-full flex-col transition-opacity duration-300 ${
            shouldUseCompactLayout ? "flex" : "flex lg:hidden"
          } ${
            shouldHideInlineCompactShell
              ? "pointer-events-none opacity-0"
              : "opacity-100"
          }`}
        >
          <div className="relative w-full shrink-0">
            <div
              className={`relative overflow-hidden ${compactStageHeightClassName}`}
            >
              <div className="absolute inset-0">
                {shouldRenderCompactSpecialVideoStage ? (
                  <div className="absolute inset-0 bg-black">
                    <div
                      className={`absolute inset-0 bg-cover bg-center transition-opacity duration-300 ${
                        isSpecialVideoReady ? "opacity-0" : "opacity-100"
                      }`}
                      style={{
                        backgroundImage: signedMasterPlanStageFallbackImage
                          ? `url('${signedMasterPlanStageFallbackImage}')`
                          : undefined,
                      }}
                    />

                    <video
                      ref={specialUnitVideoRef}
                      muted
                      playsInline
                      preload="auto"
                      poster={signedMasterPlanStageFallbackImage ?? undefined}
                      crossOrigin="anonymous"
                      disablePictureInPicture
                      className={`h-full w-full object-cover transition-opacity duration-300 ${
                        isSpecialVideoReady ? "opacity-100" : "opacity-0"
                      }`}
                      onEnded={() => {
                        if (isSpecialVideoReversing) {
                          closeSpecialUnitVideo();
                          return;
                        }

                        setIsSpecialVideoCompleted(true);
                      }}
                    />

                    {specialVideoFreezeFrameUrl ? (
                      <div
                        className={`pointer-events-none absolute inset-0 bg-cover bg-center transition-opacity duration-200 ${
                          isSpecialVideoFreezeFrameVisible
                            ? "opacity-100"
                            : "opacity-0"
                        }`}
                        style={{
                          backgroundImage: `url('${specialVideoFreezeFrameUrl}')`,
                        }}
                      />
                    ) : null}

                    <div className="pointer-events-none absolute inset-0 bg-[linear-gradient(180deg,rgba(0,0,0,0.1)_0%,rgba(0,0,0,0.02)_48%,rgba(0,0,0,0.26)_100%)]" />
                  </div>
                ) : isTopViewMode && !selectedTower ? (
                  <MasterPlanTopViewStage />
                ) : (
                  <MasterPlanFrameHoverStage
                    staticImageSrc={staticImageSrc}
                    apartments={apartments}
                    currentFrame={currentFrame}
                    dragEnabled={!staticImageSrc}
                    filteredApartments={
                      hasActiveInventoryFilters ? filteredApartments : []
                    }
                    inventoryError={inventoryError}
                    inventoryState={
                      isInventoryLoading
                        ? "loading"
                        : inventoryError
                          ? "error"
                          : "ready"
                    }
                    onApartmentSelect={handleApartmentSelect}
                    onInteractionChange={setIsStageInteracting}
                    onSetFrame={setWrappedFrame}
                    selectedApartmentId={selectedApartmentMeshId}
                    selectedTower={selectedTower}
                    config={masterPlanConfig}
                    touchHighlightProfile={compactTouchHighlightProfile}
                  />
                )}
              </div>

            </div>
          </div>

          <div className={compactLowerContentClassName}>
            <div
              className={
                selectedApartment || shouldShowCompactSpecialVideoPanel
                  ? "flex h-full min-h-0 flex-col overflow-hidden"
                  : `surface-contain flex h-full min-h-0 flex-col overflow-hidden ${filterStyles.compactShell}`
              }
            >
              {selectedApartment ? (
                <div
                  className="custom-scrollbar flex min-h-0 flex-1 items-start justify-center overflow-y-auto overscroll-contain px-0 pb-[max(env(safe-area-inset-bottom),0rem)] pt-0 [-webkit-overflow-scrolling:touch] touch-pan-y"
                  data-scroll-area="compact-panel"
                >
                  <SelectedFlatDetailsPanel
                    ref={selectedFlatPanelRef}
                    apartment={selectedApartment}
                    compact
                    onExpand={setExpandedFloorPlan}
                    compareHref={`/master-plan/compare?units=${encodeURIComponent(selectedApartment.id)}&frame=${currentFrame}`}
                    onClose={clearSelectedApartment}
                  />
                </div>
              ) : shouldShowCompactSpecialVideoPanel &&
                specialVideoApartment ? (
                <div
                  className="custom-scrollbar flex min-h-0 flex-1 items-start justify-center overflow-y-auto overscroll-contain px-0 pb-[max(env(safe-area-inset-bottom),0rem)] pt-0 [-webkit-overflow-scrolling:touch] touch-pan-y"
                  data-scroll-area="compact-panel"
                >
                  <SelectedFlatDetailsPanel
                    ref={selectedFlatPanelRef}
                    apartment={specialVideoApartment}
                    compact
                    onExpand={setExpandedFloorPlan}
                    compareHref={`/master-plan/compare?units=${encodeURIComponent(specialVideoApartment.id)}&frame=${currentFrame}`}
                    onClose={handleSpecialVideoBack}
                  />
                </div>
              ) : showMasterPlanFilters ? (
                <div
                  className={`${filterStyles.compactStack} flex min-h-0 flex-1 flex-col gap-2.5 overflow-hidden px-2 pb-2.5 pt-2 sm:gap-3 sm:px-2.5`}
                  data-scroll-area="compact-panel"
                >
                  <MasterPlanFiltersCard
                    filterOptions={filterOptions}
                    search={search}
                    onSearchChange={setSearch}
                    bhk={bhk}
                    onBhkChange={setBhk}
                    facing={facing}
                    onFacingChange={setFacing}
                    status={status}
                    onStatusChange={setStatus}
                    floor={floor}
                    floorOptions={floorOptions}
                    onFloorChange={setFloor}
                    areaBounds={areaBounds}
                    minArea={minArea}
                    maxArea={maxArea}
                    isAreaFiltered={isAreaFiltered}
                    onAreaRangeChange={handleAreaRangeChange}
                    onReset={resetFilters}
                    onCompare={handleCompareFlats}
                    compact
                  />

                  <MasterPlanResultsCard
                    filteredApartments={filteredApartments}
                    hasUnitSelection={hasExplicitUnitFilter}
                    isInventoryLoading={isInventoryLoading}
                    inventoryError={inventoryError}
                    onApartmentSelect={handleApartmentListSelect}
                    selectedApartmentId={selectedApartmentInventoryId}
                    compact
                  />
                </div>
              ) : (
                <div
                  className="custom-scrollbar flex min-h-0 flex-1 flex-col overflow-y-auto overscroll-contain px-2 pb-2.5 pt-2 [-webkit-overflow-scrolling:touch] touch-pan-y sm:px-2.5"
                  data-scroll-area="compact-panel"
                >
                  <TowerSelect
                    embedded
                    isTopViewActive={isTopViewMode}
                    mobile
                    onTopViewClick={handleTopViewToggle}
                    selectedTower={selectedTower}
                    onSelectTower={handleTowerSelect}
                  />
                </div>
              )}
            </div>
          </div>
        </div>
      ) : null}

      {!shouldShowTopViewFullscreen ? (
        <div
          className={`pointer-events-none relative z-10 h-full w-full px-4 py-6 transition-opacity duration-500 md:px-6 lg:px-8 ${
            shouldUseCompactLayout ? "hidden" : "hidden lg:block"
          } ${isSpecialVideoOpen ? "opacity-0" : "opacity-100"}`}
        >
          <div
            className={`grid h-full gap-6 ${
              shouldShowDesktopSidebar && isDesktopSidebarOpen
                ? showMasterPlanFilters
                  ? isDesktopCompactViewport
                    ? "lg:grid-cols-[minmax(0,1fr)_340px]"
                    : "lg:grid-cols-[minmax(0,1fr)_clamp(340px,24vw,360px)] 2xl:grid-cols-[minmax(0,1fr)_380px]"
                  : isDesktopCompactViewport
                    ? "lg:grid-cols-[minmax(0,1fr)_290px]"
                    : "lg:grid-cols-[minmax(0,1fr)_clamp(270px,20vw,300px)] 2xl:grid-cols-[minmax(0,1fr)_320px]"
                : showMasterPlanFilters
                  ? "lg:grid-cols-[minmax(0,1fr)]"
                  : "lg:grid-cols-[minmax(0,1fr)]"
            }`}
          >
            {!selectedApartment ? (
              <div
                className={`pointer-events-none ${
                  shouldUseCompactLayout ? "hidden" : "hidden lg:block"
                }`}
              />
            ) : null}

            <AnimatePresence mode="wait">
              {shouldShowDesktopSidebar && !isDesktopSidebarOpen ? (
                <motion.button
                  key="desktop-sidebar-open"
                  type="button"
                  initial={{ opacity: 0, x: 16 }}
                  animate={{ opacity: 1, x: 0 }}
                  exit={{ opacity: 0, x: 16 }}
                  transition={{ duration: 0.24, ease: smoothEase }}
                  onClick={() => setIsDesktopSidebarOpen(true)}
                  className="pointer-events-auto absolute right-4 top-8 z-40 hidden h-10 items-center gap-2 rounded-full border border-white/50 bg-[linear-gradient(145deg,rgba(250,249,242,0.72),rgba(234,238,227,0.46))] px-3.5 text-[10px] font-semibold uppercase tracking-[0.14em] text-[#31533b] shadow-[0_12px_28px_rgba(15,40,24,0.12),inset_0_1px_0_rgba(255,255,255,0.78)] backdrop-blur-md transition hover:bg-[linear-gradient(145deg,rgba(255,255,255,0.86),rgba(234,240,228,0.62))] lg:inline-flex"
                  aria-label="Open filters"
                >
                  <SlidersHorizontal className="h-3.5 w-3.5" />
                  Filters
                </motion.button>
              ) : null}
            </AnimatePresence>

            <AnimatePresence mode="wait" initial={false}>
              {selectedApartment ? (
                <motion.aside
                  key="residence-details"
                  initial={{ opacity: 0, x: reduceSidebarMotion ? 0 : "110%" }}
                  animate={{ opacity: 1, x: 0 }}
                  exit={{ opacity: 0, x: reduceSidebarMotion ? 0 : "110%" }}
                  transition={{ duration: reduceSidebarMotion ? 0 : 0.28, ease: smoothEase }}
                  className={`${residenceStyles.sidebarSlot} ${residenceStyles.detailsSlot}`}
                >
                  <SelectedFlatDetailsPanel
                    ref={selectedFlatPanelRef}
                    apartment={selectedApartment}
                    compact
                    desktopEnhancedCompact
                    onExpand={setExpandedFloorPlan}
                    compareHref={`/master-plan/compare?units=${encodeURIComponent(selectedApartment.id)}&frame=${currentFrame}`}
                    onClose={clearSelectedApartment}
                  />
                </motion.aside>
              ) : shouldShowDesktopSidebar && isDesktopSidebarOpen ? (
                <motion.aside
                  key="sidebar"
                  initial={{ opacity: 0, x: reduceSidebarMotion ? 0 : "110%" }}
                  animate={{ opacity: 1, x: 0 }}
                  exit={{ opacity: 0, x: reduceSidebarMotion ? 0 : "110%" }}
                  transition={{ duration: reduceSidebarMotion ? 0 : 0.28, ease: smoothEase }}
                  className={residenceStyles.sidebarSlot}
                >
                  <div
                    className={`pointer-events-auto custom-scrollbar ml-auto min-h-0 w-full overflow-hidden [overflow-anchor:none] ${
                      showMasterPlanFilters
                        ? "max-w-none"
                        : isDesktopCompactViewport
                          ? "max-w-[290px]"
                          : "max-w-[clamp(270px,20vw,300px)] 2xl:max-w-[320px]"
                    }`}
                    style={{
                      height: "100%",
                    }}
                  >
                    <div
                      className={`relative flex h-full min-h-0 flex-col overflow-hidden ${
                        isDesktopCompactViewport ? "gap-4" : "gap-6"
                      }`}
                      data-scroll-area="sidebar"
                    >
                      {showMasterPlanFilters ? (
                        <>
                          <MasterPlanFiltersCard
                            filterOptions={filterOptions}
                            search={search}
                            onSearchChange={setSearch}
                            bhk={bhk}
                            onBhkChange={setBhk}
                            facing={facing}
                            onFacingChange={setFacing}
                            status={status}
                            onStatusChange={setStatus}
                            floor={floor}
                            floorOptions={floorOptions}
                            onFloorChange={setFloor}
                            areaBounds={areaBounds}
                            minArea={minArea}
                            maxArea={maxArea}
                            isAreaFiltered={isAreaFiltered}
                            onAreaRangeChange={handleAreaRangeChange}
                            onClosePanel={() => setIsDesktopSidebarOpen(false)}
                            onReset={resetFilters}
                            compactDesktop={isDesktopCompactViewport}
                          />

                          <MasterPlanResultsCard
                            filteredApartments={filteredApartments}
                            hasUnitSelection={hasExplicitUnitFilter}
                            isInventoryLoading={isInventoryLoading}
                            inventoryError={inventoryError}
                            onApartmentSelect={handleApartmentListSelect}
                            selectedApartmentId={selectedApartmentInventoryId}
                            compactDesktop={isDesktopCompactViewport}
                          />
                        </>
                      ) : (
                        <TowerSelect
                          compactDesktop={isDesktopCompactViewport}
                          embedded
                          isTopViewActive={isTopViewMode}
                          onClose={() => setIsDesktopSidebarOpen(false)}
                          onTopViewClick={handleTopViewToggle}
                          selectedTower={selectedTower}
                          onSelectTower={handleTowerSelect}
                        />
                      )}
                    </div>
                  </div>
                </motion.aside>
              ) : null}
            </AnimatePresence>
          </div>

          {!isLeaving ? (
            <>
              <AnimatePresence>
                {showMasterPlanFilters && isMobileSheetOpen && !selectedApartment ? (
                  <motion.button
                    type="button"
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    exit={{ opacity: 0 }}
                    onClick={() => setIsMobileSheetOpen(false)}
                    className={`pointer-events-auto absolute inset-0 z-20 bg-black/10 backdrop-blur-[1px] ${
                      shouldUseCompactLayout ? "" : "lg:hidden"
                    }`}
                    aria-label="Close master plan panel"
                  />
                ) : null}
              </AnimatePresence>

              {!isMobileSheetOpen && showMasterPlanFilters && !selectedApartment ? (
                <button
                  type="button"
                  onClick={() => setIsMobileSheetOpen(true)}
                  className={`pointer-events-auto absolute right-4 z-30 inline-flex items-center gap-2 rounded-full border border-white/70 bg-white/90 px-4 py-3 text-sm font-medium text-zinc-900 shadow-[0_14px_36px_rgba(15,23,42,0.18)] backdrop-blur-xl ${
                    shouldUseCompactLayout ? "" : "lg:hidden"
                  } ${
                    shouldUseCompactLayout
                      ? "bottom-[calc(env(safe-area-inset-bottom)+0.85rem)]"
                      : "bottom-6"
                  }`}
                >
                  <SlidersHorizontal className="h-4 w-4" />
                  {filteredApartments.length} units
                </button>
              ) : null}

              {!selectedApartment && !shouldShowCompactSpecialVideoPanel ? (
                <motion.div
                  initial={false}
                  animate={
                    isMobileSheetOpen
                      ? { y: 0, opacity: 1 }
                      : { y: "110%", opacity: 0 }
                  }
                  transition={{ duration: 0.45, ease: smoothEase }}
                  className={`gpu-layer absolute inset-x-0 z-30 ${
                    shouldUseCompactLayout ? "" : "lg:hidden"
                  } ${
                    isMobileSheetOpen
                      ? "pointer-events-auto"
                      : "pointer-events-none"
                  } ${shouldUseCompactLayout ? "bottom-0" : "bottom-3"}`}
                >
                  <div
                    className={`surface-contain flex min-h-0 flex-col overflow-hidden overscroll-none ${filterStyles.compactShell} ${
                      showMasterPlanFilters
                        ? "h-[min(84dvh,48rem)] max-h-[min(84dvh,48rem)]"
                        : "h-auto"
                    }`}
                    data-scroll-area={
                      showMasterPlanFilters ? "mobile-sheet" : undefined
                    }
                  >
                    {showMasterPlanFilters ? (
                      <>
                        <div className={filterStyles.sheetHeader}>
                          <div className="flex items-center gap-3">
                            <div className="h-1.5 w-12 rounded-full bg-zinc-300 dark:bg-white/20" />
                            <div>
                              <p className="text-sm font-semibold">
                                Master Plan
                              </p>
                              <p className="text-xs text-zinc-500 dark:text-zinc-400">
                                {filteredApartments.length} matching units
                              </p>
                            </div>
                          </div>

                          <button
                            type="button"
                            onClick={() => setIsMobileSheetOpen(false)}
                            className={filterStyles.sheetClose}
                            aria-label="Close master plan panel"
                          >
                            <X className="h-4 w-4" />
                          </button>
                        </div>

                        <div className="flex min-h-0 flex-1 flex-col gap-2.5 overflow-hidden px-2 pb-2.5 pt-2 sm:gap-3 sm:px-2.5">
                          <MasterPlanFiltersCard
                            filterOptions={filterOptions}
                            search={search}
                            onSearchChange={setSearch}
                            bhk={bhk}
                            onBhkChange={setBhk}
                            facing={facing}
                            onFacingChange={setFacing}
                            status={status}
                            onStatusChange={setStatus}
                            floor={floor}
                            floorOptions={floorOptions}
                            onFloorChange={setFloor}
                            areaBounds={areaBounds}
                            minArea={minArea}
                            maxArea={maxArea}
                            isAreaFiltered={isAreaFiltered}
                            onAreaRangeChange={handleAreaRangeChange}
                            onReset={resetFilters}
                            onCompare={handleCompareFlats}
                            compact
                          />

                          <MasterPlanResultsCard
                            filteredApartments={filteredApartments}
                            hasUnitSelection={hasExplicitUnitFilter}
                            isInventoryLoading={isInventoryLoading}
                            inventoryError={inventoryError}
                            onApartmentSelect={handleApartmentListSelect}
                            selectedApartmentId={selectedApartmentInventoryId}
                            compact
                          />
                        </div>
                      </>
                    ) : (
                      <div className="p-4">
                        <TowerSelect
                          embedded
                          isTopViewActive={isTopViewMode}
                          mobile
                          onTopViewClick={handleTopViewToggle}
                          selectedTower={selectedTower}
                          onSelectTower={handleTowerSelect}
                        />
                      </div>
                    )}
                  </div>
                </motion.div>
              ) : null}
            </>
          ) : null}
        </div>
      ) : null}

      <AnimatePresence>
        {!shouldUseCompactLayout && isSpecialVideoOverlayMounted ? (
          <motion.div
            initial={false}
            animate={{
              opacity: isSpecialVideoOpen ? 1 : 0,
              scale: isSpecialVideoOpen ? 1 : 1.02,
            }}
            exit={{ opacity: 0, scale: 1.015 }}
            transition={{ duration: 0.38, ease: smoothEase }}
            className={`absolute inset-0 z-[70] overflow-hidden bg-black ${
              isSpecialVideoOpen ? "pointer-events-auto" : "pointer-events-none"
            }`}
          >
            <div className="absolute inset-0">
              <video
                ref={specialUnitVideoRef}
                muted
                playsInline
                preload="auto"
                crossOrigin="anonymous"
                disablePictureInPicture
                className="h-full w-full object-cover"
                onEnded={() => {
                  if (isSpecialVideoReversing) {
                    closeSpecialUnitVideo();
                    return;
                  }

                  setIsSpecialVideoCompleted(true);
                }}
              />
            </div>

            {specialVideoFreezeFrameUrl ? (
              <div
                className={`pointer-events-none absolute inset-0 bg-cover bg-center transition-opacity duration-200 ${
                  isSpecialVideoFreezeFrameVisible ? "opacity-100" : "opacity-0"
                }`}
                style={{
                  backgroundImage: `url('${specialVideoFreezeFrameUrl}')`,
                }}
              />
            ) : null}

            <div className="absolute left-4 top-4 z-20 sm:left-6 sm:top-6">
              <button
                type="button"
                onClick={handleSpecialVideoBack}
                className="inline-flex items-center gap-2 rounded-full border border-white/70 bg-white/78 px-4 py-2.5 text-sm font-medium text-zinc-900 shadow-[0_18px_44px_rgba(15,23,42,0.18)] backdrop-blur-xl transition hover:bg-white"
                aria-label={`Go back from unit ${activeSpecialVideoFlatToken ?? "special"} preview`}
              >
                <ArrowLeft className="h-4 w-4" />
                Back
              </button>
            </div>

            <AnimatePresence>
              {isSpecialVideoCompleted &&
              !isSpecialVideoReversing &&
              specialVideoApartment ? (
                <motion.div
                  initial={{ opacity: 0, x: reduceSidebarMotion ? 0 : "110%" }}
                  animate={{ opacity: 1, x: 0 }}
                  exit={{ opacity: 0, x: reduceSidebarMotion ? 0 : "110%" }}
                  transition={{ duration: reduceSidebarMotion ? 0 : 0.28, ease: smoothEase }}
                  className={`${residenceStyles.sidebarSlot} ${residenceStyles.detailsSlot}`}
                >
                  <SelectedFlatDetailsPanel
                    apartment={specialVideoApartment}
                    compact
                    desktopEnhancedCompact
                    onExpand={setExpandedFloorPlan}
                    compareHref={`/master-plan/compare?units=${encodeURIComponent(specialVideoApartment.id)}&frame=${currentFrame}`}
                    onClose={handleSpecialVideoBack}
                  />
                </motion.div>
              ) : null}
            </AnimatePresence>
          </motion.div>
        ) : null}
      </AnimatePresence>

      <AnimatePresence>
        {expandedFloorPlan ? (
          <ZoomableFloorPlanModal
            key={expandedFloorPlan.id}
            apartment={expandedFloorPlan}
            onClose={() => setExpandedFloorPlan(null)}
          />
        ) : null}
      </AnimatePresence>
    </div>
  );
}

function SculptedFilterGlass() {
  return (
    <div className={filterStyles.decoration} aria-hidden="true" data-filter-glass>
      <div className={filterStyles.glassPane} />
    </div>
  );
}

function MasterPlanFiltersCard({
  filterOptions,
  search,
  onSearchChange,
  bhk,
  onBhkChange,
  facing,
  onFacingChange,
  status,
  onStatusChange,
  floor,
  floorOptions,
  onFloorChange,
  areaBounds,
  minArea,
  maxArea,
  isAreaFiltered,
  onAreaRangeChange,
  onClosePanel,
  onReset,
  onCompare,
  compact = false,
  compactDesktop = false,
}: {
  filterOptions: ReturnType<typeof getInventoryFilterOptions>;
  search: string;
  onSearchChange: (value: string) => void;
  bhk: BhkFilterValue;
  onBhkChange: (value: BhkFilterValue) => void;
  facing: FacingFilterValue;
  onFacingChange: (value: FacingFilterValue) => void;
  status: StatusFilterValue;
  onStatusChange: (value: StatusFilterValue) => void;
  floor: string;
  floorOptions: FloorFilterOption[];
  onFloorChange: (value: string) => void;
  areaBounds: AreaRange;
  minArea: number;
  maxArea: number;
  isAreaFiltered: boolean;
  onAreaRangeChange: (range: AreaRange) => void;
  onClosePanel?: () => void;
  onReset: () => void;
  onCompare?: () => void;
  compact?: boolean;
  compactDesktop?: boolean;
}) {
  const [isOpen, setIsOpen] = useState(true);
  const controlsId = useId();
  const activeFilterCount =
    Number(search.trim().length > 0) + Number(bhk !== null) +
    Number(facing !== null) + Number(status !== null) +
    Number(floor !== FLOOR_ALL_VALUE) + Number(isAreaFiltered);

  return (
    <section
      aria-label="Residence filters"
      className={filterStyles.card}
      data-compact={compact}
      data-laptop={compactDesktop}
      data-expanded={isOpen}
    >
      <SculptedFilterGlass />
      <header className={filterStyles.header}>
        <div className={filterStyles.heading}>
          <SlidersHorizontal size={16} aria-hidden />
          <h2>Filters</h2>
          {activeFilterCount > 0 && <span className={filterStyles.count}>{activeFilterCount}</span>}
        </div>
        <div className={filterStyles.actions}>
          <button type="button" onClick={onReset} title="Clear all filters" aria-label="Clear all filters">
            <RotateCcw size={14} />
          </button>
          {compact && onCompare ? <button type="button" onClick={onCompare} title="Compare flats" aria-label="Compare flats" data-preserve-flat-selection="true">
            <Building2 size={16} aria-hidden="true" />
          </button> : null}
          <button type="button" onClick={() => setIsOpen((open) => !open)}
            aria-label={isOpen ? "Collapse filters" : "Expand filters"}
            aria-expanded={isOpen} aria-controls={controlsId}>
            {isOpen ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
          </button>
          {onClosePanel && <button type="button" onClick={onClosePanel} aria-label="Close master plan panel">
            <X size={16} />
          </button>}
        </div>
      </header>
      {isOpen && (
        <div id={controlsId} className={filterStyles.controls}>
          <label className={filterStyles.search}>
            <Search size={15} aria-hidden />
            <input value={search}
              onChange={(event) => onSearchChange(event.target.value.replace(/\D+/g, ""))}
              inputMode="numeric" pattern="[0-9]*" enterKeyHint="search" autoComplete="off"
              aria-label="Search unit number" placeholder="Search unit number" />
          </label>
          <FilterBlock label="Bedrooms">
            <FilterPillGroup label="Bedrooms" options={filterOptions.bedrooms} value={bhk} onChange={onBhkChange}
              getLabel={(item) => item === "All" ? "All" : `${item} BHK`} />
          </FilterBlock>
          <div className={filterStyles.filterColumns}>
            <FilterBlock label="Floor">
              <FilterDropdown label="Floor" value={floor} options={floorOptions} onChange={onFloorChange} />
            </FilterBlock>
            <FilterBlock label="Facing">
              <FilterDropdown label="Facing" value={facing ?? ""} placeholder="Any direction"
                options={filterOptions.facings.map((value) => ({ value, label: value === "All" ? "All directions" : value }))}
                onChange={(value) => onFacingChange(facingOptions.find((option) => option === value) ?? null)} />
            </FilterBlock>
          </div>
          <FilterBlock label="Availability">
            <FilterPillGroup label="Availability" options={filterOptions.statuses} value={status} onChange={onStatusChange} />
          </FilterBlock>
          <details className={filterStyles.moreFilters}>
            <summary>
              <span>More filters</span>
              {isAreaFiltered && <span className={filterStyles.areaApplied}>Area set</span>}
              <ChevronDown size={13} aria-hidden />
            </summary>
            <div className={filterStyles.advancedControls}>
              <FilterBlock label={`Area · ${formatAreaSqft(minArea)} – ${formatAreaSqft(maxArea)} sqft`}>
                <AreaRangeSlider bounds={areaBounds} value={{ min: minArea, max: maxArea }}
                  onChange={onAreaRangeChange} />
              </FilterBlock>
            </div>
          </details>
        </div>
      )}
    </section>
  );
}

function MasterPlanResultsCard({
  filteredApartments,
  hasUnitSelection,
  isInventoryLoading,
  inventoryError,
  onApartmentSelect,
  selectedApartmentId,
  compact = false,
  compactDesktop = false,
}: {
  filteredApartments: InventoryApartment[];
  hasUnitSelection: boolean;
  isInventoryLoading: boolean;
  inventoryError: string | null;
  onApartmentSelect: (apartment: InventoryApartment) => void;
  selectedApartmentId: string | null;
  compact?: boolean;
  compactDesktop?: boolean;
}) {
  const scrollableId = useId();
  const paginationKey = useMemo(
    () => filteredApartments.map((apartment) => apartment.id).join("|"),
    [filteredApartments],
  );
  const [pagination, setPagination] = useState({
    key: "",
    visibleCount: MATCHING_FLATS_PAGE_SIZE,
  });
  const visibleCount =
    pagination.key === paginationKey
      ? pagination.visibleCount
      : MATCHING_FLATS_PAGE_SIZE;
  const visibleApartments = useMemo(
    () => filteredApartments.slice(0, visibleCount),
    [filteredApartments, visibleCount],
  );
  const hasMoreApartments = visibleCount < filteredApartments.length;

  const loadMoreApartments = useCallback(() => {
    setPagination((current) => {
      const currentVisibleCount =
        current.key === paginationKey
          ? current.visibleCount
          : MATCHING_FLATS_PAGE_SIZE;

      return {
        key: paginationKey,
        visibleCount: Math.min(
          currentVisibleCount + MATCHING_FLATS_PAGE_SIZE,
          filteredApartments.length,
        ),
      };
    });
  }, [filteredApartments.length, paginationKey]);

  return (
    <section className={filterStyles.results} aria-label="Matching flats"
      data-compact={compact} data-laptop={compactDesktop}>
      <SculptedFilterGlass />
      <div className={filterStyles.resultsContent} data-results-content>
      <header className={filterStyles.resultsHeader}>
        <h3>Matching flats</h3>
        <span aria-live="polite">
          {hasUnitSelection ? `${filteredApartments.length} ${filteredApartments.length === 1 ? "unit" : "units"}` : "Select preference"}
        </span>
      </header>
      <div className={filterStyles.resultsScroll} id={scrollableId} data-scroll-area="results">
        {isInventoryLoading ? (
          <div className={filterStyles.emptyState} role="status">
            <p>Loading flats</p><span>Pulling the latest residence inventory.</span>
          </div>
        ) : inventoryError ? (
          <div className={filterStyles.emptyState} role="alert">
            <p>Inventory could not be loaded</p><span>{inventoryError}</span>
          </div>
        ) : filteredApartments.length > 0 ? (
          <InfiniteScroll dataLength={visibleApartments.length} next={loadMoreApartments}
            hasMore={hasMoreApartments} scrollableTarget={scrollableId}
            loader={<MatchingFlatsInlineLoader compact={compact} />}
            className={filterStyles.unitList} style={{ overflow: "visible" }}>
            {visibleApartments.map((apartment) => (
              <button type="button" key={apartment.id} className={filterStyles.unitCard}
                data-selected={apartment.id === selectedApartmentId}
                aria-label={`View ${apartment.title}, ${apartment.bhk} BHK, ${apartment.status ?? "Availability unconfirmed"}`}
                onClick={() => onApartmentSelect(apartment)}>
                <span className={filterStyles.unitInfo}>
                  <span className={filterStyles.unitHeading}>
                    <strong>{apartment.title}</strong>
                    <span className={filterStyles.unitStatus} data-status={apartment.status ?? "Unconfirmed"}>
                      {apartment.status ?? "Unconfirmed"}
                    </span>
                  </span>
                  <span className={filterStyles.unitMeta}>
                    <span><BedDouble aria-hidden />{apartment.bhk} BHK</span>
                    <span><MapPin aria-hidden />{apartment.facing}</span>
                    <span><Building2 aria-hidden />Floor {apartment.floorLabel}</span>
                  </span>
                </span>
                <span className={filterStyles.unitArea}>
                  <strong>{apartment.areaSqft.toLocaleString("en-US", { maximumFractionDigits: 2 })}</strong>
                  <span>sqft</span>
                </span>
              </button>
            ))}
          </InfiniteScroll>
        ) : (
          <div className={filterStyles.emptyState}>
            <p>{hasUnitSelection ? "No flats found" : "Choose a preference"}</p>
            <span>{hasUnitSelection ? "Try changing the filters." : "Select All or choose an option to view flats."}</span>
          </div>
        )}
      </div>
      </div>
    </section>
  );
}

function AreaRangeSlider({
  bounds,
  value,
  onChange,
}: {
  bounds: AreaRange;
  value: AreaRange;
  onChange: (range: AreaRange) => void;
}) {
  const totalRange = Math.max(bounds.max - bounds.min, AREA_RANGE_STEP);
  const minPosition = ((value.min - bounds.min) / totalRange) * 100;
  const maxPosition = ((value.max - bounds.min) / totalRange) * 100;
  const normalizeValue = (nextValue: number) =>
    Math.round(nextValue / AREA_RANGE_STEP) * AREA_RANGE_STEP;

  return (
    <div>
      <div className={filterStyles.range}>
        <div className={filterStyles.rangeTrack} />
        <div
          className={filterStyles.rangeFill}
          style={{
            left: `${Math.max(0, Math.min(100, minPosition))}%`,
            width: `${Math.max(0, Math.min(100, maxPosition - minPosition))}%`,
          }}
        />
        <input
          type="range"
          min={bounds.min}
          max={bounds.max}
          step={AREA_RANGE_STEP}
          value={value.min}
          onChange={(event) =>
            onChange({
              min: Math.min(
                normalizeValue(Number(event.target.value)),
                value.max,
              ),
              max: value.max,
            })
          }
          aria-label="Minimum flat area"
          aria-valuetext={`${formatAreaSqft(value.min)} square feet`}
          className={filterStyles.rangeInput}
          style={{ zIndex: value.min >= value.max - totalRange * 0.08 ? 4 : 3 }}
        />
        <input
          type="range"
          min={bounds.min}
          max={bounds.max}
          step={AREA_RANGE_STEP}
          value={value.max}
          onChange={(event) =>
            onChange({
              min: value.min,
              max: Math.max(
                normalizeValue(Number(event.target.value)),
                value.min,
              ),
            })
          }
          aria-label="Maximum flat area"
          aria-valuetext={`${formatAreaSqft(value.max)} square feet`}
          className={filterStyles.rangeInput}
          style={{ zIndex: 3 }}
        />
      </div>

      <div
        className={filterStyles.rangeLabels}
      >
        <span>{formatAreaSqft(bounds.min)} sqft</span>
        <span>{formatAreaSqft(bounds.max)} sqft</span>
      </div>
    </div>
  );
}

function MatchingFlatsInlineLoader({ compact = false }: { compact?: boolean }) {
  return (
    <div
      className={`flex items-center justify-center gap-2 text-xs font-medium text-zinc-500 dark:text-zinc-400 ${
        compact ? "py-3" : "py-4"
      }`}
    >
      <span className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-zinc-300 border-t-zinc-700 dark:border-white/20 dark:border-t-white" />
      Loading more flats
    </div>
  );
}

function FilterPillGroup<T extends string>({
  label, options, value, onChange, getLabel = (item) => item,
}: {
  label: string;
  options: readonly T[];
  value: T | null;
  onChange: (value: T) => void;
  getLabel?: (value: T) => string;
}) {
  const name = useId();
  return (
    <fieldset className={filterStyles.switcher}
      style={{ "--option-count": options.length } as CSSProperties}>
      <legend className={filterStyles.srOnly}>{label}</legend>
      {options.map((item) => (
        <label key={item} className={filterStyles.option} data-active={value === item}>
          <input className={filterStyles.srOnly} type="radio" name={name} value={item}
            checked={value === item} onChange={() => onChange(item)} />
          <span>{getLabel(item)}</span>
        </label>
      ))}
    </fieldset>
  );
}

function FilterDropdown({ label, value, options, onChange, placeholder }: {
  label: string;
  value: string;
  options: FloorFilterOption[];
  onChange: (value: string) => void;
  placeholder?: string;
}) {
  return (
    <div className={filterStyles.dropdown} data-active={value !== "" && value !== "All"}>
      <select aria-label={label} value={value} onChange={(event) => onChange(event.target.value)}>
        {placeholder && <option value="" disabled>{placeholder}</option>}
        {options.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
      </select>
      <ChevronDown size={13} aria-hidden />
    </div>
  );
}

function FilterBlock({ label, children }: { label: string; children: React.ReactNode }) {
  return <div className={filterStyles.block}><p>{label}</p>{children}</div>;
}
