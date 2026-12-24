"use client";

import { isCompactLayoutWidth } from "@/lib/responsive-layout";
import MapDiscoveryPanel, { MapCategoryGrid, MapDistanceFilter, MapPlaceList } from "./MapDiscoveryPanel";
import mapUi from "./MapDiscoveryPanel.module.css";
import { DEFAULT_DISCOVERY_FILTERS, matchesDiscoveryFilters, poiReviewsById, type DiscoveryFilters } from "@/lib/poi-discovery";

import { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { cormorantGaramondFont as displaySerif } from "@/lib/fonts";
import poidata from "@/data/poi.json";
import mappedPois from "@/data/aira-osm-pois.json";
import mapLocation from "@/data/map-location.json";
import { Map as MapView,
  MapMarker,
  MarkerContent,
  MarkerTooltip,
  MapClusterLayer,
  useMap,
  MapRoute,
  type MapRef,
} from "@/components/ui/map";
import {
  BriefcaseBusiness,
  Cross,
  Loader2,
  ChevronDown,
  ChevronUp,
  School,
  Store,
  Trees,
  BusFront,
  Landmark,
  X,
  LocateFixed,
  Clock3,
  Star,
  Navigation,
  Trophy,
  Heart,
  ListFilter,
  MapPin,
  Layers3,
  Utensils,
  BedDouble,
  Building2,
  Church,
} from "lucide-react";

const MAP_STYLE = "https://tiles.openfreemap.org/styles/bright";
const CARTO_MAP_STYLE = "https://basemaps.cartocdn.com/gl/positron-gl-style/style.json";

type RouteData = {
  id: number;
  name: string;
  coordinates: [number, number][];
  duration: number;
  distance: number;
};

type UserLocation = {
  longitude: number;
  latitude: number;
  accuracy?: number;
};

type PoiCategory =
  | "park"
  | "mall"
  | "bus_stop"
  | "school"
  | "hospital"
  | "landmark"
  | "sports"
  | "IT Company"
  | "dining"
  | "hotel"
  | "services"
  | "worship";

export type Poi = {
  id: number;
  name: string;
  category: PoiCategory;
  lng: number;
  lat: number;
  distanceLabel: string;
  timeLabel: string;
  rating?: number;
  reviewCount?: number;
  reviewSource?: string;
  featured?: boolean;
  images?: string[];
  image?: string;
  imageCredit?: string;
  imageSource?: string;
  imageLicenseUrl?: string;
  distanceKind?: "straight-line";
  distanceMeters?: number;
  source?: string;
  subtype?: string;
  access?: string;
};

type ClusterPoiProperties = {
  poiId: number;
  name: string;
  category: PoiCategory;
};

type SortMode = "popularity" | "nearest" | "rating";
type MapDisplayMode = "normal" | "carto" | "3d";

const centerPlace = mapLocation;
const DEFAULT_MAP_CAMERA = {
  center: [centerPlace.lng, centerPlace.lat] as [number, number],
  zoom: 16.8,
  pitch: 55,
  bearing: 0,
};

const pois: Poi[] = ([...poidata, ...mappedPois] as Poi[]).map(poi => {
  const review = poiReviewsById.get(poi.id);
  return review ? { ...poi, rating: review.rating, reviewCount: review.reviewCount, reviewSource: review.sourceUrl } : poi;
});
const CATEGORY_ORDER: PoiCategory[] = [
  "park",
  "mall",
  "bus_stop",
  "school",
  "hospital",
  "landmark",
  "sports",
  "IT Company",
  "dining", "hotel", "services", "worship",
];
const DEFAULT_SELECTED_CATEGORIES = CATEGORY_ORDER;
const ROUTE_CACHE_KEY = `aira-poi-routes-v2:${centerPlace.lat},${centerPlace.lng}`;
const ROUTE_REQUEST_TIMEOUT = 12000;
// Group the area overview, but reveal individual places before street-level zoom.
const POI_CLUSTER_MAX_ZOOM = 15;
const POI_CLUSTER_SWITCH_ZOOM = 15.5;
const POI_CLUSTER_RADIUS = 60;
const POI_CLUSTER_COLORS: [string, string, string] = ["#7a8f5a", "#5d7445", "#455933"];
const POI_CLUSTER_THRESHOLDS: [number, number] = [12, 28];
const MAP_PROJECTION = { type: "mercator" } as const;
const ROUTE_ANIMATION_DURATION = 2600;
const ROUTE_ANIMATION_WINDOW_SIZE = 30;
const PREMIUM_OLIVE_BUTTON =
  "bg-[radial-gradient(circle_at_32%_25%,#69895e_0%,#45603c_58%,#2a452d_100%)]";
const FLOATING_BUTTON =
  "inline-flex items-center justify-center rounded-full border border-[rgba(75,95,60,0.14)] bg-[rgba(251,249,243,0.94)] text-[#304638] shadow-[0_8px_30px_rgba(41,52,35,0.08),0_2px_8px_rgba(41,52,35,0.04)] backdrop-blur-xl transition hover:bg-white";
const OVERLAY_TRANSITION =
  "transition duration-200 ease-out data-[state=closed]:translate-y-2 data-[state=closed]:scale-[0.98] data-[state=closed]:opacity-0 data-[state=open]:translate-y-0 data-[state=open]:scale-100 data-[state=open]:opacity-100";

type IdleWindow = Window &
  typeof globalThis & {
    cancelIdleCallback?: (handle: number) => void;
    requestIdleCallback?: (
      callback: IdleRequestCallback,
      options?: IdleRequestOptions,
    ) => number;
  };

function formatDuration(seconds: number) {
  const mins = Math.round(seconds / 60);
  if (mins < 60) return `${mins} min`;
  const hours = Math.floor(mins / 60);
  const remaining = mins % 60;
  return `${hours}h ${remaining}m`;
}

function getAnimatedSegment(
  coordinates: [number, number][] | undefined,
  progress: number,
  windowSize = 30,
) {
  if (!coordinates || coordinates.length === 0) return [];

  if (coordinates.length <= 2) return coordinates;

  const maxIndex = coordinates.length - 1;
  const headIndex = Math.max(1, Math.floor(progress * maxIndex));
  const startIndex = Math.max(0, headIndex - windowSize);

  return coordinates.slice(startIndex, headIndex + 1);
}

function formatDistance(meters: number) {
  if (meters < 1000) return `${Math.round(meters)} m`;
  return `${(meters / 1000).toFixed(1)} km`;
}


function parseDistanceLabel(label: string) {
  const normalized = label.toLowerCase();
  const kmMatch = normalized.match(/([\d.]+)\s*km/);
  if (kmMatch) {
    return Number.parseFloat(kmMatch[1]) * 1000;
  }

  const meterMatch = normalized.match(/([\d.]+)\s*m/);
  if (meterMatch) {
    return Number.parseFloat(meterMatch[1]);
  }

  return 0;
}

function buildCurvedRouteCoordinates(
  start: { lng: number; lat: number },
  end: { lng: number; lat: number },
): [number, number][] {
  const deltaLng = end.lng - start.lng;
  const deltaLat = end.lat - start.lat;
  const offsetLng = -deltaLat * 0.12;
  const offsetLat = deltaLng * 0.12;

  return [
    [start.lng, start.lat],
    [
      start.lng + deltaLng * 0.28 + offsetLng * 0.35,
      start.lat + deltaLat * 0.28 + offsetLat * 0.35,
    ],
    [
      start.lng + deltaLng * 0.56 + offsetLng * 0.12,
      start.lat + deltaLat * 0.56 + offsetLat * 0.12,
    ],
    [
      start.lng + deltaLng * 0.82 - offsetLng * 0.08,
      start.lat + deltaLat * 0.82 - offsetLat * 0.08,
    ],
    [end.lng, end.lat],
  ];
}


function buildUserFallbackRoute(location: UserLocation): RouteData {
  return {
    id: -1,
    name: "Your Route to Trifecta Veranza",
    coordinates: buildCurvedRouteCoordinates(
      { lng: location.longitude, lat: location.latitude },
      { lng: centerPlace.lng, lat: centerPlace.lat },
    ),
    duration: 0,
    distance: 0,
  };
}

function buildAccuracyPolygon(
  longitude: number,
  latitude: number,
  radiusMeters: number,
  points = 48,
): [number, number][] {
  const latitudeCos = Math.max(
    Math.cos((latitude * Math.PI) / 180),
    0.00001,
  );

  const coordinates: [number, number][] = [];

  for (let index = 0; index <= points; index += 1) {
    const angle = (index / points) * Math.PI * 2;
    const lngOffset =
      ((radiusMeters * Math.cos(angle)) / (111320 * latitudeCos));
    const latOffset = (radiusMeters * Math.sin(angle)) / 111320;

    coordinates.push([longitude + lngOffset, latitude + latOffset]);
  }

  return coordinates;
}

function isLngLatCoordinate(value: unknown): value is [number, number] {
  return (
    Array.isArray(value) &&
    value.length >= 2 &&
    typeof value[0] === "number" &&
    typeof value[1] === "number" &&
    Number.isFinite(value[0]) &&
    Number.isFinite(value[1])
  );
}

function parseRouteCoordinates(value: unknown): [number, number][] | null {
  if (!Array.isArray(value)) {
    return null;
  }

  const coordinates = value.map((coordinate) => {
    if (!isLngLatCoordinate(coordinate)) {
      return null;
    }

    return [coordinate[0], coordinate[1]] as [number, number];
  });

  return coordinates.every(Boolean) ? (coordinates as [number, number][]) : null;
}


function waitForIdle(signal: AbortSignal, timeout = 700) {
  if (signal.aborted) {
    return Promise.reject(new DOMException("Aborted", "AbortError"));
  }

  return new Promise<void>((resolve, reject) => {
    const hostWindow =
      typeof window === "undefined" ? null : (window as IdleWindow);
    let idleId: number | null = null;
    let timeoutId: ReturnType<typeof globalThis.setTimeout> | null = null;

    const cleanup = () => {
      signal.removeEventListener("abort", abort);
      if (idleId !== null) {
        hostWindow?.cancelIdleCallback?.(idleId);
      }
      if (timeoutId !== null) {
        globalThis.clearTimeout(timeoutId);
      }
    };
    const finish = () => {
      cleanup();
      resolve();
    };
    const abort = () => {
      cleanup();
      reject(new DOMException("Aborted", "AbortError"));
    };

    signal.addEventListener("abort", abort, { once: true });

    if (hostWindow && typeof hostWindow.requestIdleCallback === "function") {
      idleId = hostWindow.requestIdleCallback(finish, { timeout });
      return;
    }

    timeoutId = globalThis.setTimeout(finish, 0);
  });
}

async function fetchRouteBetweenPoints({
  from,
  to,
  id,
  name,
  timeout = 12000,
  signal,
}: {
  from: { lng: number; lat: number };
  to: { lng: number; lat: number };
  id: number;
  name: string;
  timeout?: number;
  signal?: AbortSignal;
}): Promise<RouteData | null> {
  const controller = new AbortController();
  const timeoutId = globalThis.setTimeout(() => controller.abort(), timeout);
  const abortFromCaller = () => controller.abort();

  if (signal?.aborted) {
    controller.abort();
  } else {
    signal?.addEventListener("abort", abortFromCaller, { once: true });
  }

  try {
    const response = await fetch(
      `https://router.project-osrm.org/route/v1/driving/${from.lng},${from.lat};${to.lng},${to.lat}?overview=full&geometries=geojson`,
      {
        signal: controller.signal,
      },
    );

    if (!response.ok) {
      console.warn("Route fetch failed:", name, response.status);
      return null;
    }

    const data = await response.json();
    const route = data?.routes?.[0];
    const coordinates = parseRouteCoordinates(route?.geometry?.coordinates);

    if (!coordinates) {
      console.warn("Invalid route:", name);
      return null;
    }

    return {
      id,
      name,
      coordinates,
      duration:
        typeof route.duration === "number" && Number.isFinite(route.duration)
          ? route.duration
          : 0,
      distance:
        typeof route.distance === "number" && Number.isFinite(route.distance)
          ? route.distance
          : 0,
    };
  } catch (err) {
    if ((err as Error)?.name !== "AbortError") {
      console.warn("Route fetch error:", name, err);
    }
    return null;
  } finally {
    signal?.removeEventListener("abort", abortFromCaller);
    globalThis.clearTimeout(timeoutId);
  }
}

function upsertRouteById(routes: RouteData[], nextRoute: RouteData) {
  const existingIndex = routes.findIndex((route) => route.id === nextRoute.id);

  if (existingIndex === -1) {
    return [...routes, nextRoute];
  }

  const nextRoutes = [...routes];
  nextRoutes[existingIndex] = nextRoute;
  return nextRoutes;
}

function getRouteCacheKey(poi: Poi) {
  return `${centerPlace.lng},${centerPlace.lat}:${poi.lng},${poi.lat}`;
}

function loadRouteCache() {
  try {
    if (typeof sessionStorage === "undefined") {
      return {} as Record<string, RouteData>;
    }

    const raw = sessionStorage.getItem(ROUTE_CACHE_KEY);
    if (!raw) return {} as Record<string, RouteData>;
    return JSON.parse(raw) as Record<string, RouteData>;
  } catch {
    return {} as Record<string, RouteData>;
  }
}

function saveRouteCache(cache: Record<string, RouteData>) {
  try {
    if (typeof sessionStorage === "undefined") {
      return;
    }

    sessionStorage.setItem(ROUTE_CACHE_KEY, JSON.stringify(cache));
  } catch {
    // ignore storage failures
  }
}

async function loadRouteCacheDuringIdle(signal: AbortSignal) {
  await waitForIdle(signal);
  if (signal.aborted) {
    return {} as Record<string, RouteData>;
  }

  return loadRouteCache();
}

const categoryMeta: Record<
  PoiCategory,
  {
    label: string;
    color: string;
    glow: string;
    panelClass: string;
    pinColor: string;
    routeColor: string;
    icon: React.ComponentType<{ className?: string }>;
    badgeBg: string;
    badgeRing: string;
    badgeIcon: string;
    markerBg: string;
  }
> = {
  park: {
    markerBg: "bg-emerald-700",
    label: "Parks",
    color: "text-emerald-600",
    glow: "bg-emerald-400/20",
    panelClass: "border-emerald-300/70 bg-emerald-50/85",
    pinColor: "text-emerald-600",
    routeColor: "#10b981",
    icon: Trees,
    badgeBg: "bg-emerald-500",
    badgeRing: "ring-emerald-200/80",
    badgeIcon: "text-white",
  },
  mall: {
    markerBg: "bg-fuchsia-700",
    label: "Shopping",
    color: "text-fuchsia-600",
    glow: "bg-fuchsia-400/20",
    panelClass: "border-fuchsia-300/70 bg-fuchsia-50/85",
    pinColor: "text-fuchsia-600",
    routeColor: "#d946ef",
    icon: Store,
    badgeBg: "bg-fuchsia-500",
    badgeRing: "ring-fuchsia-200/80",
    badgeIcon: "text-white",
  },
  bus_stop: {
    markerBg: "bg-amber-700",
    label: "Transit",
    color: "text-amber-600",
    glow: "bg-amber-400/20",
    panelClass: "border-amber-300/70 bg-amber-50/85",
    pinColor: "text-amber-600",
    routeColor: "#f59e0b",
    icon: BusFront,
    badgeBg: "bg-amber-500",
    badgeRing: "ring-amber-200/80",
    badgeIcon: "text-white",
  },
  school: {
    markerBg: "bg-sky-700",
    label: "Education",
    color: "text-sky-600",
    glow: "bg-sky-400/20",
    panelClass: "border-sky-300/70 bg-sky-50/85",
    pinColor: "text-sky-600",
    routeColor: "#0ea5e9",
    icon: School,
    badgeBg: "bg-sky-500",
    badgeRing: "ring-sky-200/80",
    badgeIcon: "text-white",
  },
  hospital: {
    markerBg: "bg-rose-700",
    label: "Healthcare",
    color: "text-rose-600",
    glow: "bg-rose-400/20",
    panelClass: "border-rose-300/70 bg-rose-50/85",
    pinColor: "text-rose-600",
    routeColor: "#f43f5e",
    icon: Cross,
    badgeBg: "bg-rose-500",
    badgeRing: "ring-rose-200/80",
    badgeIcon: "text-white",
  },
  landmark: {
    markerBg: "bg-violet-700",
    label: "Landmarks",
    color: "text-violet-600",
    glow: "bg-violet-400/20",
    panelClass: "border-violet-300/70 bg-violet-50/85",
    pinColor: "text-violet-600",
    routeColor: "#8b5cf6",
    icon: Landmark,
    badgeBg: "bg-violet-500",
    badgeRing: "ring-violet-200/80",
    badgeIcon: "text-white",
  },
  sports: {
    markerBg: "bg-[#183153]",
    label: "Sports",
    color: "text-amber-700",
    glow: "bg-amber-400/20",
    panelClass: "border-amber-300/70 bg-amber-50/85",
    pinColor: "text-amber-700",
    routeColor: "#d97706",
    icon: Trophy,
    badgeBg: "bg-amber-600",
    badgeRing: "ring-amber-200/80",
    badgeIcon: "text-white",
  },
  "IT Company": {
    markerBg: "bg-teal-700",
    label: "Business",
    color: "text-emerald-700",
    glow: "bg-emerald-500/20",
    panelClass: "border-emerald-300/70 bg-emerald-50/85",
    pinColor: "text-emerald-700",
    routeColor: "#059669",
    icon: BriefcaseBusiness,
    badgeBg: "bg-teal-600",
    badgeRing: "ring-teal-200/80",
    badgeIcon: "text-white",
  },
  dining: {
    label: "Dining", icon: Utensils, markerBg: "bg-orange-700", color: "text-orange-600",
    glow: "bg-orange-400/20", panelClass: "border-orange-300/70 bg-orange-50/85", pinColor: "text-orange-600",
    routeColor: "#c26832", badgeBg: "bg-orange-600", badgeRing: "ring-orange-200/80", badgeIcon: "text-white",
  },
  hotel: {
    label: "Stays", icon: BedDouble, markerBg: "bg-indigo-700", color: "text-indigo-600",
    glow: "bg-indigo-400/20", panelClass: "border-indigo-300/70 bg-indigo-50/85", pinColor: "text-indigo-600",
    routeColor: "#6366f1", badgeBg: "bg-indigo-600", badgeRing: "ring-indigo-200/80", badgeIcon: "text-white",
  },
  services: {
    label: "Services", icon: Building2, markerBg: "bg-slate-700", color: "text-slate-600",
    glow: "bg-slate-400/20", panelClass: "border-slate-300/70 bg-slate-50/85", pinColor: "text-slate-600",
    routeColor: "#64748b", badgeBg: "bg-slate-600", badgeRing: "ring-slate-200/80", badgeIcon: "text-white",
  },
  worship: {
    label: "Worship", icon: Church, markerBg: "bg-amber-700", color: "text-amber-600",
    glow: "bg-amber-400/20", panelClass: "border-amber-300/70 bg-amber-50/85", pinColor: "text-amber-600",
    routeColor: "#b45309", badgeBg: "bg-amber-600", badgeRing: "ring-amber-200/80", badgeIcon: "text-white",
  },
};

const PoiMarker = memo(function PoiMarker({
  poi,
  isSelected,
  onMarkerClick,
}: {
  poi: Poi;
  isSelected: boolean;
  onMarkerClick: (poi: Poi) => void;
}) {
  const meta = categoryMeta[poi.category];
  const Icon = meta.icon;

  return (
    <MapMarker longitude={poi.lng} latitude={poi.lat}>
      <MarkerContent>
        <button
          type="button"
          onClick={() => onMarkerClick(poi)}
          className="group relative flex items-center justify-center"
          aria-label={poi.name}
          data-poi-category={poi.category}
          aria-pressed={isSelected}
        >
          <span
            className={`relative flex items-center justify-center rounded-full border shadow-[0_8px_18px_rgba(47,73,50,0.18)] transition ${meta.markerBg} ${
              isSelected
                ? "h-9 w-9 border-[rgba(229,219,190,0.9)]"
                : "h-8 w-8 border-[rgba(229,219,190,0.82)]"
            }`}
          >
            <Icon className="size-4 text-white" />
          </span>
        </button>
      </MarkerContent>
      <MarkerTooltip
        offset={10}
        className={`rounded-full border border-[#e4d8b7] bg-[#fffaf0] px-3 py-1 text-[0.68rem] font-semibold text-[#31482d] shadow-[0_10px_24px_rgba(43,52,37,0.12)] ${isSelected ? "opacity-100" : ""}`}
      >
        {poi.name}
      </MarkerTooltip>
    </MapMarker>
  );
});

function useAnimatedRouteProgress(active: boolean) {
  const [progress, setProgress] = useState(0);

  useEffect(() => {
    if (!active) return;

    let frameId = 0;
    let start: number | null = null;
    let lastFrame = 0;
    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");

    const animate = (time: number) => {
      if (start === null) start = time;

      const elapsed = time - start;
      // Keep route animation local and capped; never animate a hidden tab.
      if (time - lastFrame >= 1000 / 30) {
        setProgress((elapsed % ROUTE_ANIMATION_DURATION) / ROUTE_ANIMATION_DURATION);
        lastFrame = time;
      }
      frameId = requestAnimationFrame(animate);
    };

    const syncPlayback = () => {
      cancelAnimationFrame(frameId);
      if (!document.hidden && !reducedMotion.matches) frameId = requestAnimationFrame(animate);
    };
    syncPlayback();
    document.addEventListener("visibilitychange", syncPlayback);
    reducedMotion.addEventListener("change", syncPlayback);

    return () => {
      cancelAnimationFrame(frameId);
      document.removeEventListener("visibilitychange", syncPlayback);
      reducedMotion.removeEventListener("change", syncPlayback);
    };
  }, [active]);

  return active ? progress : 0;
}

// A route tick must not re-render the page, sidebar, or every map marker.
const AnimatedRoute = memo(function AnimatedRoute({ id, route, color }: {
  id: string;
  route: RouteData;
  color: string;
}) {
  const progress = useAnimatedRouteProgress(route.coordinates.length > 1);
  const coordinates = useMemo(
    () => getAnimatedSegment(route.coordinates, progress, ROUTE_ANIMATION_WINDOW_SIZE),
    [route.coordinates, progress],
  );
  return coordinates.length > 1
    ? <MapRoute id={id} coordinates={coordinates} color={color} width={5} opacity={1} interactive={false} />
    : null;
});

function MapClickClearRoute({
  onClear,
  suppressRef,
}: {
  onClear: () => void;
  suppressRef: React.MutableRefObject<boolean>;
}) {
  const { map, isLoaded } = useMap();

  useEffect(() => {
    if (!map || !isLoaded) return;

    const handleMapClick = () => {
      if (suppressRef.current) {
        suppressRef.current = false;
        return;
      }

      onClear();
    };

    map.on("click", handleMapClick);

    return () => {
      map.off("click", handleMapClick);
    };
  }, [map, isLoaded, onClear, suppressRef]);

  return null;
}

function UserLocationAccuracyLayer({
  location,
}: {
  location: UserLocation;
}) {
  const { map, isLoaded } = useMap();
  const accuracyRadius = Math.max(location.accuracy ?? 0, 35);
  const polygon = useMemo(
    () => ({
      type: "Feature" as const,
      properties: {},
      geometry: {
        type: "Polygon" as const,
        coordinates: [
          buildAccuracyPolygon(
            location.longitude,
            location.latitude,
            accuracyRadius,
          ),
        ],
      },
    }),
    [accuracyRadius, location.latitude, location.longitude],
  );

  useEffect(() => {
    if (!isLoaded || !map) return;

    const sourceId = "user-location-accuracy-source";
    const fillLayerId = "user-location-accuracy-fill";
    const outlineLayerId = "user-location-accuracy-outline";

    if (!map.getSource(sourceId)) {
      map.addSource(sourceId, {
        type: "geojson",
        data: polygon,
      });
    }

    if (!map.getLayer(fillLayerId)) {
      map.addLayer({
        id: fillLayerId,
        type: "fill",
        source: sourceId,
        paint: {
          "fill-color": "#0f766e",
          "fill-opacity": 0.14,
        },
      });
    }

    if (!map.getLayer(outlineLayerId)) {
      map.addLayer({
        id: outlineLayerId,
        type: "line",
        source: sourceId,
        paint: {
          "line-color": "#0f766e",
          "line-width": 2,
          "line-opacity": 0.3,
        },
      });
    }

    return () => {
      try {
        if (map.getLayer(outlineLayerId)) map.removeLayer(outlineLayerId);
        if (map.getLayer(fillLayerId)) map.removeLayer(fillLayerId);
        if (map.getSource(sourceId)) map.removeSource(sourceId);
      } catch {
        // ignore map style teardown races
      }
    };
  }, [isLoaded, map, polygon]);

  useEffect(() => {
    if (!isLoaded || !map) return;

    const source = map.getSource(
      "user-location-accuracy-source",
    ) as { setData?: (data: unknown) => void } | null;

    source?.setData?.(polygon);
  }, [isLoaded, map, polygon]);

  return null;
}

function MapDisplayCamera({ mode }: { mode: MapDisplayMode }) {
  const { map, isLoaded } = useMap();
  useEffect(() => {
    if (!map || !isLoaded) return;
    const pitch = mode === "3d" ? DEFAULT_MAP_CAMERA.pitch : 0;
    const bearing = mode === "3d" ? DEFAULT_MAP_CAMERA.bearing : 0;
    if (map.getPitch() === pitch && map.getBearing() === bearing) return;
    map.easeTo({ pitch, bearing, duration: 900 });
  }, [map, isLoaded, mode]);
  return null;
}

function ThreeDBuildingsLayer({
  active,
}: {
  active: boolean;
}) {
  const { map, isLoaded } = useMap();

  useEffect(() => {
    if (!map || !isLoaded) return;

    const sourceId = "openfreemap-3d-buildings";
    const layerId = "openfreemap-3d-buildings-layer";

    const removeBuildings = () => {
      try {
        if (map.getLayer(layerId)) map.removeLayer(layerId);
        if (map.getSource(sourceId)) map.removeSource(sourceId);
      } catch {
        // ignore style teardown races
      }
    };

    if (!active) {
      removeBuildings();
      return;
    }

    const layers = map.getStyle().layers ?? [];
    const labelLayerId = layers.find(
      (layer) => layer.type === "symbol" && Boolean(layer.layout?.["text-field"]),
    )?.id;

    if (!map.getSource(sourceId)) {
      map.addSource(sourceId, {
        type: "vector",
        url: "https://tiles.openfreemap.org/planet",
      });
    }

    if (!map.getLayer(layerId)) {
      map.addLayer(
        {
          id: layerId,
          type: "fill-extrusion",
          source: sourceId,
          "source-layer": "building",
          minzoom: 15,
          filter: ["!=", ["get", "hide_3d"], true],
          paint: {
            "fill-extrusion-color": [
              "interpolate",
              ["linear"],
              ["get", "render_height"],
              0,
              "#d7d6cf",
              60,
              "#c9ccb8",
              160,
              "#b3b89e",
            ],
            "fill-extrusion-opacity": 0.92,
            "fill-extrusion-height": [
              "interpolate",
              ["linear"],
              ["zoom"],
              15,
              0,
              16,
              ["get", "render_height"],
            ],
            "fill-extrusion-base": [
              "interpolate",
              ["linear"],
              ["zoom"],
              15,
              0,
              16,
              ["coalesce", ["get", "render_min_height"], 0],
            ],
          },
        },
        labelLayerId,
      );
    }

    return () => {
      removeBuildings();
    };
  }, [active, isLoaded, map]);

  return null;
}

function getPoiImages(poi: Poi | null) {
  const images = poi?.images?.filter(Boolean) ?? [];

  if (images.length > 0) {
    return images;
  }

  return poi?.image ? [poi.image] : ["/images/poi/photo-unavailable.svg"];
}

function getPoiImage(poi: Poi | null) {
  return getPoiImages(poi)[0] ?? "/images/poi/photo-unavailable.svg";
}

function getDisplayRoute(route: RouteData | null | undefined, poi: Poi | null) {
  return {
    distance: route ? formatDistance(route.distance) : `${poi?.distanceLabel ?? "—"}${poi?.distanceKind === "straight-line" ? " direct" : ""}`,
    duration: route ? formatDuration(route.duration) : poi?.timeLabel ?? "Route on selection",
  };
}

function getPoiDistanceMeters(poi: Poi, route: RouteData | null | undefined) {
  return poi.distanceMeters ?? route?.distance ?? parseDistanceLabel(poi.distanceLabel);
}

function MetricPill({
  icon: Icon,
  children,
}: {
  icon: React.ComponentType<{ className?: string }>;
  children: React.ReactNode;
}) {
  return (
    <span className={`${mapUi.detailMetric} inline-flex h-7 items-center gap-1.5 rounded-full px-2.5 text-[0.68rem] font-medium sm:h-8 sm:gap-2 sm:px-3 sm:text-[0.78rem]`}>
      <Icon className="size-3 text-[#38583b] sm:size-3.5" />
      {children}
    </span>
  );
}

function PremiumSelect({
  value,
  onChange,
  options,
  icon: Icon,
  ariaLabel,
  className,
  selectClassName,
  iconClassName,
}: {
  value: string;
  onChange: (value: string) => void;
  options: Array<{ value: string; label: string }>;
  icon: React.ComponentType<{ className?: string }>;
  ariaLabel: string;
  className?: string;
  selectClassName?: string;
  iconClassName?: string;
}) {
  return (
    <div className={`relative ${className ?? ""}`}>
      <Icon
        className={`pointer-events-none absolute left-4 top-1/2 size-4 -translate-y-1/2 text-[#55684a] ${iconClassName ?? ""}`}
      />
      <select
        value={value}
        onChange={(event) => onChange(event.target.value)}
        aria-label={ariaLabel}
        style={{ colorScheme: "light" }}
        className={`h-11 w-full appearance-none rounded-full border border-[#e2d8c4] bg-[rgba(255,253,248,0.96)] pl-10 pr-10 text-sm font-medium text-[#304238] outline-none transition focus:border-[#cbbd8c] ${selectClassName ?? ""}`}
      >
        {options.map((option) => (
          <option
            key={option.value}
            value={option.value}
            style={{ backgroundColor: "#fffdf8", color: "#304238" }}
          >
            {option.label}
          </option>
        ))}
      </select>
      <ChevronDown
        className={`pointer-events-none absolute right-4 top-1/2 size-4 -translate-y-1/2 text-[#55684a] ${iconClassName ?? ""}`}
      />
    </div>
  );
}


export function CustomStyleExample() {
  const mapRef = useRef<MapRef>(null);
  const suppressNextMapClearRef = useRef(false);
  const userRouteRequestRef = useRef(0);
  const mountedRef = useRef(false);
  const userRouteAbortRef = useRef<AbortController | null>(null);
  const routeCacheRef = useRef<Record<string, RouteData>>({});
  const routeCacheWriteChainRef = useRef<Promise<void>>(Promise.resolve());

  const [routes, setRoutes] = useState<RouteData[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isUserRouteLoading, setIsUserRouteLoading] = useState(false);
  const [selectedPoiId, setSelectedPoiId] = useState<number | null>(null);
  const [activePoiImage, setActivePoiImage] = useState<{
    poiId: number;
    image: string;
  } | null>(null);
  const [routePoiId, setRoutePoiId] = useState<number | null>(null);
  const [userLocation, setUserLocation] = useState<UserLocation | null>(null);
  const [userRoute, setUserRoute] = useState<RouteData | null>(null);
  const [showClusters, setShowClusters] = useState(DEFAULT_MAP_CAMERA.zoom < POI_CLUSTER_SWITCH_ZOOM);
  const [viewportWidth, setViewportWidth] = useState(0);
  const [showFilters, setShowFilters] = useState(false);
  const [showPopular, setShowPopular] = useState(true);
  const [showPoiDetails, setShowPoiDetails] = useState(false);
  const [showDesktopSidebar, setShowDesktopSidebar] = useState(true);
  const [mobilePopularExpanded, setMobilePopularExpanded] = useState(false);

  const [selectedCategories, setSelectedCategories] = useState<PoiCategory[]>(
    DEFAULT_SELECTED_CATEGORIES,
  );
  const [sortMode, setSortMode] = useState<SortMode>("nearest");
  const [mapDisplayMode, setMapDisplayMode] = useState<MapDisplayMode>("3d");
  const [discoveryFilters, setDiscoveryFilters] = useState<DiscoveryFilters>(DEFAULT_DISCOVERY_FILTERS);
  const [routeError, setRouteError] = useState<string | null>(null);
  const [loadingPoiId, setLoadingPoiId] = useState<number | null>(null);
  const isTabletLayout = viewportWidth >= 768 && viewportWidth < 1280;
  const isCompactLayout = isCompactLayoutWidth(viewportWidth);
  const poiIndexes = useMemo(() => {
    const byCategory = new Map<PoiCategory, Poi[]>(
      CATEGORY_ORDER.map((category) => [
        category,
        pois.filter((poi) => poi.category === category),
      ]),
    );
    const clusterFeatureById = new Map<
      number,
      GeoJSON.Feature<GeoJSON.Point, ClusterPoiProperties>
    >(
      pois.map((poi) => [
        poi.id,
        {
          type: "Feature",
          properties: {
            poiId: poi.id,
            name: poi.name,
            category: poi.category,
          },
          geometry: {
            type: "Point",
            coordinates: [poi.lng, poi.lat],
          },
        },
      ]),
    );

    return {
      byCategory,
      clusterFeatureById,
    };
  }, []);
  const enqueueRouteCacheSave = useCallback((signal: AbortSignal) => {
    const snapshot = { ...routeCacheRef.current };

    routeCacheWriteChainRef.current = routeCacheWriteChainRef.current
      .catch(() => undefined)
      .then(async () => {
        await waitForIdle(signal, 1200);
        if (!signal.aborted) {
          saveRouteCache(snapshot);
        }
      })
      .catch(() => undefined);

    return routeCacheWriteChainRef.current;
  }, []);

  useEffect(() => {
    mountedRef.current = true;

    return () => {
      mountedRef.current = false;
      userRouteAbortRef.current?.abort();
      userRouteAbortRef.current = null;
    };
  }, []);

  useEffect(() => {
    const syncViewportWidth = () => {
      const nextWidth = window.innerWidth;
      setViewportWidth(nextWidth);

      if (isCompactLayoutWidth(nextWidth)) {
        setMobilePopularExpanded(false);
      } else {
        setShowFilters(false);
      }
    };

    syncViewportWidth();
    window.addEventListener("resize", syncViewportWidth);

    return () => {
      window.removeEventListener("resize", syncViewportWidth);
    };
  }, []);

  useEffect(() => {
    if (!isCompactLayout || !showFilters) return;

    const previousOverflow = document.body.style.overflow;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setShowFilters(false);
      }
    };

    document.body.style.overflow = "hidden";
    window.addEventListener("keydown", handleKeyDown);

    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [isCompactLayout, showFilters]);

  useEffect(() => {
    const controller = new AbortController();
    void loadRouteCacheDuringIdle(controller.signal).then((cache) => {
      if (controller.signal.aborted) return;
      routeCacheRef.current = { ...cache, ...routeCacheRef.current };
      setRoutes(Object.values(routeCacheRef.current));
      setIsLoading(false);
    });
    return () => controller.abort();
  }, []);

  useEffect(() => {
    const id = routePoiId ?? selectedPoiId;
    if (id === null) return;
    const poi = pois.find((item) => item.id === id);
    if (!poi) return;
    const cacheKey = getRouteCacheKey(poi);
    if (routeCacheRef.current[cacheKey]) return;
    const controller = new AbortController();
    void Promise.resolve().then(async () => {
      if (controller.signal.aborted) return null;
      setRouteError(null);
      setLoadingPoiId(id);
      return fetchRouteBetweenPoints({
      from: centerPlace, to: poi, id: poi.id, name: poi.name,
      timeout: ROUTE_REQUEST_TIMEOUT, signal: controller.signal,
      });
    }).then((result) => {
      if (controller.signal.aborted) return;
      setLoadingPoiId(null);
      if (!result) {
        setRouteError("Driving route unavailable. Try again later; direct distance is not a road route.");
        return;
      }
      routeCacheRef.current[cacheKey] = result;
      setRoutes((previous) => upsertRouteById(previous, result));
      void enqueueRouteCacheSave(controller.signal);
    });
    return () => controller.abort();
  }, [selectedPoiId, routePoiId, enqueueRouteCacheSave]);

  const routeLookup = useMemo(
    () => new Map(routes.map((route) => [route.id, route] as const)),
    [routes],
  );

  const filteredPois = useMemo(() => {
    return (
      selectedCategories.length === CATEGORY_ORDER.length
        ? pois
        : selectedCategories.flatMap(
            (category) => poiIndexes.byCategory.get(category) ?? [],
          )
    );
  }, [poiIndexes.byCategory, selectedCategories]);

  const discoveryCandidates = useMemo(() => filteredPois.map(poi => ({
    poi,
    name: poi.name,
    category: categoryMeta[poi.category].label,
    // Use the stored approximate distance so loading a route cannot move a slider bin.
    distanceKm: (poi.distanceMeters ?? parseDistanceLabel(poi.distanceLabel)) / 1000,
    rating: poi.rating,
    reviewCount: poi.reviewCount,
    hasPhoto: Boolean(poi.image || poi.images?.some(Boolean)),
  })), [filteredPois]);

  const discoveryDistances = useMemo(() => discoveryCandidates
    .filter(candidate => matchesDiscoveryFilters(candidate, discoveryFilters, false))
    .map(candidate => candidate.distanceKm), [discoveryCandidates, discoveryFilters]);

  const visiblePois = useMemo(() => {
    const nextPois = discoveryCandidates
      .filter(candidate => matchesDiscoveryFilters(candidate, discoveryFilters))
      .map(candidate => candidate.poi);

    nextPois.sort((left, right) => {
      if (sortMode === "nearest") {
        return (
          getPoiDistanceMeters(left, routeLookup.get(left.id)) -
          getPoiDistanceMeters(right, routeLookup.get(right.id))
        );
      }

      if (sortMode === "rating") {
        return (right.rating ?? 0) - (left.rating ?? 0) || (right.reviewCount ?? 0) - (left.reviewCount ?? 0) ||
          getPoiDistanceMeters(left, routeLookup.get(left.id)) - getPoiDistanceMeters(right, routeLookup.get(right.id));
      }

      return (right.reviewCount ?? 0) - (left.reviewCount ?? 0) ||
        getPoiDistanceMeters(left, routeLookup.get(left.id)) - getPoiDistanceMeters(right, routeLookup.get(right.id));
    });

    return nextPois;
  }, [discoveryCandidates, discoveryFilters, routeLookup, sortMode]);

  const clusterData = useMemo<
    GeoJSON.FeatureCollection<GeoJSON.Point, ClusterPoiProperties>
  >(
    () => ({
      type: "FeatureCollection",
      features: visiblePois
        .map((poi) => poiIndexes.clusterFeatureById.get(poi.id))
        .filter(
          (
            feature,
          ): feature is GeoJSON.Feature<
            GeoJSON.Point,
            ClusterPoiProperties
          > => Boolean(feature),
        ),
    }),
    [poiIndexes.clusterFeatureById, visiblePois],
  );
  const clearPoiSelection = useCallback(() => {
    setRouteError(null);
    setRoutePoiId(null);
    setSelectedPoiId(null);
  }, []);

  const toggleCategory = useCallback((category: PoiCategory) => {
    clearPoiSelection();
    setSelectedCategories((prev) =>
      prev.includes(category)
        ? prev.filter((item) => item !== category)
        : [...prev, category],
    );
  }, [clearPoiSelection]);

  const handlePoiMarkerClick = useCallback((poi: Poi) => {
    userRouteRequestRef.current += 1;
    userRouteAbortRef.current?.abort();
    setUserRoute(null);
    setIsUserRouteLoading(false);
    suppressNextMapClearRef.current = true;
    setRoutePoiId(null);
    setSelectedPoiId(poi.id);
    setShowPoiDetails(true);
    setShowDesktopSidebar(false);
    setShowFilters(false);
    setMobilePopularExpanded(false);

    mapRef.current?.flyTo?.({
      center: [poi.lng, poi.lat],
      zoom: 16.8,
      duration: 1200,
    });
  }, []);

  const handleFilteredPoiSelection = useCallback((poi: Poi) => {
    setShowFilters(false);
    handlePoiMarkerClick(poi);
  }, [handlePoiMarkerClick]);

  const resetFilters = useCallback(() => {
    userRouteRequestRef.current += 1;
    userRouteAbortRef.current?.abort();
    setSelectedPoiId(null);
    setRoutePoiId(null);
    setUserLocation(null);
    setUserRoute(null);
    setIsUserRouteLoading(false);
    setSelectedCategories(DEFAULT_SELECTED_CATEGORIES);
    setDiscoveryFilters(DEFAULT_DISCOVERY_FILTERS);
    setSortMode("nearest");
    setMapDisplayMode("3d");
    setShowFilters(false);
    setShowPopular(true);
    setShowPoiDetails(false);
    setShowDesktopSidebar(true);
    setMobilePopularExpanded(false);
    mapRef.current?.flyTo?.({
      ...DEFAULT_MAP_CAMERA,
      duration: 1200,
    });
  }, []);

  const clearActiveRoute = useCallback(() => {
    setRouteError(null);
    setRoutePoiId(null);
    setSelectedPoiId(null);
    setShowPoiDetails(false);
    setShowDesktopSidebar(true);
  }, []);

  const openDesktopSidebar = useCallback(() => {
    userRouteRequestRef.current += 1;
    userRouteAbortRef.current?.abort();
    setRoutePoiId(null);
    setSelectedPoiId(null);
    setUserRoute(null);
    setIsUserRouteLoading(false);
    setShowPoiDetails(false);
    setShowDesktopSidebar(true);
    setMapDisplayMode("3d");

    mapRef.current?.flyTo?.({
      ...DEFAULT_MAP_CAMERA,
      duration: 1200,
    });
  }, []);

  const hideCompactPoiDetails = useCallback(() => {
    setShowPoiDetails(false);

    // Keep the selected POI only while its route is active so closing the
    // compact card never removes the directions path.
    if (routePoiId === null) {
      setSelectedPoiId(null);
    }
  }, [routePoiId]);

  const handleViewRoute = useCallback((poi: Poi) => {
    userRouteRequestRef.current += 1;
    userRouteAbortRef.current?.abort();
    setUserRoute(null);
    setIsUserRouteLoading(false);
    suppressNextMapClearRef.current = true;
    setSelectedPoiId(poi.id);
    setRoutePoiId(poi.id);
    setShowPoiDetails(false);
    setShowDesktopSidebar(false);
    setShowFilters(false);
    setMobilePopularExpanded(false);

    mapRef.current?.flyTo?.({
      center: [poi.lng, poi.lat],
      zoom: 13.8,
      duration: 1200,
    });
  }, []);

  const handleClusterPointClick = useCallback(
    (
      feature: GeoJSON.Feature<GeoJSON.Point, ClusterPoiProperties>,
      coordinates: [number, number],
    ) => {
      const poiId = feature.properties?.poiId;
      if (typeof poiId !== "number") return;

      const poi = visiblePois.find((item) => item.id === poiId);
      if (!poi) return;

      userRouteRequestRef.current += 1;
      userRouteAbortRef.current?.abort();
      setUserRoute(null);
      setIsUserRouteLoading(false);
      suppressNextMapClearRef.current = true;
      setRoutePoiId(null);
      setSelectedPoiId(poi.id);
      setShowPoiDetails(true);
      setShowDesktopSidebar(false);
      setShowFilters(false);
      setMobilePopularExpanded(false);

      mapRef.current?.flyTo?.({
        center: coordinates,
        zoom: 16.2,
        duration: 1000,
      });
    },
    [visiblePois],
  );

  const handleUserLocate = useCallback(async (coords: UserLocation) => {
    const requestId = userRouteRequestRef.current + 1;
    userRouteRequestRef.current = requestId;
    userRouteAbortRef.current?.abort();
    const controller = new AbortController();
    userRouteAbortRef.current = controller;

    suppressNextMapClearRef.current = true;
    setSelectedPoiId(null);
    setRoutePoiId(null);
    setUserLocation(coords);

    const fallbackRoute = buildUserFallbackRoute(coords);
    setUserRoute(fallbackRoute);
    setIsUserRouteLoading(true);

    mapRef.current?.fitBounds(
      [
        [
          Math.min(coords.longitude, centerPlace.lng),
          Math.min(coords.latitude, centerPlace.lat),
        ],
        [
          Math.max(coords.longitude, centerPlace.lng),
          Math.max(coords.latitude, centerPlace.lat),
        ],
      ],
      {
        padding: {
          top: 120,
          right: 80,
          bottom: showFilters ? 420 : 140,
          left: 80,
        },
        duration: 1500,
      },
    );

    const fetchedRoute = await fetchRouteBetweenPoints({
      from: { lng: coords.longitude, lat: coords.latitude },
      to: { lng: centerPlace.lng, lat: centerPlace.lat },
      id: -1,
      name: "Your Route to Trifecta Veranza",
      timeout: ROUTE_REQUEST_TIMEOUT,
      signal: controller.signal,
    });

    if (
      controller.signal.aborted ||
      !mountedRef.current ||
      userRouteRequestRef.current !== requestId
    ) {
      return;
    }

    if (fetchedRoute) {
      setUserRoute(fetchedRoute);
    }

    setIsUserRouteLoading(false);
    if (userRouteAbortRef.current === controller) {
      userRouteAbortRef.current = null;
    }
  }, [showFilters]);

  
  const selectedPoi =
    visiblePois.find((poi) => poi.id === selectedPoiId) ??
    filteredPois.find((poi) => poi.id === selectedPoiId) ??
    pois.find((poi) => poi.id === selectedPoiId) ??
    null;

  const activeRoute = routePoiId !== null ? routeLookup.get(routePoiId) ?? null : null;

  const activeRouteColor = selectedPoi
    ? "#5d7a44"
    : "#5d7a44";
  const userRouteColor = "#4d6a3d";
  const selectedDisplayPoi = selectedPoi ?? visiblePois[0] ?? pois[0] ?? null;
  const desktopSidebarVisible = !isCompactLayout && showDesktopSidebar && !showPoiDetails;
  const activeMapStyle = mapDisplayMode === "carto" ? CARTO_MAP_STYLE : MAP_STYLE;
  const selectedPoiImages = getPoiImages(selectedDisplayPoi);
  const defaultSelectedPoiImage = selectedPoiImages[0] ?? "/images/poi/photo-unavailable.svg";
  const selectedMainImage =
    selectedDisplayPoi &&
    activePoiImage?.poiId === selectedDisplayPoi.id &&
    selectedPoiImages.includes(activePoiImage.image)
      ? activePoiImage.image
      : defaultSelectedPoiImage;
  const selectedMeta = selectedDisplayPoi
    ? categoryMeta[selectedDisplayPoi.category]
    : categoryMeta.park;
  const SelectedIcon = selectedMeta.icon;
  const selectedRouteMetrics = getDisplayRoute(
    selectedDisplayPoi ? routeLookup.get(selectedDisplayPoi.id) : null,
    selectedDisplayPoi,
  );
  // Keep the selected ordering within each group, with real photos shown first.
  const listedPois = useMemo(() => [...visiblePois].sort((left, right) =>
    Number(Boolean(right.image || right.images?.some(Boolean))) -
    Number(Boolean(left.image || left.images?.some(Boolean))),
  ), [visiblePois]);
  const placeRows = useMemo(() => listedPois.map(poi => ({
        id: poi.id, name: poi.name, category: categoryMeta[poi.category].label,
        image: getPoiImage(poi), hasPhoto: Boolean(poi.image || poi.images?.some(Boolean)),
        ...getDisplayRoute(routeLookup.get(poi.id), poi), rating: poi.rating,
        reviewCount: poi.reviewCount, reviewSource: poi.reviewSource,
      })), [listedPois, routeLookup]);
  const handlePlaceSelect = useCallback((id: number) => {
    const poi = listedPois.find(item => item.id === id);
    if (poi) handleFilteredPoiSelection(poi);
  }, [listedPois, handleFilteredPoiSelection]);
  const placeList = (
    <MapPlaceList
      rows={placeRows}
      selectedId={selectedPoiId}
      onSelect={handlePlaceSelect}
      emptyMessage={selectedCategories.length ? "No places match your current filters." : "Select a category to explore nearby places."}
    />
  );
  const extraImageCount = Math.max(selectedPoiImages.length - 3, 0);
  const sidePreviewImages = selectedPoiImages.slice(1, 3);
  const hasActiveFilters =
    selectedCategories.length !== CATEGORY_ORDER.length ||
    sortMode !== "nearest" ||
    mapDisplayMode !== "3d" || discoveryFilters.query.trim() !== "" ||
    discoveryFilters.distanceRange[0] !== DEFAULT_DISCOVERY_FILTERS.distanceRange[0] ||
    discoveryFilters.distanceRange[1] !== DEFAULT_DISCOVERY_FILTERS.distanceRange[1] ||
    discoveryFilters.minimumRating !== 0 || discoveryFilters.photosOnly || discoveryFilters.reviewedOnly;
  const desktopSidebarCategories = useMemo(
    () =>
      CATEGORY_ORDER.map((category) => ({
        id: category,
        label: categoryMeta[category].label,
        icon: categoryMeta[category].icon,
        active: selectedCategories.includes(category),
      })),
    [selectedCategories],
  );


  const handleViewportChange = useCallback((viewport: { zoom: number }) => {
    // Clustering only changes marker presentation. A fly-to can cross this
    // threshold while opening details or directions; keep that selection.
    // React only needs the presentation boundary, not every fractional zoom.
    setShowClusters(viewport.zoom < POI_CLUSTER_SWITCH_ZOOM);
  }, []);

  useEffect(() => {
    const resizeMap = () => {
      mapRef.current?.resize();
    };

    resizeMap();
    window.addEventListener("resize", resizeMap);

    const frameId = window.requestAnimationFrame(resizeMap);

    return () => {
      window.removeEventListener("resize", resizeMap);
      window.cancelAnimationFrame(frameId);
    };
  }, []);

  return (
    <main className={`${mapUi.page} relative h-[100dvh] w-full overflow-hidden bg-[#f3efe6] text-[#263b2b]`}>
      <div className="absolute inset-0">
        <MapView
          ref={mapRef}
          {...DEFAULT_MAP_CAMERA}
          theme="light"
          attributionControl={{
            compact: true,
            customAttribution: '<a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">Nearby places © OpenStreetMap contributors · ODbL</a>',
          }}
          projection={MAP_PROJECTION}
          pixelRatio={typeof window === "undefined" ? 1 : Math.min(window.devicePixelRatio || 1, 1.5)}
          canvasContextAttributes={{ antialias: false }}
          fadeDuration={0}
          className="h-full w-full"
          onViewportChange={handleViewportChange}
          styles={{ light: activeMapStyle, dark: activeMapStyle }}
        >
          <MapDisplayCamera mode={mapDisplayMode} />
          <ThreeDBuildingsLayer active={mapDisplayMode === "3d"} />
          <MapClickClearRoute onClear={clearActiveRoute} suppressRef={suppressNextMapClearRef} />
          {userLocation ? <UserLocationAccuracyLayer location={userLocation} /> : null}
          {userRoute ? (
            <>
              <MapRoute id="user-route-outline" coordinates={userRoute.coordinates} color="#ffffff" width={3} opacity={0.6} />
              <MapRoute id="user-route-base" coordinates={userRoute.coordinates} color={userRouteColor} width={6} opacity={0.18} />
            </>
          ) : null}
          {userRoute ? (
            <AnimatedRoute id="user-route-animated" route={userRoute} color={userRouteColor} />
          ) : null}
          {activeRoute ? (
            <>
              <MapRoute id="poi-route-outline" coordinates={activeRoute.coordinates} color="#ffffff" width={3} opacity={0.55} />
              <MapRoute id="poi-route-base" coordinates={activeRoute.coordinates} color={activeRouteColor} width={6} opacity={0.16} />
            </>
          ) : null}
          {activeRoute ? (
            <AnimatedRoute id="poi-route-animated" route={activeRoute} color={activeRouteColor} />
          ) : null}
          {showClusters ? (
            <MapClusterLayer<ClusterPoiProperties>
              data={clusterData}
              clusterRadius={POI_CLUSTER_RADIUS}
              clusterMaxZoom={POI_CLUSTER_MAX_ZOOM}
              clusterColors={POI_CLUSTER_COLORS}
              clusterThresholds={POI_CLUSTER_THRESHOLDS}
              pointColor="#5d7445"
              onPointClick={handleClusterPointClick}
            />
          ) : null}
          <MapMarker longitude={centerPlace.lng} latitude={centerPlace.lat}>
            <MarkerContent>
              <button
                type="button"
                onClick={clearActiveRoute}
                className="relative flex items-center justify-center"
                aria-label={centerPlace.name}
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src="/AIRA-by-Ranav-Bronze-Web.png"
                  alt={centerPlace.name}
                  className="h-16 w-16 object-contain"
                />
              </button>
            </MarkerContent>
          </MapMarker>
          {userLocation ? (
            <MapMarker longitude={userLocation.longitude} latitude={userLocation.latitude}>
              <MarkerContent>
                <div className="relative flex items-center justify-center">
                  <div className="absolute size-8 animate-ping rounded-full bg-[#315238]/20" />
                  <div className="relative size-4 rounded-full border-2 border-white bg-[#315238] shadow-[0_0_0_6px_rgba(49,82,56,0.18)]" />
                </div>
              </MarkerContent>
            </MapMarker>
          ) : null}
          {!showClusters
            ? visiblePois.map((poi) => (
                <PoiMarker
                  key={poi.id}
                  poi={poi}
                  isSelected={selectedPoiId === poi.id}
                  onMarkerClick={handlePoiMarkerClick}
                />
              ))
            : null}
        </MapView>

        <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_80%_86%,rgba(248,245,236,0.58)_0%,rgba(248,245,236,0.18)_24%,transparent_48%)]" />
      </div>

      <div className="pointer-events-none absolute inset-0 z-20">
        {isCompactLayout ? (
          <>
            {!showPoiDetails ? (
              <button
                type="button"
                onClick={() => {
                  setMobilePopularExpanded(false);
                  setShowFilters(true);
                }}
                className={`absolute right-3 bottom-[max(env(safe-area-inset-bottom),1rem)] pointer-events-auto inline-flex min-h-11 items-center gap-2 px-3.5 text-[0.78rem] font-semibold sm:right-5 sm:min-h-12 sm:px-4 sm:text-sm ${FLOATING_BUTTON}`}
                aria-label="Open map filters"
                aria-expanded={showFilters}
                aria-controls="compact-map-filter-drawer"
              >
                <ListFilter className="size-4" />
                <span>Filters</span>
                {hasActiveFilters ? (
                  <span className="size-1.5 rounded-full bg-[#5b764f]" aria-hidden="true" />
                ) : null}
              </button>
            ) : null}

            {showFilters ? (
              <div className="pointer-events-auto absolute inset-0 z-30">
                <button
                  type="button"
                  className="absolute inset-0 cursor-default bg-[#142218]/38 backdrop-blur-[3px]"
                  onClick={() => setShowFilters(false)}
                  aria-label="Close map filters"
                />
                <section
                  id="compact-map-filter-drawer"
                  role="dialog"
                  aria-modal="true"
                  aria-labelledby="compact-map-filter-title"
                  className="absolute inset-x-0 bottom-0 max-h-[78dvh] overflow-y-auto overscroll-contain rounded-t-[1.75rem] border-t border-[#dfcfac]/85 bg-[linear-gradient(180deg,rgba(255,252,245,0.995)_0%,rgba(244,238,226,0.985)_100%)] px-4 pb-[calc(env(safe-area-inset-bottom)+5rem)] pt-3.5 text-[#263b2b] shadow-[0_-24px_64px_rgba(28,44,30,0.22)] [scrollbar-width:none] sm:bottom-4 sm:left-1/2 sm:right-auto sm:w-[min(44rem,calc(100vw-2rem))] sm:-translate-x-1/2 sm:rounded-[2rem] sm:border sm:p-6 sm:pb-20 [&::-webkit-scrollbar]:hidden"
                >
                  <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-[#cec5b2] sm:mb-4" />
                  <div className="flex items-center justify-between gap-4">
                    <div>
                      <h2
                        id="compact-map-filter-title"
                        className={`${displaySerif.className} mt-1 text-lg font-semibold leading-none text-[#263b2b] sm:text-xl`}
                      >
                        Around You
                      </h2>
                    </div>
                    <button
                      type="button"
                      onClick={() => setShowFilters(false)}
                      className={`${mapUi.drawerClose} flex size-11 shrink-0 items-center justify-center rounded-full border border-[#dfcfac]/80 bg-white/78 text-[#40543f] sm:size-12`}
                      aria-label="Close map filters"
                    >
                      <X className="size-4" />
                    </button>
                  </div>

                  <button type="button" className={mapUi.selectAll}
                    onClick={() => { clearPoiSelection(); setSelectedCategories(CATEGORY_ORDER); }}>
                    Select all
                  </button>
                  <MapCategoryGrid categories={desktopSidebarCategories}
                    onToggle={(id) => toggleCategory(id as PoiCategory)} />

                  <div className={mapUi.controls}>
                    <MapDistanceFilter values={discoveryDistances} range={discoveryFilters.distanceRange} onChange={distanceRange => setDiscoveryFilters(current => ({ ...current, distanceRange }))} />
                    <PremiumSelect
                      className="min-w-0"
                      value={sortMode}
                      onChange={(value) => setSortMode(value as SortMode)}
                      ariaLabel="Sort nearby places"
                      icon={ChevronUp}
                      selectClassName="h-11 rounded-[0.95rem] text-[0.78rem] sm:h-12 sm:text-[0.82rem]"
                      iconClassName="size-3.5"
                      options={[
                        { value: "popularity", label: "Sort: Popularity" },
                        { value: "nearest", label: "Sort: Nearby" },
                        { value: "rating", label: "Sort: Rating" },
                      ]}
                    />
                    <PremiumSelect
                      className="min-w-0"
                      value={mapDisplayMode}
                      onChange={(value) => setMapDisplayMode(value as MapDisplayMode)}
                      ariaLabel="Change map style"
                      icon={Layers3}
                      selectClassName="h-11 rounded-[0.95rem] text-[0.78rem] sm:h-12 sm:text-[0.82rem]"
                      iconClassName="size-3.5"
                      options={[
                        { value: "normal", label: "Map: Normal" },
                        { value: "carto", label: "Map: Carto" },
                        { value: "3d", label: "Map: 3D" },
                      ]}
                    />
                  </div>

                  <div className="mt-4 grid grid-cols-2 gap-2 sm:gap-3">
                    <button
                      type="button"
                      onClick={resetFilters}
                      className={`${mapUi.drawerReset} min-h-11 rounded-full border border-[#dfcfac]/80 bg-white/72 px-4 text-[0.78rem] font-semibold text-[#43533f] sm:min-h-12 sm:text-sm`}
                    >
                      Clear All
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setShowFilters(false);
                        setMobilePopularExpanded(true);
                      }}
                      className={`${mapUi.drawerApply} min-h-11 rounded-full px-4 text-[0.78rem] font-semibold text-white shadow-[0_10px_20px_rgba(50,79,45,0.2)] sm:min-h-12 sm:text-sm ${PREMIUM_OLIVE_BUTTON}`}
                    >
                      Show {visiblePois.length} Places
                    </button>
                  </div>
                </section>
              </div>
            ) : null}
          </>
        ) : desktopSidebarVisible ? (
          <MapDiscoveryPanel categories={desktopSidebarCategories}
            resultCount={placeRows.length}
            filters={discoveryFilters}
            onFiltersChange={setDiscoveryFilters}
            distanceValues={discoveryDistances}
            onSelectAll={() => { clearPoiSelection(); setSelectedCategories(CATEGORY_ORDER); }}
            onToggle={(id) => toggleCategory(id as PoiCategory)}
            onClear={resetFilters} onClose={() => setShowDesktopSidebar(false)}
            controls={<>
              <PremiumSelect value={sortMode} onChange={(value) => setSortMode(value as SortMode)}
                ariaLabel="Sort nearby places" icon={ChevronUp}
                options={[{ value: "nearest", label: "Nearest first" }, { value: "popularity", label: "Most reviewed" }, { value: "rating", label: "Top rated" }]} />
              <PremiumSelect value={mapDisplayMode} onChange={(value) => setMapDisplayMode(value as MapDisplayMode)}
                ariaLabel="Change map style" icon={Layers3}
                options={[{ value: "normal", label: "Illustrated map" }, { value: "carto", label: "Minimal map" }, { value: "3d", label: "3D neighbourhood" }]} />
            </>}>
            {placeList}
          </MapDiscoveryPanel>
        ) : (
          <button
            type="button"
            onClick={openDesktopSidebar}
            className={`absolute bottom-6 right-6 pointer-events-auto size-12 ${FLOATING_BUTTON}`}
            aria-label="Open sidebar"
            title="Open sidebar"
          >
            <ListFilter className="size-5" />
          </button>
        )}

        {!isCompactLayout &&
        showPoiDetails &&
        routePoiId === null &&
        selectedDisplayPoi ? (
          <section
            data-map-panel="details"
            className={`absolute bottom-6 right-6 max-h-[calc(100dvh-3rem)] max-w-[calc(100vw-3rem)] overflow-y-auto overscroll-contain ${isTabletLayout ? "w-[22rem]" : "w-[26rem]"} ${mapUi.detailPanel} ${OVERLAY_TRANSITION}`}
            data-state="open"
          >
            <div className="pointer-events-auto p-4">
              <div className="mb-4 flex items-center justify-between">
                <span className={`${mapUi.detailBadge} inline-flex items-center gap-2 rounded-full px-3 py-1.5 text-xs font-semibold`}>
                  <SelectedIcon className="size-3.5" />
                  {selectedMeta.label}
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    className={`${mapUi.detailIconButton} flex size-9 shrink-0 items-center justify-center rounded-full`}
                    aria-label="Save this place"
                  >
                    <Heart className="size-4" />
                  </button>
                  <button
                    type="button"
                    onClick={clearActiveRoute}
                    className={`${mapUi.detailIconButton} flex size-9 shrink-0 items-center justify-center rounded-full`}
                    aria-label="Close selected place details"
                  >
                    <X className="size-4" />
                  </button>
                </div>
              </div>

              <div className={`grid gap-3 ${sidePreviewImages.length > 0 || extraImageCount > 0 ? "grid-cols-[minmax(0,1fr)_5.25rem]" : "grid-cols-1"}`}>
                <div className="relative overflow-hidden rounded-[1.2rem] border border-[rgba(75,95,60,0.14)] bg-[#e9e1d3]">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={selectedMainImage}
                    alt={selectedDisplayPoi.name}
                    className="h-[13rem] w-full object-cover"
                  />
                  <div className="pointer-events-none absolute inset-0 bg-[linear-gradient(180deg,rgba(255,255,255,0.04),rgba(42,69,45,0.12))]" />
                </div>
                {sidePreviewImages.length > 0 || extraImageCount > 0 ? (
                  <div className="flex flex-col gap-3">
                    {sidePreviewImages.map((image, index) => (
                      <button
                        key={`${image}-${index}`}
                        type="button"
                        onClick={() =>
                          setActivePoiImage({
                            poiId: selectedDisplayPoi.id,
                            image,
                          })
                        }
                        className="overflow-hidden rounded-[1rem] border border-[rgba(75,95,60,0.14)] bg-[#e9e1d3]"
                      >
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img src={image} alt="" className="h-[5rem] w-full object-cover" />
                      </button>
                    ))}
                    {extraImageCount > 0 ? (
                      <div className={`flex flex-1 items-center justify-center rounded-[1rem] text-sm font-semibold ${mapUi.extraPhotos}`}>
                        +{extraImageCount}
                      </div>
                    ) : null}
                  </div>
                ) : null}
              </div>

              <div className="mt-5">
                <h2 className={`${displaySerif.className} text-[2rem] font-semibold leading-tight text-[#253529]`}>
                  {selectedDisplayPoi.name}
                </h2>
                <p className="mt-1 text-sm text-[#70766d]">Bengaluru, Karnataka</p>
                <div className="mt-4 flex flex-wrap gap-2">
                  <MetricPill icon={LocateFixed}>{selectedRouteMetrics.distance}</MetricPill>
                  <MetricPill icon={Clock3}>{selectedRouteMetrics.duration}</MetricPill>
                  {typeof selectedDisplayPoi.rating === "number" && (
                    <MetricPill icon={Star}>{selectedDisplayPoi.rating.toFixed(1)}</MetricPill>
                  )}
                </div>
              </div>

              <button
                type="button"
                onClick={() => handleViewRoute(selectedDisplayPoi)}
                className={`${mapUi.directionsButton} mt-5 inline-flex h-12 w-full items-center justify-center gap-2 whitespace-nowrap rounded-full px-4 text-[0.98rem] font-semibold`}
              >
                <Navigation className="size-4" />
                Get Directions
              </button>
            </div>
          </section>
        ) : null}

        {isCompactLayout ? (
          <>
            {showPopular && !showPoiDetails && !showFilters ? (
              <section
                data-map-panel="places"
                aria-label="Nearby places"
                className={`absolute inset-x-3 sm:left-1/2 sm:right-auto sm:w-[min(40rem,calc(100vw-2.5rem))] sm:-translate-x-1/2 ${mapUi.mobilePlaces} ${OVERLAY_TRANSITION}`}
                style={{ bottom: "calc(env(safe-area-inset-bottom) + 5rem)" }}
                data-state="open"
              >
                <div className="pointer-events-auto p-2 sm:p-2.5">
                  <button
                    type="button"
                    onClick={() => setMobilePopularExpanded((current) => !current)}
                    className="flex min-h-8 w-full items-center justify-center gap-2 text-xs text-white"
                    aria-expanded={mobilePopularExpanded}
                    aria-label={mobilePopularExpanded ? "Collapse nearby places" : "Expand nearby places"}
                  >
                    <MapPin className="size-3.5" aria-hidden="true" />
                    <span>Explore nearby</span>
                    <ChevronUp className={`size-3.5 transition ${mobilePopularExpanded ? "rotate-180" : ""}`} aria-hidden="true" />
                  </button>
                  {mobilePopularExpanded ? placeList : null}
                </div>
              </section>
            ) : null}

            {showPoiDetails && routePoiId === null && selectedDisplayPoi ? (
              <section
                data-map-panel="details"
                className={`absolute inset-x-3 max-h-[68dvh] overflow-y-auto overscroll-contain sm:left-1/2 sm:right-auto sm:w-[min(40rem,calc(100vw-2.5rem))] sm:-translate-x-1/2 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden ${mapUi.detailPanel} ${OVERLAY_TRANSITION}`}
                style={{ bottom: "calc(env(safe-area-inset-bottom) + 5rem)" }}
                data-state="open"
              >
                <div className="pointer-events-auto p-3 sm:p-4">
                  <div className="mx-auto mb-2.5 h-1 w-10 rounded-full bg-[#d8d1c0] sm:mb-3" />
                  <div className="mb-2.5 flex items-center justify-between sm:mb-3">
                    <span className={`${mapUi.detailBadge} inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[0.68rem] font-semibold sm:px-3 sm:text-xs`}>
                      <SelectedIcon className="size-3.5" />
                      {selectedMeta.label}
                    </span>
                    <button
                      type="button"
                      onClick={hideCompactPoiDetails}
                      className={`${mapUi.detailIconButton} flex size-9 shrink-0 items-center justify-center rounded-full`}
                      aria-label="Close selected place details"
                    >
                      <X className="size-4" />
                    </button>
                  </div>
                  <div className="overflow-hidden rounded-[1rem] border border-[rgba(75,95,60,0.14)] bg-[#e9e1d3] sm:rounded-[1.2rem]">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={selectedMainImage} alt={selectedDisplayPoi.name} className="h-32 w-full object-cover sm:h-44" />
                  </div>
                  <div className="mt-3 sm:mt-4">
                    <h2 className={`${displaySerif.className} text-[1.35rem] font-semibold leading-tight text-[#253529] sm:text-[1.65rem]`}>
                      {selectedDisplayPoi.name}
                    </h2>
                    <div className="mt-2 flex flex-wrap gap-1.5 sm:mt-3 sm:gap-2">
                      <MetricPill icon={LocateFixed}>{selectedRouteMetrics.distance}</MetricPill>
                      <MetricPill icon={Clock3}>{selectedRouteMetrics.duration}</MetricPill>
                      {typeof selectedDisplayPoi.rating === "number" && (
                        <MetricPill icon={Star}>{selectedDisplayPoi.rating.toFixed(1)}</MetricPill>
                      )}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleViewRoute(selectedDisplayPoi)}
                    className={`${mapUi.directionsButton} mt-2 inline-flex h-11 w-full items-center justify-center gap-2 whitespace-nowrap rounded-full px-4 text-[0.76rem] font-semibold sm:mt-3 sm:h-12 sm:text-sm`}
                  >
                    <Navigation className="size-4" />
                    Get Directions
                  </button>
                </div>
              </section>
            ) : null}
          </>
        ) : null}
      </div>

      {routeError && <p role="status" className="absolute left-1/2 top-5 z-30 w-[min(90vw,30rem)] -translate-x-1/2 rounded-xl bg-white/95 p-3 text-sm text-[#683e23]">{routeError}</p>}
      {(isLoading || isUserRouteLoading || (loadingPoiId !== null && selectedPoiId === loadingPoiId)) && (
        <div className="pointer-events-none absolute inset-x-0 top-[4.75rem] z-30 flex justify-center px-3 sm:top-4 sm:px-4">
          <div className="max-w-full rounded-full border border-[#e3dacb] bg-[#fffdf8]/92 px-4 py-2.5 text-[#263b2b] shadow-xl backdrop-blur-2xl sm:px-5 sm:py-3">
            <div className="flex items-center gap-3">
              <Loader2 className="size-4 shrink-0 animate-spin text-[#41683f] sm:size-5" />
              <span className="truncate text-xs text-[#596659] sm:text-sm">
                {isUserRouteLoading
                  ? "Tracing your route to Trifecta Veranza..."
                  : "Loading AIRA Map..."}
              </span>
            </div>
          </div>
        </div>
      )}
    </main>
  );
}
