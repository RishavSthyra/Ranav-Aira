"use client";
import { buildInteriorTourGraph, isUnitBalconyNode } from "@/lib/interior-balcony-graph";
import { installBalconyViewLimits } from "@/lib/install-balcony-view-limits";
import { usePanoArrivalMotion } from "./usePanoArrivalMotion";
import type { PanoArrivalPlan } from "@/lib/pano-arrival-motion";

import { Viewer, events as viewerEvents, type Position } from "@photo-sphere-viewer/core";
import "@photo-sphere-viewer/core/index.css";
import { EquirectangularTilesAdapter } from "@photo-sphere-viewer/equirectangular-tiles-adapter";
import { GyroscopePlugin } from '@photo-sphere-viewer/gyroscope-plugin';
import {
  MarkersPlugin,
  events as markerEvents,
  type MarkerConfig,
} from "@photo-sphere-viewer/markers-plugin";
import "@photo-sphere-viewer/markers-plugin/index.css";
import {
  VirtualTourPlugin,
  events as virtualTourEvents,
  type VirtualTourNode,
} from "@photo-sphere-viewer/virtual-tour-plugin";
import "@photo-sphere-viewer/virtual-tour-plugin/index.css";
import NextImage, { type StaticImageData } from "next/image";
import Link from "next/link";
import { FiArrowLeft } from "react-icons/fi";
import SignedImage from "@/src/components/common/SignedImage";
import {
  usePathname,
  useSearchParams,
} from "next/navigation";
import { type PointerEvent as ReactPointerEvent, useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import pLimit from "p-limit";
import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  BedDouble,
  Menu,
  Sofa,
  X,
} from "lucide-react";
import {
  INTERIOR_PANO_CONFIG,
  INTERIOR_PANO_ROOM_LABELS,
  KITCHEN_FOYER_ADDITIONAL_NAVIGATION_PAIRS,
  KITCHEN_FOYER_BLOCKED_NAVIGATION_PAIRS,
  KITCHEN_FOYER_NAVIGATION_YAW_OVERRIDES,
} from "./interior-pano-config";
import {
  type ExteriorPanoramaSource,
  canUseTiledPanorama,
  getResolvedPreviewUrl,
  PanoAssetStore,
  selectPriorityTiles,
} from "@/lib/exterior-tour/pano";
import { getSignedAssetUrls } from "@/src/lib/signed-assets";
import { useSignedAssetUrls } from "@/src/lib/use-signed-assets";
import {
  getNodeHeading,
  imageFilenameToPanoId,
  preserveViewYawBetweenNodes,
} from "@/lib/exterior-tour/nodes";
import { clamp, distancePlanar, wrapAngleRad } from "@/lib/exterior-tour/math";
import { FURNISHED_NAVIGATION_MAX_ANGLE, getConnectedNavigationCandidates, getNavigationPairKey, getNavigationYawOverride, getViewRelativeNavigationTargets } from "@/lib/interior-navigation";
import { getInteriorNavigationYawOverrides } from "@/lib/legacy-interior-navigation";
import { getDoorwayArrivalView, getDoorwayForwardLink, getDoorwayTurnYaw, type InteriorDoorwayNavigation } from "@/lib/interior-doorway-navigation";
import { getInteriorMinimapLayout, toDisplayedMinimapPosition, toSourceMinimapPosition } from "@/lib/interior-minimap-layout";
import { createIdlePanoWarmup, createInteriorViewStore, getInteriorModeNodes, getVerifiedInteriorNodeIds, type InteriorViewStore } from "@/lib/interior-pano-performance";
import type {
  ExteriorPanoNodeSource,
  ExteriorTourGraph,
  ExteriorTourNode,
  NavigationDirection,
  PanoMeta,
} from "@/lib/exterior-tour/types";
import type { InteriorDeveloperConfig } from "@/types/developer-config";
import type { InteriorWallDimensions } from "@/types/interior-dimensions";
import {
  getWalkthroughMode,
} from "@/lib/walkthrough";
import { useSnapListViewport } from "@/lib/useSnapListViewport";
import {
  cormorantGaramondFont as editorialFont,
  dmSansFont as wallLabelFont,
  manropeFont as uiFont,
} from "@/lib/fonts";

const DEFAULT_ZOOM = 10;
const MIN_PITCH = -Math.PI / 2 + 0.08;
const MAX_PITCH = Math.PI / 2 - 0.08;
// PSV creates a material group per sphere cell. Its standard 64 resolution
// keeps 16x8 full-resolution tiles but uses 2048 groups instead of 8192 at 128.
const INTERIOR_SPHERE_RESOLUTION = 64;
const INTERIOR_MIN_FOV = 36;
const INTERIOR_MAX_FOV = 74;
const TRACKPAD_PANO_YAW_RADIANS_PER_PIXEL = 0.0032;
const BALCONY_PANO_NODE_ID = "BP_panoPath_Interior_Balcony_F9000";
const BALCONY_PANO_ID = "BAlconyUnit__View_pano";
const BALCONY_MINIMAP_LEFT = 16;
const BALCONY_MINIMAP_TOP =46;

function canUseDeviceOrientation() {
  return (
    typeof window !== "undefined" &&
    "DeviceOrientationEvent" in window &&
    typeof window.DeviceOrientationEvent !== "undefined"
  );
}

function getWheelPixelDelta(event: WheelEvent) {
  const scale =
    event.deltaMode === 1
      ? 16
      : event.deltaMode === 2
        ? window.innerWidth
        : 1;

  return {
    x: event.deltaX * scale,
    y: event.deltaY * scale,
  };
}

function radToDeg(value: number) {
  return (value * 180) / Math.PI;
}

function formatDebugNumber(value: number) {
  return Number.isInteger(value)
    ? String(value)
    : value.toFixed(4).replace(/\.?0+$/, "");
}

const INTERIOR_PANO_DEV_TOOL_ENABLED = process.env.NODE_ENV === "development";

type InteriorPanoViewOverride = {
  yaw?: number;
  pitch?: number;
  angle?: number;
  viewPitch?: number;
};

const INTERIOR_PANO_VIEW_OVERRIDES = {
  [BALCONY_PANO_ID]: {
    yaw:0.7961,
    pitch: -0.31,
    angle: -0.0449,
    viewPitch: 1.4155,
  },
} satisfies Record<string, InteriorPanoViewOverride>;

type InteriorPanoWalkthroughProps = {
  /** Explicit IDs from an already verified upload manifest (AIRA). */
  verifiedNodeIds?: readonly string[];
  initialNodeId?: string;
  className?: string;
  config?: InteriorDeveloperConfig;
  panoOnly?: boolean;
  preserveViewDirection?: boolean;
  blockedNavigationPairs?: ReadonlyArray<readonly [string, string]>;
  additionalNavigationPairs?: ReadonlyArray<readonly [string, string]>;
  navigationYawOverrides?: ReadonlyArray<readonly [string, string, number]>;
  doorwayNavigation?: InteriorDoorwayNavigation;
  minimap?: InteriorPanoMinimapConfig;
  furnishedMinimap?: InteriorPanoMinimapConfig | null;
  representativeFurnished?: boolean;
  showMinimap?: boolean;
  backToMasterplanHref?: string;
  showModeToggle?: boolean;
  showDimensionsToggle?: boolean;
  dimensionMarkers?: InteriorWallDimensions;
  preserveNodeOnModeToggle?: boolean;
  forceBareShell?: boolean;
  forceFurnished?: boolean;
  showDeveloperInfo?: boolean;
  showPointNavigation?: boolean;
  pointNavigationTitle?: string;
  nodeLabels?: Record<string, string>;
};

type ResolvedPano = {
  nodeId: string;
  panoId: string;
  baseUrl: string;
  meta: PanoMeta;
  panorama: ExteriorPanoramaSource;
  previewUrl: string;
};

type ResolvePanoOptions = {
  preferTiles?: boolean;
};

type RoomTab = {
  id: string;
  label: string;
  image: string;
};

type MenuRoomItem = RoomTab & {
  isActive: boolean;
};

type FloorPlanMinimapPoint = {
  id: string;
  label: string;
  left: number;
  top: number;
  isActive: boolean;
  tone?: "gold" | "blue";
};

type FloorPlanMinimapWorldPoint = {
  x: number;
  y: number;
  z?: number;
};

export type FloorPlanMinimapWorldBounds = {
  bottomLeft: FloorPlanMinimapWorldPoint;
  topRight: FloorPlanMinimapWorldPoint;
};

type FloorPlanMinimapAdjustment = {
  offsetX: number;
  offsetY: number;
  scaleX: number;
  scaleY: number;
};

type FloorPlanMinimapCoordinateProjection = {
  left: { x: number; y: number; offset: number };
  top: { x: number; y: number; offset: number };
};

export type InteriorPanoMinimapConfig = {
  image: StaticImageData | { signed: true; src: string; width: number; height: number };
  worldBounds: FloorPlanMinimapWorldBounds;
  flipX?: boolean;
  flipY?: boolean;
  adjustment?: Partial<FloorPlanMinimapAdjustment>;
  pointPositions?: Record<string, Pick<FloorPlanMinimapPoint, "left" | "top">>;
  visibleNodeIds?: readonly string[];
  hiddenNodeIds?: readonly string[];
  /** Smaller compact-screen dots for densely calibrated furnished plans. */
  densePoints?: boolean;
  coordinateProjection?: FloorPlanMinimapCoordinateProjection;
};

type ViewerBindings = {
  viewer: Viewer;
};

function isBalconyNode(nodeId: string) {
  return nodeId === BALCONY_PANO_NODE_ID;
}

function getInteriorPanoSource(
  nodeId: string,
  imageFilename: string,
  availablePanoFolders: Record<string, string>,
  isBareShellMode: boolean,
  usesBalconyBase: boolean,
  bases: { furnished: string; bareShell: string; balcony: string },
) {
  if (isBalconyNode(nodeId)) {
    return {
      panoId: BALCONY_PANO_ID,
      baseUrl: bases.balcony,
      previewLabel: "Balcony",
    };
  }

  const panoId = getResolvedPanoFolderId(
    nodeId,
    imageFilename,
    availablePanoFolders,
  );

  return {
    panoId,
    baseUrl: usesBalconyBase
      ? bases.balcony
      : isBareShellMode
        ? bases.bareShell
        : bases.furnished,
    previewLabel: getRoomLabel(imageFilename, nodeId),
  };
}

function getBalconyOverrideView() {
  const override = INTERIOR_PANO_VIEW_OVERRIDES[BALCONY_PANO_ID];

  if (!override) {
    return null;
  }

  return {
    yaw: wrapAngleRad(override.yaw ?? override.angle ?? 0),
    pitch: clamp(override.pitch ?? override.viewPitch ?? 0, MIN_PITCH, MAX_PITCH),
  };
}

type NetworkInformationLike = {
  effectiveType?: string;
  saveData?: boolean;
  addEventListener?: (type: "change", listener: () => void) => void;
  removeEventListener?: (type: "change", listener: () => void) => void;
};

const INTERIOR_DIMENSION_ROOM_NAMES = [
  "Living",
  "Dinning",
  "Kitchen",
  "Utility",
  "M.Bedroom",
  "M.Toilet",
  "Bedroom 02",
  "Bedroom 03",
  "C.Toilet",
] as const;

type InteriorDimensionRoomName = (typeof INTERIOR_DIMENSION_ROOM_NAMES)[number];

type InteriorDimensionMarkerDefinition = {
  markerId: string;
  roomNumber: string;
  roomName: string;
  dimensions: string;
};

type InteriorDimensionMarkerPosition = {
  yaw: number;
  pitch: number;
};

type InteriorDimensionMarkerRotation =
  | number
  | {
      yaw?: number;
      pitch?: number;
      roll?: number;
    };

type InteriorDimensionMarkerOverride = InteriorDimensionMarkerPosition & {
  roomNumber?: string;
  roomName?: string;
  dimensions?: string;
  size?: number;
  offsetY?: number;
  rotation?: InteriorDimensionMarkerRotation;
  tone?: "ink" | "light";
};

const INTERIOR_ROOM_DIMENSIONS: Record<InteriorDimensionRoomName, Omit<InteriorDimensionMarkerDefinition, "markerId">> = {
  Living: {
    roomNumber: "01",
    roomName: "Living",
    dimensions: `14'7" x 10'10"`,
  },
  Dinning: {
    roomNumber: "02",
    roomName: "Dinning",
    dimensions: `11'3" x 9'0"`,
  },
  Kitchen: {
    roomNumber: "03",
    roomName: "Kitchen",
    dimensions: `13'7" x 7'0"`,
  },
  Utility: {
    roomNumber: "04",
    roomName: "Utility",
    dimensions: `5'3" x 5'0"`,
  },
  "M.Bedroom": {
    roomNumber: "05",
    roomName: "M.Bedroom",
    dimensions: `12'6" x 11'0"`,
  },
  "M.Toilet": {
    roomNumber: "06",
    roomName: "M.Toilet",
    dimensions: `5'0" x 8'0"`,
  },
  "Bedroom 02": {
    roomNumber: "07",
    roomName: "Bedroom 02",
    dimensions: `10'0" x 11'4"`,
  },
  "Bedroom 03": {
    roomNumber: "08",
    roomName: "Bedroom 03",
    dimensions: `12'0" x 9'0"`,
  },
  "C.Toilet": {
    roomNumber: "09",
    roomName: "C.Toilet",
    dimensions: `8'0" x 5'0"`,
  },
};

const SECONDARY_DIMENSION_ROOM_BY_ROOM: Record<
  InteriorDimensionRoomName,
  InteriorDimensionRoomName
> = {
  Living: "Dinning",
  Dinning: "Kitchen",
  Kitchen: "Utility",
  Utility: "Kitchen",
  "M.Bedroom": "M.Toilet",
  "M.Toilet": "M.Bedroom",
  "Bedroom 02": "C.Toilet",
  "Bedroom 03": "C.Toilet",
  "C.Toilet": "Bedroom 03",
};

// Temporary TULA pano mapping; existing measurements and placements await calibration.
const INTERIOR_DIMENSION_MARKER_OVERRIDES: Record<
  string,
  InteriorDimensionMarkerOverride[]
> = {
  LS_spline_pano_02_F0013: [
   { yaw: 4.55, pitch: 0.03, roomNumber: "02", rotation:{roll: 0, yaw :10, pitch : 0}, roomName: "Master Bedroom", dimensions: `12'0" x 15'0"`, size : 1.2 },
  ],
  LS_spline_pano_01_F0001: [
   { yaw: 4, pitch: 0.03, roomNumber: "02", rotation:{roll: 0, yaw :-43, pitch : 0}, roomName: "Master Bedroom", dimensions: `12'0" x 15'0"`, size : 2.4 },
  ],
  LS_spline_pano_01_F0002: [
    // { yaw: 1.75, pitch: 0, roomNumber: "01", rotation:{roll: 0, yaw :-30, pitch : 0}, roomName: "Living and Dining", dimensions: `27'1" × 11'10"`, size : 1 },
   { yaw: 3.75, pitch: 0.03, roomNumber: "02", rotation:{roll: 0, yaw :-35, pitch : 0}, roomName: "Master Bedroom", dimensions: `12'0" x 15'0"`, size : 1.2 },
  ],
  LS_spline_pano_01_F0010: [
      { yaw: 1, pitch: 0.15, roomNumber: "03", rotation:{roll: 0, yaw : 3, pitch : 0}, roomName: "Bedroom 01", size:1.5, dimensions: `11'10" x 13'0"` },
  ],
  LS_spline_pano_01_F0011: [
    { yaw: 3.1, pitch: 0, roomNumber: "01", rotation:{roll: 0, yaw :5, pitch : 0}, roomName: "M.Bedroom", size:0.9, dimensions: `16'2"x11'0"` },
    { yaw: 6.3, pitch: 5.3, rotation:{roll: -12, yaw :12, pitch : 94}, roomNumber: "03",  size: 1.5, roomName: "M.Toilet", dimensions: `5'0"x8'0"` },
  ],
  LS_spline_pano_01_F0012: [
    { yaw: 4.6, pitch: 0, roomNumber: "01", rotation:{roll: 0, yaw :0, pitch : 0}, roomName: "M.Bedroom", size:1.2, dimensions: `16'2"x11'0"` },
    // { yaw: 6.7, pitch: -0.08, rotation:{roll: 0, yaw :0, pitch : 0}, roomNumber: "02",  size:0.8, roomName: "Dining", dimensions: `` },
    { yaw: 7.7, pitch: 5.6, rotation:{roll: 20, yaw :-10, pitch : 90}, roomNumber: "03",  size: 1.3, roomName: "M.Toilet", dimensions: `5'0"x8'0"` },
  ],
  LS_spline_pano_01_F0005 : [
         { yaw: 2.35, pitch: 0.3, roomNumber: "01", rotation:{roll: 0, yaw :35, pitch : 0}, roomName: "Foyer", dimensions: `5'0" x 9'0"`, size : 1.5 },   
       { yaw: 4, pitch: 0.5,rotation:{roll: 0, yaw :-48, pitch : 0}, roomNumber: "02", roomName: "Living / Dining", dimensions: `21'0" x 15'0"`, size: 1.4 },
  ],
  LS_spline_pano_01_F0006 :[
      // { yaw: 6.3, pitch: 5.7, rotation:{roll: 15, yaw :-17, pitch : 86}, roomNumber: "03",  size: 1.7, roomName: "Kitchen/Utility", dimensions: `11'0" x 9'0"` },
{ yaw: -2.6, pitch: 0.3,rotation:{roll: 0, yaw :-32, pitch : 0}, roomNumber: "02", roomName: "Living / Dining", dimensions: `21'0" x 15'0"`, size: 1.2 },
  ],
  LS_spline_pano_01_F0007 :[
      { yaw: -2.7, pitch: 0.2,rotation:{roll: 0, yaw :-23, pitch : 0}, roomNumber: "02", roomName: "Living / Dining", dimensions: `21'0" x 15'0"`, size: 0.9 },
    { yaw: -4.7, pitch: -0.2, roomNumber: "01", rotation:{roll: 0, yaw :0, pitch : 0}, roomName: "Kitchen/Utility", size:1.1, dimensions: `11'0" x 9'0"` },
    // { yaw: 6.4, pitch: 0, roomNumber: "01", rotation:{roll: 0, yaw :-10, pitch : 0}, roomName: "Balcony View", size:1.1, dimensions: `Click to go to Balcony View` },
  ],
  LS_spline_pano_01_F0008 : [
    { yaw: -1.52, pitch: -0.6, roomNumber: "03", rotation:{roll: -15, yaw : 10, pitch : 90}, roomName: "Bedroom 01", size:1.2, dimensions: `11'10" x 13'0"` },
       { yaw: 5.7, pitch: 0.07, roomNumber: "04", rotation:{roll: 0, yaw :27, pitch : 0}, roomName: "Toilet 1", dimensions: `8'0" x 5'0"`, size : 1.7 },  
    // { yaw: 4.3, pitch: -0.6, roomNumber: "01", rotation:{roll: 10, yaw :12, pitch : 90}, roomName: "Balcony View", size:1.1, dimensions: `Click to go to Balcony View` },
          { yaw: -2.8, pitch: 0.15,rotation:{roll: 0, yaw :-15, pitch : 0}, roomNumber: "02", roomName: "Living / Dining", dimensions: `21'0" x 15'0"`, size: 0.6 },
  ],
  LS_spline_pano_01_F0004 :[
            { yaw: 3.55, pitch: 0.07, roomNumber: "04", rotation:{roll: 0, yaw :57, pitch : 0}, roomName: "Bedroom 1", dimensions: `11'0" x 11'0"`, size : 1.3 },   
             { yaw: 2.45, pitch: 0.07, roomNumber: "05", rotation:{roll: 0, yaw :-50, pitch : 0}, roomName: "Toilet 2", dimensions: `8'0" x 5'0"`, size : 1.5 },   
          
              // { yaw: 5.14, pitch: 0.2, roomNumber: "02", rotation:{roll: 0, yaw :-24, pitch : -4}, roomName: "Living and Dining", size:0.9, dimensions: `27'1" × 11'10"` },
  ],

 LS_spline_pano_03_F0016 :[
{ yaw: -0.40, pitch: 0.12, roomNumber: "04", rotation:{roll: 0, yaw :16, pitch : 0}, roomName: "Bedroom 1", dimensions: `11'0" x 11'0"`, size : 1.1 },  
  ],
  LS_spline_pano_02_F0015 :[
        { yaw: 4, pitch: 0.1, roomNumber: "01", rotation:{roll: 0, yaw : 10, pitch : 0}, roomName: "Bedroom 02", size:1.1, dimensions: `10'9" × 11'4"` },
  ],
  LS_spline_pano_02_F0014 :[
   { yaw: 4.75, pitch: 0.03, roomNumber: "05", rotation:{roll: 0, yaw :60, pitch : 0}, roomName: "Master Bedroom", dimensions: `12'0" x 15'0"`, size : 1.4 },
  ],
  LS_spline_pano_01_F0003 :[
    //  { yaw: 2.14, pitch: 0.2, roomNumber: "01", rotation:{roll: 0, yaw :0, pitch : 0}, roomName: "Living and Dining", dimensions: `27'1" × 11'10"`, size : 0.8 },
   { yaw: 2.75, pitch: 0.07, roomNumber: "02", rotation:{roll: 0, yaw :-65, pitch : 0}, roomName: "Master Bedroom", dimensions: `12'0" x 15'0"`, size : 1.5 },
    //  { yaw: 6.7, pitch: 5.8, rotation:{roll: -8, yaw :12, pitch : 90}, roomNumber: "03",  size: 1.3, roomName: "C.Toilet", dimensions: `5'0"x8'0"` },
  ],
  LS_spline_pano_03_F0017 :[
{ yaw: -1.73, pitch: 0.25, roomNumber: "04", rotation:{roll: 0, yaw :10, pitch : 0}, roomName: "Bedroom 1", dimensions: `11'0" x 11'0"`, size : 1.6 },  
  ],
  LS_spline_pano_03_F0018 :[
         { yaw: 5.55, pitch: 0.3, roomNumber: "01", rotation:{roll: 0, yaw :-48, pitch : 0}, roomName: "Foyer", dimensions: `5'0" x 9'0"`, size : 2 },
  ],
  LS_spline_pano_01_F0009 :[
                  { yaw: 0.8, pitch: 0.2, roomNumber: "03", rotation:{roll: 0, yaw : 30, pitch : 0}, roomName: "Bedroom 01", size:1.2, dimensions: `11'10" x 13'0"` },
  ],
  // Temporary placeholders for the additional TULA cameras; calibrate later.
  LS_spline_pano_01_F0000: [
    { yaw: 0.05, pitch: -0.6, roomNumber: "01", rotation:{roll: 0, yaw :-2, pitch : 72}, roomName: "Walk-in Wardrobe", dimensions: "5'4 x 9'0", size: 0.9 },
    { yaw: 1.8, pitch: 0, roomNumber: "01", rotation:{roll: 0, yaw :-6, pitch : 0}, roomName: "Master Toilet", dimensions: "6'0 x9'0", size: 1.5 },
  ],
  LS_spline_pano_04_F0019: [
     { yaw: 4.35, pitch: 0.1, roomNumber: "01", rotation:{roll: 0, yaw :20, pitch : 0}, roomName: "Foyer", dimensions: `5'0" x 9'0"`, size : 2.5 },
  ],
  LS_spline_pano_04_F0021: [
           { yaw: 2.5, pitch: 0.14,rotation:{roll: 0, yaw :35, pitch : 0}, roomNumber: "02", roomName: "Living / Dining", dimensions: `21'0" x 15'0"`, size: 1.1 },
  ],
  LS_spline_pano_04_F0022: [
       { yaw: 2.8, pitch: 0.5,rotation:{roll: 0, yaw :28, pitch : 0}, roomNumber: "02", roomName: "Living / Dining", dimensions: `21'0" x 15'0"`, size: 1.4 },
  ],
  LS_spline_pano_04_F0023: [
    { yaw: 0, pitch: 0, roomNumber: "01", roomName: "Interior", dimensions: INTERIOR_ROOM_DIMENSIONS.Living.dimensions, size: 0.8 },
  ],
  LS_spline_pano_05_F0024: [
    { yaw: -0.1, pitch: 0.2, roomNumber: "02", rotation:{roll: 0, yaw :-35, pitch : 0}, roomName: "Living and Dining", dimensions: `27'1" × 11'10"`, size : 0.6 },
    { yaw: -2.8, pitch: -0.3, roomNumber: "03", rotation:{roll: 0, yaw :22, pitch : 0}, roomName: "Kitchen/Utility", size:1.5, dimensions: `11'0" x 9'0"` }, 
  ],
  LS_spline_pano_05_F0026: [
    { yaw: -1.3, pitch: 0.27,rotation:{roll: 0, yaw :-13, pitch : 0}, roomNumber: "02", roomName: "Living / Dining", dimensions: `21'0" x 15'0"`, size: 0.9 },
        { yaw: -3.61, pitch: -0.15, roomNumber: "01", rotation:{roll: 0, yaw :25, pitch : 0}, roomName: "Kitchen/Utility", size:1, dimensions: `11'0" x 9'0"` },
  ],
  LS_spline_pano_05_F0027: [
      { yaw: -1.5, pitch: 0.27,rotation:{roll: 0, yaw :0, pitch : 0}, roomNumber: "02", roomName: "Living / Dining", dimensions: `21'0" x 15'0"`, size: 0.9 },
  ],
};

// Independent bare-shell placements, initially copied from the furnished markers.
// Keys match the bare-shell R2 pano folders; edits here affect bare shell only.
const BARE_SHELL_DIMENSION_MARKER_OVERRIDES: Record<
  string,
  InteriorDimensionMarkerOverride[]
> = {
  "PANO.00013": [
   { yaw: 4.75, pitch: 0.03, roomNumber: "02", rotation:{roll: 0, yaw :-10, pitch : 0}, roomName: "Master Bedroom", dimensions: `12'0" x 15'0"`, size : 1.2 },
  ],
  "PANO.00001": [
   { yaw: 4, pitch: 0.03, roomNumber: "02", rotation:{roll: 0, yaw :-43, pitch : 0}, roomName: "Master Bedroom", dimensions: `12'0" x 15'0"`, size : 2.4 },
  ],
  "PANO.00002": [
    // { yaw: 1.75, pitch: 0, roomNumber: "01", rotation:{roll: 0, yaw :-30, pitch : 0}, roomName: "Living and Dining", dimensions: `27'1" × 11'10"`, size : 1 },
   { yaw: 3.75, pitch: 0.03, roomNumber: "02", rotation:{roll: 0, yaw :-35, pitch : 0}, roomName: "Master Bedroom", dimensions: `12'0" x 15'0"`, size : 1.2 },
  ],
  "PANO.00010": [
      { yaw: 1, pitch: 0.15, roomNumber: "03", rotation:{roll: 0, yaw : 3, pitch : 0}, roomName: "Bedroom 01", size:1.5, dimensions: `11'10" x 13'0"` },
  ],
  "PANO.00011": [
    { yaw: 3.1, pitch: 0, roomNumber: "01", rotation:{roll: 0, yaw :5, pitch : 0}, roomName: "M.Bedroom", size:0.9, dimensions: `16'2"x11'0"` },
    { yaw: 6.3, pitch: 5.3, rotation:{roll: -12, yaw :12, pitch : 94}, roomNumber: "03",  size: 1.5, roomName: "M.Toilet", dimensions: `5'0"x8'0"` },
  ],
  "PANO.00012": [
    { yaw: 4.6, pitch: 0, roomNumber: "01", rotation:{roll: 0, yaw :0, pitch : 0}, roomName: "M.Bedroom", size:1.2, dimensions: `16'2"x11'0"` },
    // { yaw: 6.7, pitch: -0.08, rotation:{roll: 0, yaw :0, pitch : 0}, roomNumber: "02",  size:0.8, roomName: "Dining", dimensions: `` },
    { yaw: 7.7, pitch: 5.6, rotation:{roll: 20, yaw :-10, pitch : 90}, roomNumber: "03",  size: 1.3, roomName: "M.Toilet", dimensions: `5'0"x8'0"` },
  ],
  "PANO.00005" : [
         { yaw: 2.35, pitch: 0.3, roomNumber: "01", rotation:{roll: 0, yaw :35, pitch : 0}, roomName: "Foyer", dimensions: `5'0" x 9'0"`, size : 1.5 },   
       { yaw: 4, pitch: 0.5,rotation:{roll: 0, yaw :-48, pitch : 0}, roomNumber: "02", roomName: "Living / Dining", dimensions: `21'0" x 15'0"`, size: 1.4 },
  ],
  "PANO.00006" :[
      { yaw: 6.3, pitch: 5.7, rotation:{roll: 15, yaw :-17, pitch : 86}, roomNumber: "03",  size: 1.7, roomName: "Kitchen/Utility", dimensions: `11'0" x 9'0"` },
{ yaw: -2.6, pitch: 0.3,rotation:{roll: 0, yaw :-32, pitch : 0}, roomNumber: "02", roomName: "Living / Dining", dimensions: `21'0" x 15'0"`, size: 1.2 },
  ],
  "PANO.00007" :[
      { yaw: -2.7, pitch: 0.2,rotation:{roll: 0, yaw :-23, pitch : 0}, roomNumber: "02", roomName: "Living / Dining", dimensions: `21'0" x 15'0"`, size: 0.9 },
    { yaw: -4.7, pitch: -0.2, roomNumber: "01", rotation:{roll: 0, yaw :0, pitch : 0}, roomName: "Kitchen/Utility", size:1.1, dimensions: `11'0" x 9'0"` },
    // { yaw: 6.4, pitch: 0, roomNumber: "01", rotation:{roll: 0, yaw :-10, pitch : 0}, roomName: "Balcony View", size:1.1, dimensions: `Click to go to Balcony View` },
  ],
  "PANO.00008" : [
    { yaw: -1.52, pitch: -0.6, roomNumber: "03", rotation:{roll: -15, yaw : 10, pitch : 90}, roomName: "Bedroom 01", size:1.2, dimensions: `11'10" x 13'0"` },
    // { yaw: 4.3, pitch: -0.6, roomNumber: "01", rotation:{roll: 10, yaw :12, pitch : 90}, roomName: "Balcony View", size:1.1, dimensions: `Click to go to Balcony View` },
          { yaw: -2.8, pitch: 0.15,rotation:{roll: 0, yaw :-15, pitch : 0}, roomNumber: "02", roomName: "Living / Dining", dimensions: `21'0" x 15'0"`, size: 0.6 },
  ],
  "PANO.00004" :[
            { yaw: 3.55, pitch: 0.07, roomNumber: "04", rotation:{roll: 0, yaw :57, pitch : 0}, roomName: "Bedroom 1", dimensions: `11'0" x 11'0"`, size : 1.3 },   
              // { yaw: 5.14, pitch: 0.2, roomNumber: "02", rotation:{roll: 0, yaw :-24, pitch : -4}, roomName: "Living and Dining", size:0.9, dimensions: `27'1" × 11'10"` },
  ],

 "PANO.00016" :[
{ yaw: -0.40, pitch: 0.12, roomNumber: "04", rotation:{roll: 0, yaw :16, pitch : 0}, roomName: "Bedroom 1", dimensions: `11'0" x 11'0"`, size : 1.1 },  
  ],
  "PANO.00015" :[
        { yaw: 4, pitch: 0.1, roomNumber: "01", rotation:{roll: 0, yaw : 10, pitch : 0}, roomName: "Bedroom 02", size:1.1, dimensions: `10'9" × 11'4"` },
  ],
  "PANO.00014" :[
   { yaw: 4.75, pitch: 0.03, roomNumber: "05", rotation:{roll: 0, yaw :60, pitch : 0}, roomName: "Master Bedroom", dimensions: `12'0" x 15'0"`, size : 1.4 },
  ],
  "PANO.00003" :[
    //  { yaw: 2.14, pitch: 0.2, roomNumber: "01", rotation:{roll: 0, yaw :0, pitch : 0}, roomName: "Living and Dining", dimensions: `27'1" × 11'10"`, size : 0.8 },
   { yaw: 2.75, pitch: 0.07, roomNumber: "02", rotation:{roll: 0, yaw :-65, pitch : 0}, roomName: "Master Bedroom", dimensions: `12'0" x 15'0"`, size : 1.5 },
    //  { yaw: 6.7, pitch: 5.8, rotation:{roll: -8, yaw :12, pitch : 90}, roomNumber: "03",  size: 1.3, roomName: "C.Toilet", dimensions: `5'0"x8'0"` },
  ],
  "PANO.00017" :[
{ yaw: -1.73, pitch: 0.25, roomNumber: "04", rotation:{roll: 0, yaw :10, pitch : 0}, roomName: "Bedroom 1", dimensions: `11'0" x 11'0"`, size : 1.6 },  
  ],
  "PANO.00018" :[
         { yaw: 5.55, pitch: 0.3, roomNumber: "01", rotation:{roll: 0, yaw :-48, pitch : 0}, roomName: "Foyer", dimensions: `5'0" x 9'0"`, size : 2 },
  ],
  "PANO.00009" :[
                  { yaw: 0.8, pitch: 0.2, roomNumber: "03", rotation:{roll: 0, yaw : 30, pitch : 0}, roomName: "Bedroom 01", size:1.2, dimensions: `11'10" x 13'0"` },
  ],
  // Temporary placeholders for the additional TULA cameras; calibrate later.
  "PANO.00000": [
    { yaw: 0, pitch: 0, roomNumber: "01", roomName: "Walk-in Wardrobe", dimensions: "14'7\" x 10'10\"", size: 0.8 },
  ],
  "PANO.00019": [
    { yaw: 0.1, pitch: 0, roomNumber: "02", roomName: "Living / Dining", dimensions: `21'0" x 15'0"`, size: 0.8 },
     { yaw: 4.35, pitch: 0.1, roomNumber: "01", rotation:{roll: 0, yaw :20, pitch : 0}, roomName: "Foyer", dimensions: `5'0" x 9'0"`, size : 2.5 },
  ],
  "PANO.00020": [
   { yaw: 0.1, pitch: 0, roomNumber: "02", roomName: "Living / Dining", dimensions: `21'0" x 15'0"`, size: 1.2 },
  ],
  "PANO.00021": [
           { yaw: 2.5, pitch: 0.4,rotation:{roll: 0, yaw :35, pitch : 0}, roomNumber: "02", roomName: "Living / Dining", dimensions: `21'0" x 15'0"`, size: 1.1 },
  ],
  "PANO.00022": [
       { yaw: 2.8, pitch: 0.5,rotation:{roll: 0, yaw :28, pitch : 0}, roomNumber: "02", roomName: "Living / Dining", dimensions: `21'0" x 15'0"`, size: 1.4 },
  ],
  "PANO.00023": [
    { yaw: 0, pitch: 0, roomNumber: "01", roomName: "Interior", dimensions: "14'7\" x 10'10\"", size: 0.8 },
  ],
  "PANO.00024": [
             { yaw: -0.1, pitch: 0.2, roomNumber: "02", rotation:{roll: 0, yaw :-35, pitch : 0}, roomName: "Living and Dining", dimensions: `27'1" × 11'10"`, size : 0.6 },
    { yaw: -2.4, pitch: -0.3, roomNumber: "01", rotation:{roll: 0, yaw :0, pitch : 0}, roomName: "Kitchen/Utility", size:1.5, dimensions: `11'0" x 9'0"` },
  ],
  "PANO.00025": [
    { yaw: 0, pitch: 0, roomNumber: "01", roomName: "Interior", dimensions: "14'7\" x 10'10\"", size: 0.8 },
  ],
  "PANO.00026": [
    { yaw: -1.3, pitch: 0.27,rotation:{roll: 0, yaw :-13, pitch : 0}, roomNumber: "02", roomName: "Living / Dining", dimensions: `21'0" x 15'0"`, size: 0.9 },
        { yaw: -3.5, pitch: -0.15, roomNumber: "01", rotation:{roll: 0, yaw :15, pitch : 0}, roomName: "Kitchen/Utility", size:1, dimensions: `11'0" x 9'0"` },
  ],
  "PANO.00027": [
      { yaw: -1.5, pitch: 0.27,rotation:{roll: 0, yaw :0, pitch : 0}, roomNumber: "02", roomName: "Living / Dining", dimensions: `21'0" x 15'0"`, size: 0.9 },
  ],
};

function getDimensionRoomName(label: string): InteriorDimensionRoomName | null {
  return INTERIOR_DIMENSION_ROOM_NAMES.includes(label as InteriorDimensionRoomName)
    ? (label as InteriorDimensionRoomName)
    : null;
}

function getInteriorDimensionMarkerDefinitions(
  node: ExteriorTourNode | undefined,
  markerOverrides?: InteriorDimensionMarkerOverride[],
) {
  if (!node || !markerOverrides?.length) {
    return [] as InteriorDimensionMarkerDefinition[];
  }

  const panoId = imageFilenameToPanoId(node.imageFilename);
  return markerOverrides.map((override, index) => {
    const fallbackRoomName = override.roomName;
    const baseRoomDefinition = fallbackRoomName && getDimensionRoomName(fallbackRoomName)
      ? INTERIOR_ROOM_DIMENSIONS[fallbackRoomName as InteriorDimensionRoomName]
      : undefined;

    return {
      markerId: `${panoId}-dimension-marker-${index + 1}`,
      roomNumber: override.roomNumber ?? baseRoomDefinition?.roomNumber ?? String(index + 1).padStart(2, "0"),
      roomName: override.roomName ?? baseRoomDefinition?.roomName ?? `Marker ${index + 1}`,
      dimensions: override.dimensions ?? baseRoomDefinition?.dimensions ?? "",
    };
  });
}

function getInteriorDimensionMarkerTargetNodeId(marker: InteriorDimensionMarkerDefinition) {
  return marker.roomName === "Balcony View" ? BALCONY_PANO_NODE_ID : undefined;
}

function buildInteriorDimensionMarkerElement(
  marker: InteriorDimensionMarkerDefinition,
  variant: "primary" | "secondary",
  offsetY = 0,
  size = 1,
  isClickable = false,
  tone: "ink" | "light" = "light",
) {
  const root = document.createElement("div");
  root.className = `interior-dimension-marker interior-dimension-marker--${variant} relative block [transform-style:preserve-3d]`;
  root.style.transform = `translate3d(0, ${offsetY}px, 0)`;
  if (isClickable) {
    root.style.cursor = "pointer";
  }

  const label = document.createElement("div");
  label.className = `${wallLabelFont.className} interior-dimension-marker__wall-text inline-flex min-w-[320px] w-max flex-col items-start gap-3 whitespace-nowrap`;
  label.style.transform = `scale(${size})`;
  label.style.transformOrigin = "left center";

  const eyebrow = document.createElement("span");
  eyebrow.className = "interior-dimension-marker__eyebrow block text-[18px] font-bold uppercase tracking-[0.32em] leading-none text-white/50";
  eyebrow.textContent = marker.roomNumber;

  const title = document.createElement("span");
  title.className = "interior-dimension-marker__title block text-[76px] font-bold leading-[0.84] tracking-[-0.05em] text-white/92 [text-shadow:0_1px_1px_rgba(0,0,0,0.22),0_12px_28px_rgba(0,0,0,0.18)]";
  title.textContent = marker.roomName;

  const dimension = document.createElement("span");
  dimension.className = "interior-dimension-marker__size block pt-1 text-[30px] font-medium leading-[1.08] tracking-[0.03em] text-white/60";
  dimension.textContent = marker.dimensions;
  if (tone === "ink") {
    // Flat ink on the wall. Fully opaque secondary text
    // remains readable on the pale walls in the new bare-shell panoramas.
    root.dataset.dimensionTone = "ink";
    root.style.pointerEvents = "none";
    label.style.width = "420px";
    label.style.minWidth = "0";
    label.style.whiteSpace = "normal";
    label.style.gap = "10px";
    eyebrow.style.color = "#34413b";
    title.style.color = "#20342c";
    title.style.fontSize = "52px";
    title.style.lineHeight = "1.06";
    title.style.letterSpacing = "-0.025em";
    title.style.textShadow = "0 1px 0 rgba(255,255,255,0.3)";
    dimension.style.color = "#26382f";
    dimension.style.fontSize = "30px";
    dimension.style.fontWeight = "600";
  }
  if (isClickable) {
    dimension.style.cursor = "pointer";
    dimension.style.textDecoration = "underline";
    dimension.style.textUnderlineOffset = "0.18em";
  }

  label.appendChild(eyebrow);
  label.appendChild(title);
  label.appendChild(dimension);
  root.appendChild(label);

  return root;
}

function normalizeMarkerRotation(rotation: InteriorDimensionMarkerRotation | undefined) {
  if (typeof rotation === "number") {
    return {
      roll: `${rotation}deg`,
    };
  }

  return {
    yaw: rotation?.yaw !== undefined ? `${rotation.yaw}deg` : undefined,
    pitch: rotation?.pitch !== undefined ? `${rotation.pitch}deg` : undefined,
    roll: rotation?.roll !== undefined ? `${rotation.roll}deg` : undefined,
  };
}

function getInteriorDimensionMarkers(
  node: ExteriorTourNode | undefined,
  isBareShellMode: boolean,
  isDimensionsVisible: boolean,
  nodesById: ExteriorTourGraph["byId"],
  dimensionMarkers?: InteriorWallDimensions,
): MarkerConfig[] {
  if (!node) {
    return [];
  }

  const panoId = imageFilenameToPanoId(node.imageFilename);
  // An explicit unit-plan map must NEVER fall back to another apartment's
  // legacy labels (all the new packages reuse PANO.00000 folder names).
  const markerOverrides: InteriorDimensionMarkerOverride[] | undefined = dimensionMarkers
    ? dimensionMarkers[node.id]
    : isBareShellMode
    ? BARE_SHELL_DIMENSION_MARKER_OVERRIDES[panoId] ??
      BARE_SHELL_DIMENSION_MARKER_OVERRIDES[panoId.replace(/-v\d+$/i, "")]
    : INTERIOR_DIMENSION_MARKER_OVERRIDES[panoId] ??
      INTERIOR_DIMENSION_MARKER_OVERRIDES[`LS_${node.id}`];
  if (!markerOverrides?.length) {
    return [];
  }
  const markers = getInteriorDimensionMarkerDefinitions(
    node,
    markerOverrides,
  );

  return markers.flatMap((marker, index) => {
      const rotation = normalizeMarkerRotation(markerOverrides?.[index]?.rotation);
      const requestedTargetNodeId = getInteriorDimensionMarkerTargetNodeId(marker);
      const targetNodeId = requestedTargetNodeId && nodesById[requestedTargetNodeId]
        ? requestedTargetNodeId
        : undefined;
      const shouldRender = isDimensionsVisible || Boolean(targetNodeId);

      if (!shouldRender) {
        return [];
      }

      return {
      id: marker.markerId,
      position: {
        yaw: markerOverrides[index].yaw,
        pitch: markerOverrides[index].pitch,
      },
      elementLayer: buildInteriorDimensionMarkerElement(
        {
          ...marker,
          roomNumber: marker.roomNumber,
          roomName: marker.roomName,
          dimensions: marker.dimensions,
        },
        "primary",
        markerOverrides?.[index]?.offsetY ?? 0,
        markerOverrides?.[index]?.size ?? 1,
        Boolean(targetNodeId),
        markerOverrides[index].tone,
      ),
      className: "overflow-visible",
      rotation: {
        yaw: rotation.yaw,
        pitch: rotation.pitch,
        roll: rotation.roll,
      },
      hideList: true,
      zIndex: 40,
      size: {
        width: index % 2 === 0 ? 420 : 380,
        height: index % 2 === 0 ? 240 : 220,
      },
      data: {
        targetNodeId,
        roomName: marker.roomName,
        type: "room-dimension",
      },
    };
    });
}

function ArrowButton({
  icon: Icon,
  label,
  onClick,
  disabled,
  targetNodeId,
}: {
  icon: typeof ArrowUp;
  label: string;
  onClick: () => void;
  disabled: boolean;
  targetNodeId?: string;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      data-navigation-target={targetNodeId}
      onClick={onClick}
      disabled={disabled}
      className="interior-direction-button group flex h-11 w-11 shrink-0 touch-manipulation items-center justify-center rounded-full text-white/84 transition duration-200 active:scale-95 disabled:cursor-not-allowed disabled:opacity-28"
    >
      <Icon className="h-4 w-4 stroke-[1.65] transition duration-200 group-hover:text-[#8bd3a7] sm:h-4.5 sm:w-4.5" />
    </button>
  );
}

function InteriorNavigationControls({
  viewStore, graph, activeNode, currentNodeId, doorwayNavigation, nodeLabels,
  panoOnly, blockedNavigationPairKeys, additionalNavigationPairs, navigationYawOverrides,
  maxDirectionAngle, isTransitioning, isTurningView, onNavigate,
}: {
  viewStore: InteriorViewStore;
  graph: ExteriorTourGraph;
  activeNode?: ExteriorTourNode;
  currentNodeId: string;
  doorwayNavigation?: InteriorDoorwayNavigation;
  nodeLabels?: Record<string, string>;
  panoOnly: boolean;
  blockedNavigationPairKeys: ReadonlySet<string>;
  additionalNavigationPairs: ReadonlyArray<readonly [string, string]>;
  navigationYawOverrides: ReadonlyArray<readonly [string, string, number]>;
  maxDirectionAngle: number;
  isTransitioning: boolean;
  isTurningView: boolean;
  onNavigate: (direction: NavigationDirection) => Promise<void>;
}) {
  const position = useSyncExternalStore(viewStore.subscribe, viewStore.getSnapshot, viewStore.getServerSnapshot);
  const navigationTargets = useMemo(() => getViewRelativeNavigationTargets(
    graph, doorwayNavigation ? undefined : activeNode, position.yaw, panoOnly,
    blockedNavigationPairKeys, additionalNavigationPairs, navigationYawOverrides, maxDirectionAngle,
  ), [activeNode, additionalNavigationPairs, blockedNavigationPairKeys, doorwayNavigation, graph,
    maxDirectionAngle, navigationYawOverrides, panoOnly, position.yaw]);
  const doorwayForwardLink = doorwayNavigation
    ? getDoorwayForwardLink(doorwayNavigation, currentNodeId, position) : null;
  const forwardTargetId = doorwayNavigation ? doorwayForwardLink?.toId : navigationTargets.forward.node?.id;
  const forwardRoomLabel = forwardTargetId ? nodeLabels?.[forwardTargetId] : undefined;
  return (
    <div className="interior-navigation-controls pointer-events-auto absolute z-20">
      <div className="interior-direction-rail flex flex-row items-center gap-1.5 rounded-full p-1.5 sm:gap-2 sm:p-2">
        <ArrowButton icon={ArrowUp}
          label={doorwayNavigation ? forwardRoomLabel ? `Move forward to ${forwardRoomLabel}` : "Face an opening to move forward" : "Move forward"}
          targetNodeId={forwardTargetId} onClick={() => void onNavigate("forward")}
          disabled={!forwardTargetId || isTransitioning || isTurningView} />
        <ArrowButton icon={ArrowLeft} label={doorwayNavigation ? "Turn left" : "Move left"}
          targetNodeId={doorwayNavigation ? undefined : navigationTargets.left.node?.id}
          onClick={() => void onNavigate("left")}
          disabled={isTransitioning || isTurningView || (!doorwayNavigation && !navigationTargets.left.node)} />
        <ArrowButton icon={ArrowRight} label={doorwayNavigation ? "Turn right" : "Move right"}
          targetNodeId={doorwayNavigation ? undefined : navigationTargets.right.node?.id}
          onClick={() => void onNavigate("right")}
          disabled={isTransitioning || isTurningView || (!doorwayNavigation && !navigationTargets.right.node)} />
        <ArrowButton icon={ArrowDown} label={doorwayNavigation ? "Turn around" : "Move back"}
          targetNodeId={doorwayNavigation ? undefined : navigationTargets.backward.node?.id}
          onClick={() => void onNavigate("backward")}
          disabled={isTransitioning || isTurningView || (!doorwayNavigation && !navigationTargets.backward.node)} />
      </div>
    </div>
  );
}

function InteriorFloorPlanMinimap({
  image,
  points,
  densePoints = false,
  isTransitioning,
  onPointSelect,
  isCalibrationMode = false,
  onPointMove,
  className = "",
}: {
  image: InteriorPanoMinimapConfig["image"];
  points: FloorPlanMinimapPoint[];
  densePoints?: boolean;
  isTransitioning: boolean;
  onPointSelect: (nodeId: string) => void;
  isCalibrationMode?: boolean;
  onPointMove?: (nodeId: string, position: Pick<FloorPlanMinimapPoint, "left" | "top">) => void;
  className?: string;
}) {
  const minimapRef = useRef<HTMLDivElement | null>(null);
  const [draggingPointId, setDraggingPointId] = useState<string | null>(null);
  const { rotateClockwise, aspectRatio } = getInteriorMinimapLayout(image.width, image.height);
  const imageAspect = image.width / image.height;
  const imageStyle = rotateClockwise ? {
    position: "absolute" as const,
    left: "50%",
    top: "50%",
    width: `${imageAspect * 100}%`,
    height: `${100 / imageAspect}%`,
    maxWidth: "none",
    transform: "translate(-50%, -50%) rotate(90deg)",
  } : undefined;

  if (!points.length) {
    return null;
  }

  const updateDraggedPoint = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (!draggingPointId || !onPointMove || !minimapRef.current) {
      return;
    }

    const bounds = minimapRef.current.getBoundingClientRect();
    onPointMove(draggingPointId, toSourceMinimapPosition({
      left: clamp(((event.clientX - bounds.left) / bounds.width) * 100, 0, 100),
      top: clamp(((event.clientY - bounds.top) / bounds.height) * 100, 0, 100),
    }, rotateClockwise));
  };

  return (
    <div
      ref={minimapRef}
      data-interior-minimap
      data-minimap-rotation={rotateClockwise ? "90" : "0"}
      style={{ aspectRatio }}
      onPointerMove={updateDraggedPoint}
      onPointerUp={() => setDraggingPointId(null)}
      onPointerCancel={() => setDraggingPointId(null)}
      className={`pointer-events-auto relative ${className}`}
    >
      {"signed" in image ? <SignedImage
        src={image.src}
        width={image.width}
        height={image.height}
        alt="Interior floor plan minimap"
        className="h-auto w-full select-none"
        style={imageStyle}
        sizes="(max-width: 767px) 176px, (max-width: 1023px) 220px, 280px"
      /> : <NextImage
        src={image}
        alt="Interior floor plan minimap"
        className="h-auto w-full select-none"
        style={imageStyle}
        sizes="(max-width: 767px) 176px, (max-width: 1023px) 220px, 280px"
        priority={false}
      />}

      {points.map((point) => {
        const position = toDisplayedMinimapPosition(point, rotateClockwise);
        return (
        <button
          key={point.id}
          type="button"
          aria-label={`Open ${point.label}`}
          aria-current={point.isActive ? "location" : undefined}
          data-pano-node={point.id}
          title={point.label}
          disabled={isTransitioning}
          onClick={() => {
            if (!isCalibrationMode) {
              onPointSelect(point.id);
            }
          }}
          onPointerDown={(event) => {
            if (!isCalibrationMode || !onPointMove) {
              return;
            }

            event.preventDefault();
            event.stopPropagation();
            event.currentTarget.setPointerCapture(event.pointerId);
            setDraggingPointId(point.id);
          }}
          style={{
            left: `${position.left}%`,
            top: `${position.top}%`,
          }}
          className={`group absolute z-10 -translate-x-1/2 -translate-y-1/2 rounded-full border cursor-pointer transition duration-200 ${densePoints ? "hover:brightness-125" : "hover:scale-150"} disabled:cursor-not-allowed disabled:opacity-50 ${
            isCalibrationMode
              ? "h-4 w-4 cursor-grab active:cursor-grabbing sm:h-4 sm:w-4"
              : densePoints ? "h-1.5 w-1.5 lg:h-2 lg:w-2" : "h-2 w-2 sm:h-2 sm:w-2"
          } ${
            point.tone === "blue"
              ? point.isActive
                ? "border-white bg-[#7dd3fc] shadow-[0_0_0_4px_rgba(56,189,248,0.24),0_0_18px_rgba(56,189,248,0.84)]"
                : "border-[#c7f2ff] bg-[#38bdf8] shadow-[0_0_0_3px_rgba(56,189,248,0.2),0_0_14px_rgba(56,189,248,0.72),0_5px_14px_rgba(0,0,0,0.22)]"
              : point.isActive
                ? "border-white bg-[#ffd45a] shadow-[0_0_0_4px_rgba(255,212,90,0.22),0_0_18px_rgba(255,212,90,0.82)]"
                : "border-[#fff4c9] bg-[#f4c84d] shadow-[0_0_0_3px_rgba(244,200,77,0.18),0_0_14px_rgba(244,200,77,0.7),0_5px_14px_rgba(0,0,0,0.22)]"
          }`}
        >
          <span
            aria-hidden
            className={`pointer-events-none absolute inset-0 rounded-full ${
              point.tone === "blue"
                ? point.isActive
                  ? "bg-[#d7f3ff]/62"
                  : "bg-[#7dd3fc]/50"
                : point.isActive
                  ? "bg-[#ffe389]/60"
                  : "bg-[#ffd45a]/48"
            }`}
            style={{ animation: "walkthroughMinimapPulse 1.75s ease-in-out infinite" }}
          />
          <span className="sr-only">{point.label}</span>
        </button>
        );
      })}
    </div>
  );
}

function getRoomLabel(imageFilename: string, nodeId?: string) {
  const panoId = imageFilenameToPanoId(imageFilename);
  const sourceNodeId = nodeId ?? panoId.replace(/^LS_(?=spline_pano_)/i, "");
  return INTERIOR_PANO_ROOM_LABELS[sourceNodeId] ?? sourceNodeId;
}

function getImportantRoomLabel(label: string) {
  const normalizedLabel = label.trim().toLowerCase();

  if (!normalizedLabel) {
    return null;
  }

  if (normalizedLabel === "entrance") {
    return "Entrance";
  }

  if (normalizedLabel === "living") {
    return "Living";
  }

  if (normalizedLabel === "dinning") {
    return "Dinning";
  }

  if (normalizedLabel === "kitchen") {
    return "Kitchen";
  }

  if (normalizedLabel === "utility") {
    return "Utility";
  }

  if (normalizedLabel === "m.bedroom") {
    return "M.Bedroom";
  }

  if (normalizedLabel === "m.toilet") {
    return "M.Toilet";
  }

  if (normalizedLabel === "bedroom 02") {
    return "Bedroom 02";
  }

  if (normalizedLabel === "bedroom 03") {
    return "Bedroom 03";
  }

  if (normalizedLabel === "c.toilet") {
    return "C.Toilet";
  }

  if (normalizedLabel.includes("passage") || /^hall\b/.test(normalizedLabel)) {
    return null;
  }

  if (normalizedLabel.endsWith("entrance")) {
    return null;
  }

  if (normalizedLabel.includes("kitchen")) {
    return "Kitchen";
  }

  if (normalizedLabel.includes("master bedroom")) {
    return "M.Bedroom";
  }

  if (normalizedLabel.includes("childrens room")) {
    return "Bedroom 03";
  }

  if (normalizedLabel.includes("maid room")) {
    return "Utility";
  }

  if (normalizedLabel.includes("drawing room")) {
    return "Living";
  }

  if (normalizedLabel.includes("dining room")) {
    return "Dinning";
  }

  if (normalizedLabel.includes("living room")) {
    return "Living";
  }

  if (
    normalizedLabel.includes("bathroom") ||
    normalizedLabel.includes("washroom")
  ) {
    return "C.Toilet";
  }

  return null;
}

function getResolvedPanoFolderId(
  nodeId: string,
  imageFilename: string,
  availablePanoFolders: Record<string, string>,
) {
  return availablePanoFolders[nodeId] ?? imageFilenameToPanoId(imageFilename);
}

function getDefaultPreviewFile() {
  return "preview.jpg";
}

function buildNodeModeLabel(isBareShellMode: boolean) {
  return isBareShellMode ? "Bare Shell" : "Furnished";
}

function projectWorldPointToMinimap(
  point: FloorPlanMinimapWorldPoint,
  bounds: FloorPlanMinimapWorldBounds,
) {
  const spanX = Math.max(bounds.topRight.x - bounds.bottomLeft.x, 1);
  const spanY = Math.max(bounds.topRight.y - bounds.bottomLeft.y, 1);

  return {
    left: clamp(((point.x - bounds.bottomLeft.x) / spanX) * 100, 0, 100),
    top: clamp((1 - (point.y - bounds.bottomLeft.y) / spanY) * 100, 0, 100),
  };
}

function adjustMinimapPosition(
  position: Pick<FloorPlanMinimapPoint, "left" | "top">,
  adjustment: FloorPlanMinimapAdjustment,
) {
  return {
    left: clamp(
      50 + (position.left - 50) * adjustment.scaleX + adjustment.offsetX,
      0,
      100,
    ),
    top: clamp(
      50 + (position.top - 50) * adjustment.scaleY + adjustment.offsetY,
      0,
      100,
    ),
  };
}


function buildLinkPosition(
  node: ExteriorTourNode,
  target: ExteriorTourNode,
  yawOverride?: number,
): Position {
  const dx = target.rawPosition.x - node.rawPosition.x;
  const dy = target.rawPosition.y - node.rawPosition.y;
  const dz = target.rawPosition.z - node.rawPosition.z;
  const planarDistance = Math.max(distancePlanar(node.rawPosition, target.rawPosition), 1);

  return {
    yaw:
      yawOverride ??
      wrapAngleRad(Math.atan2(dy, dx) - getNodeHeading(node)),
    pitch: clamp(Math.atan2(dz, planarDistance), MIN_PITCH, MAX_PITCH),
  };
}

export default function InteriorPanoWalkthrough({
  verifiedNodeIds,
  initialNodeId,
  className,
  config = INTERIOR_PANO_CONFIG,
  panoOnly = true,
  preserveViewDirection = true,
  blockedNavigationPairs = KITCHEN_FOYER_BLOCKED_NAVIGATION_PAIRS,
  additionalNavigationPairs = KITCHEN_FOYER_ADDITIONAL_NAVIGATION_PAIRS,
  navigationYawOverrides: configuredNavigationYawOverrides = KITCHEN_FOYER_NAVIGATION_YAW_OVERRIDES,
  doorwayNavigation,
  minimap: bareShellMinimap,
  furnishedMinimap,
  representativeFurnished = false,
  showMinimap = true,
  backToMasterplanHref,
  showModeToggle = true,
  showDimensionsToggle = true,
  dimensionMarkers,
  preserveNodeOnModeToggle = true,
  forceBareShell = false,
  forceFurnished = false,
  showDeveloperInfo = true,
  showPointNavigation = false,
  pointNavigationTitle,
  nodeLabels,
}: InteriorPanoWalkthroughProps) {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const requestedBareShellMode = !forceFurnished && (forceBareShell || getWalkthroughMode(searchParams) === "bare-shell");
  const [isBareShellMode, setIsBareShellMode] = useState(requestedBareShellMode);
  const navigationYawOverrides = useMemo(
    () => getInteriorNavigationYawOverrides(isBareShellMode, configuredNavigationYawOverrides),
    [isBareShellMode, configuredNavigationYawOverrides],
  );
  const canShowDimensions = showDimensionsToggle && !isBareShellMode;
  const minimap = !isBareShellMode && furnishedMinimap ? furnishedMinimap : bareShellMinimap;
  const showFloorPlan = isBareShellMode || furnishedMinimap !== null;
  const [isMenuOpen, setIsMenuOpen] = useState(false);
  const [isDimensionsVisible, setIsDimensionsVisible] = useState(false);
  const [isTransitioning, setIsTransitioning] = useState(true);
  const [viewerError, setViewerError] = useState<string | null>(null);
  const [viewStore] = useState(createInteriorViewStore);
  const [isTurningView, setIsTurningView] = useState(false);
  const turningViewRef = useRef(false);
  const [readyPanoramaVersion, setReadyPanoramaVersion] = useState(0);
  const [calibratedMinimapPointPositions, setCalibratedMinimapPointPositions] = useState<
    Record<string, Pick<FloorPlanMinimapPoint, "left" | "top">>
  >({});
  const isMinimapCalibrationMode =
    INTERIOR_PANO_DEV_TOOL_ENABLED && searchParams.get("calibrate") === "1";
  const showAllConfiguredMinimapPoints =
    INTERIOR_PANO_DEV_TOOL_ENABLED && searchParams.get("all-points") === "1";
  const [activeNodeId, setActiveNodeId] = useState(
    initialNodeId ?? (requestedBareShellMode ? config?.bareShellInitialNodeId : config?.furnishedInitialNodeId) ?? "",
  );
  const [availablePanoFolders, setAvailablePanoFolders] = useState<Record<string, string>>({});
  const [availableNodeIds, setAvailableNodeIds] = useState<Set<string> | null>(() =>
    getVerifiedInteriorNodeIds(getInteriorModeNodes(config, requestedBareShellMode), verifiedNodeIds));
  const [preferredFrame, setPreferredFrame] = useState<string | null>(null);
  const [isSlowNetwork, setIsSlowNetwork] = useState(false);
  const [isMobileTouchViewport, setIsMobileTouchViewport] = useState(false);
  const viewerHostRef = useRef<HTMLDivElement | null>(null);
  const arrivalMotion = usePanoArrivalMotion();
  const pendingArrivalRef = useRef<{ nodeId: string; plan: PanoArrivalPlan; reveal: boolean } | null>(null);
  const sectionRef = useRef<HTMLElement | null>(null);
  const viewerProfileRef = useRef({ moveSpeed: 2, moveInertia: 0.92, transitionSpeed: 650 });
  const bindingsRef = useRef<ViewerBindings | null>(null);
  const activeNodeIdRef = useRef(activeNodeId);
  const currentNodeIdRef = useRef("");
  const isDimensionsVisibleRef = useRef(isDimensionsVisible);
  const cacheRef = useRef(new Map<string, ResolvedPano>());
  const assetStoreMapRef = useRef(new Map<string, PanoAssetStore>());
  const pendingNodeViewRef = useRef<Position | null>(null);
  const warmupRunRef = useRef(0);
  const navigationInFlightRef = useRef(true);
  const goToNodeRef = useRef<(targetId: string) => Promise<void>>(async () => {});
  const panoTapRef = useRef<{
    pointerId: number | null;
    startX: number;
    startY: number;
    lastTapAt: number;
    lastTapX: number;
    lastTapY: number;
  }>({
    pointerId: null,
    startX: 0,
    startY: 0,
    lastTapAt: 0,
    lastTapX: 0,
    lastTapY: 0,
  });

  const allNodes = useMemo(
    () => getInteriorModeNodes(config, isBareShellMode),
    [config, isBareShellMode],
  );
  const configuredBalconyNodeIds = useMemo(
    () => new Set([...(config.balconyNodes ?? []), ...(config.bareShellBalconyNodes ?? [])].map((node) => node.id)),
    [config.balconyNodes, config.bareShellBalconyNodes],
  );
  const panoBases = useMemo(() => {
    const trailingSlash = (value: string) => value.endsWith("/") ? value : `${value}/`;
    return {
      furnished: trailingSlash(config.furnishedPanoBasePath),
      bareShell: trailingSlash(config.bareShellPanoBasePath),
      balcony: trailingSlash(config.balconyPanoBasePath),
    };
  }, [config.balconyPanoBasePath, config.bareShellPanoBasePath, config.furnishedPanoBasePath]);
  // Retain each render set's metadata and signed assets when switching modes.
  const getAssetStoreForBaseUrl = useCallback((baseUrl: string) => {
    let store = assetStoreMapRef.current.get(baseUrl);
    if (!store) {
      store = new PanoAssetStore(baseUrl);
      assetStoreMapRef.current.set(baseUrl, store);
    }
    return store;
  }, []);
  const interiorViewerMoveSpeed = isMobileTouchViewport ? 3.6 : 2;
  const interiorViewerMoveInertia = isMobileTouchViewport ? 0.82 : 0.92;
  const interiorNodeTransitionSpeed = isMobileTouchViewport ? 560 : 650;

  const nodes = useMemo(() => {
    if (!availableNodeIds) {
      return [] as ExteriorPanoNodeSource[];
    }

    return allNodes.filter((item) => availableNodeIds.has(item.id));
  }, [allNodes, availableNodeIds]);

  const graph = useMemo(() => buildInteriorTourGraph(nodes), [nodes]);
  const blockedNavigationPairKeys = useMemo(
    () =>
      new Set(
        blockedNavigationPairs.map(([firstNodeId, secondNodeId]) =>
          getNavigationPairKey(firstNodeId, secondNodeId),
        ),
      ),
    [blockedNavigationPairs],
  );
  const fallbackNodeId = graph.nodes[0]?.id ?? "";
  const explicitNodeId = activeNodeId && graph.byId[activeNodeId] ? activeNodeId : undefined;
  const preferredNodeId = preferredFrame
    ? graph.nodes.find((node) => imageFilenameToPanoId(node.imageFilename).endsWith(preferredFrame))?.id
    : undefined;
  const currentNodeId = explicitNodeId || preferredNodeId || fallbackNodeId;
  const activeNode = graph.byId[currentNodeId];
  const maxDirectionAngle = representativeFurnished && !isBareShellMode ? FURNISHED_NAVIGATION_MAX_ANGLE : 180;
  const menuRooms = useMemo<MenuRoomItem[]>(() => {
    if (panoOnly || !isMenuOpen) {
      return [];
    }
    const seenLabels = new Set<string>();

    return graph.nodes.reduce<MenuRoomItem[]>((items, node) => {
      const importantLabel = getImportantRoomLabel(getRoomLabel(node.imageFilename, node.id));

      if (!importantLabel || seenLabels.has(importantLabel)) {
        return items;
      }

      seenLabels.add(importantLabel);

      const { panoId, baseUrl } = getInteriorPanoSource(
        node.id,
        node.imageFilename,
        availablePanoFolders,
        isBareShellMode,
        configuredBalconyNodeIds.has(node.id),
        panoBases,
      );

      items.push({
        id: node.id,
        image: getResolvedPreviewUrl(
          panoId,
          baseUrl,
          getDefaultPreviewFile(),
        ),
        isActive: node.id === currentNodeId,
        label: importantLabel,
      });

      return items;
    }, []);
  }, [
    availablePanoFolders,
    currentNodeId,
    configuredBalconyNodeIds,
    graph.nodes,
    isBareShellMode,
    isMenuOpen,
    panoBases,
    panoOnly,
  ]);
  const signedMenuRoomImages = useSignedAssetUrls(
    menuRooms.map((room) => room.image),
  );
  const {
    setFirstItemNode: setRoomMenuFirstItemNode,
    setListNode: setRoomMenuListNode,
    setScrollAreaNode: setRoomMenuScrollAreaNode,
    viewportHeight: roomMenuViewportHeight,
  } = useSnapListViewport({
    itemCount: menuRooms.length,
    targetVisibleCards: 4,
  });
  const minimapImage = minimap?.image;
  const isUnitMinimap = Boolean(minimapImage && "signed" in minimapImage);
  const minimapAspect = minimapImage
    ? getInteriorMinimapLayout(minimapImage.width, minimapImage.height).aspectRatio
    : 1;
  const minimapPoints = useMemo<FloorPlanMinimapPoint[]>(() => {
    if (!minimap) return [];
    const worldBounds = minimap.worldBounds;
    const shouldFlipX = minimap.flipX ?? false;
    const shouldFlipY = minimap.flipY ?? false;
    const minimapAdjustment: FloorPlanMinimapAdjustment = {
      offsetX: 0,
      offsetY: 0,
      scaleX: 1,
      scaleY: 1,
      ...minimap.adjustment,
    };

    return graph.nodes.reduce<FloorPlanMinimapPoint[]>((points, node) => {
      if (minimap?.visibleNodeIds && !minimap.visibleNodeIds.includes(node.id)) {
        return points;
      }

      if (
        !showAllConfiguredMinimapPoints &&
        minimap?.hiddenNodeIds?.includes(node.id)
      ) {
        return points;
      }

      if (isBalconyNode(node.id)) {
        points.push({
          id: node.id,
          isActive: node.id === currentNodeId,
          label: "Balcony",
          left: BALCONY_MINIMAP_LEFT,
          top: BALCONY_MINIMAP_TOP,
          tone: "blue",
        });
        return points;
      }

      // Dragged calibration values are a local, temporary preview. Once calibration
      // mode is closed, render the saved minimap configuration again.
      const manualPosition = isMinimapCalibrationMode
        ? calibratedMinimapPointPositions[node.id] ?? minimap?.pointPositions?.[node.id]
        : minimap?.pointPositions?.[node.id];
      const projectedPosition = minimap?.coordinateProjection
        ? {
            left: clamp(
              node.rawPosition.x * minimap.coordinateProjection.left.x +
                node.rawPosition.y * minimap.coordinateProjection.left.y +
                minimap.coordinateProjection.left.offset,
              0,
              100,
            ),
            top: clamp(
              node.rawPosition.x * minimap.coordinateProjection.top.x +
                node.rawPosition.y * minimap.coordinateProjection.top.y +
                minimap.coordinateProjection.top.offset,
              0,
              100,
            ),
          }
        : projectWorldPointToMinimap(node.rawPosition, worldBounds);
      const adjustedPosition = manualPosition
        ? manualPosition
        : adjustMinimapPosition(
        {
          left: shouldFlipX ? 100 - projectedPosition.left : projectedPosition.left,
          top: shouldFlipY ? 100 - projectedPosition.top : projectedPosition.top,
        },
          minimapAdjustment,
        );

      points.push({
        id: node.id,
        isActive: node.id === currentNodeId,
        label: nodeLabels?.[node.id] ?? getRoomLabel(node.imageFilename, node.id),
        left: adjustedPosition.left,
        top: adjustedPosition.top,
        tone: configuredBalconyNodeIds.has(node.id) ? "blue" : "gold",
      });

      return points;
    }, []);
  }, [calibratedMinimapPointPositions, configuredBalconyNodeIds, currentNodeId, graph.nodes, isMinimapCalibrationMode, minimap, nodeLabels, showAllConfiguredMinimapPoints]);

  const handleMinimapPointMove = useCallback(
    (nodeId: string, position: Pick<FloorPlanMinimapPoint, "left" | "top">) => {
      setCalibratedMinimapPointPositions((current) => ({
        ...current,
        [nodeId]: {
          left: Number(position.left.toFixed(2)),
          top: Number(position.top.toFixed(2)),
        },
      }));
    },
    [],
  );

  const copyMinimapCalibration = useCallback(() => {
    void navigator.clipboard.writeText(
      JSON.stringify(calibratedMinimapPointPositions, null, 2),
    );
  }, [calibratedMinimapPointPositions]);

  const updateModeInUrl = useCallback(
    (nextMode: boolean) => {
      const nextParams = new URLSearchParams(searchParams.toString());

      if (nextMode) {
        nextParams.set("mode", "bare-shell");
      } else {
        nextParams.delete("mode");
      }

      const query = nextParams.toString();
      // Mode is already applied locally. A server navigation recreates the
      // unit config and can reset a newly selected balcony when it completes.
      // Native history keeps search params/bookmarks in sync without that reload.
      window.history.replaceState(null, "", (query ? `${pathname}?${query}` : pathname) + window.location.hash);
    },
    [pathname, searchParams],
  );

  const applyModeChange = useCallback((nextMode: boolean) => {
    if (nextMode === isBareShellMode) {
      return;
    }

    const currentNodeId = currentNodeIdRef.current || activeNodeIdRef.current;
    navigationInFlightRef.current = true;
    warmupRunRef.current += 1;
    setPreferredFrame(null);
    setActiveNodeId(preserveNodeOnModeToggle ? currentNodeId :
      (nextMode ? config.bareShellInitialNodeId : config.furnishedInitialNodeId) ?? "");
    setIsDimensionsVisible(false);
    viewStore.update({ yaw: 0, pitch: 0 }, true);
    setIsMenuOpen(false);
    setIsTransitioning(true);
    setAvailablePanoFolders({});
    setAvailableNodeIds(getVerifiedInteriorNodeIds(getInteriorModeNodes(config, nextMode), verifiedNodeIds));
    setIsBareShellMode(nextMode);
  }, [config, isBareShellMode, preserveNodeOnModeToggle, verifiedNodeIds, viewStore]);

  const handleModeToggle = useCallback(() => {
    if (forceBareShell || navigationInFlightRef.current || isTransitioning) return;
    const nextMode = !isBareShellMode;
    applyModeChange(nextMode);
    updateModeInUrl(nextMode);
  }, [applyModeChange, forceBareShell, isBareShellMode, isTransitioning, updateModeInUrl]);

  const handleDimensionsToggle = useCallback(() => {
    if (!canShowDimensions) return;
    setIsDimensionsVisible((current) => !current);
  }, [canShowDimensions]);

  const resolvePano = useCallback(
    async (
      nodeId: string,
      { preferTiles = true }: ResolvePanoOptions = {},
    ) => {
      const node = graph.byId[nodeId];
      if (!node) {
        throw new Error(`Unknown interior node: ${nodeId}`);
      }

      const { panoId, baseUrl } = getInteriorPanoSource(
        node.id,
        node.imageFilename,
        availablePanoFolders,
        isBareShellMode,
        configuredBalconyNodeIds.has(node.id),
        panoBases,
      );
      const panoAssetStore = getAssetStoreForBaseUrl(baseUrl);
      const cacheKey = `${isBareShellMode ? "bs" : "fu"}:${nodeId}:${baseUrl}:${panoId}:${preferTiles ? "tiles" : "preview"}`;
      const cached = cacheRef.current.get(cacheKey);
      if (cached) {
        return cached;
      }

      const assets = await panoAssetStore.getPanorama(panoId, preferTiles);
      if (!canUseTiledPanorama(assets.meta)) {
        throw new Error(`Incompatible pano tiles for ${panoId}`);
      }

      const resolved: ResolvedPano = { nodeId, panoId, baseUrl, ...assets };

      cacheRef.current.set(cacheKey, resolved);
      return resolved;
    },
    [availablePanoFolders, configuredBalconyNodeIds, getAssetStoreForBaseUrl, graph, isBareShellMode, panoBases],
  );

  const buildTourNode = useCallback(
    async (
      node: ExteriorTourNode,
      { preferTiles = false }: ResolvePanoOptions = {},
    ): Promise<VirtualTourNode> => {
      const resolved = await resolvePano(node.id, { preferTiles });

      return {
        id: node.id,
        panorama: resolved.panorama,
        thumbnail: resolved.previewUrl,
        name: nodeLabels?.[node.id] ?? getRoomLabel(node.imageFilename, node.id),
        caption: `${nodeLabels?.[node.id] ?? getRoomLabel(node.imageFilename, node.id)} | ${buildNodeModeLabel(isBareShellMode)}`,
        // Guided AIRA routes are handled by the intent-gated controller. Never
        // leave an invisible legacy/world-coordinate arrow as a bypass.
        links: doorwayNavigation ? [] : getConnectedNavigationCandidates(
          graph,
          node,
          blockedNavigationPairKeys,
          additionalNavigationPairs,
        )
          .map((target) => ({
            nodeId: target.id,
            position: buildLinkPosition(
              node,
              target,
              getNavigationYawOverride(
                navigationYawOverrides,
                node.id,
                target.id,
              ),
            ),
          })),
      };
    },
    [
      additionalNavigationPairs,
      blockedNavigationPairKeys,
      graph,
      isBareShellMode,
      navigationYawOverrides,
      nodeLabels,
      resolvePano,
      doorwayNavigation,
    ],
  );

  const syncNodeMarkers = useCallback(
    (viewer: Viewer, nodeId: string) => {
      const markersPlugin = viewer.getPlugin<MarkersPlugin>(MarkersPlugin);

      if (!markersPlugin) {
        return;
      }

      markersPlugin.setMarkers(
        canShowDimensions ? getInteriorDimensionMarkers(
          graph.byId[nodeId],
          isBareShellMode,
          isDimensionsVisibleRef.current,
          graph.byId,
          dimensionMarkers,
        ) : [],
      );
    },
    [graph.byId, isBareShellMode, dimensionMarkers, canShowDimensions],
  );

  const goToNode = useCallback(async (targetId: string, intent: "explicit" | "walk" = "explicit") => {
    const bindings = bindingsRef.current;
    const targetNode = graph.byId[targetId];
    const sourceNode = graph.byId[activeNodeIdRef.current];
    const virtualTour = bindings?.viewer.getPlugin<VirtualTourPlugin>(VirtualTourPlugin);

    if (!bindings || !virtualTour || !targetNode || navigationInFlightRef.current || isTransitioning || targetId === activeNodeIdRef.current) {
      return;
    }

    const currentPosition = bindings.viewer.getPosition();
    if (doorwayNavigation && intent === "walk" &&
        (turningViewRef.current || getDoorwayForwardLink(doorwayNavigation,
          sourceNode?.id ?? "", currentPosition)?.toId !== targetId)) return;

    arrivalMotion.cancel();

    navigationInFlightRef.current = true;
    warmupRunRef.current += 1;
    setIsTransitioning(true);
    setViewerError(null);
    const targetPosition = doorwayNavigation
      ? intent === "walk"
        ? getDoorwayArrivalView(doorwayNavigation, sourceNode?.id ?? "", targetId, currentPosition)
        : doorwayNavigation.defaultViews[targetId] ?? { yaw: 0, pitch: 0 }
      : isUnitBalconyNode(targetId)
      ? { yaw: 0, pitch: 0 }
      : isBalconyNode(targetId)
      ? getBalconyOverrideView()
      : preserveViewDirection && sourceNode
        ? {
            yaw: preserveViewYawBetweenNodes(
              sourceNode,
              targetNode,
              currentPosition.yaw,
            ),
            pitch: currentPosition.pitch,
          }
        : null;
    pendingNodeViewRef.current = targetPosition;
    const balconyBoundary = isUnitBalconyNode(targetId) || isUnitBalconyNode(sourceNode?.id ?? "");
    const arrivalPlan = arrivalMotion.prepare(targetPosition ?? currentPosition, { allowTravel: !balconyBoundary });
    pendingArrivalRef.current = { nodeId: targetId, plan: arrivalPlan, reveal: balconyBoundary };

    try {
      const completed = await virtualTour.setCurrentNode(targetId, {
        effect: balconyBoundary ? "none" : "fade",
        showLoader: false,
        speed: arrivalPlan.fadeMs,
        rotation: false,
        rotateTo: arrivalPlan.start,
        zoomTo: targetPosition ? bindings.viewer.getZoomLevel() : undefined,
      });

      if (completed === false) {
        arrivalMotion.cancel();
        pendingArrivalRef.current = null;
        pendingNodeViewRef.current = null;
        setIsTransitioning(false);
      }
    } catch (error) {
      arrivalMotion.cancel();
      pendingArrivalRef.current = null;
      console.error("Failed to change interior pano node:", error);
      pendingNodeViewRef.current = null;
      setViewerError(`Failed to load ${getRoomLabel(targetNode.imageFilename, targetNode.id)}.`);
      setIsTransitioning(false);
    } finally {
      navigationInFlightRef.current = false;
    }
  }, [
    arrivalMotion,
    graph.byId,
    isTransitioning,
    preserveViewDirection,
    doorwayNavigation,
  ]);

  useEffect(() => {
    goToNodeRef.current = goToNode;
  }, [goToNode]);

  const navigateToDirection = useCallback(
    async (direction: NavigationDirection) => {
      const viewer = bindingsRef.current?.viewer;
      const source = graph.byId[activeNodeIdRef.current];
      if (!viewer || !source) return;
      arrivalMotion.cancel();
      if (doorwayNavigation) {
        if (navigationInFlightRef.current || turningViewRef.current || isTransitioning) return;
        const position = viewer.getPosition();
        if (direction !== "forward") {
          // A side/back arrow means looking around, never teleporting out of a
          // room whose doorway is not being faced. Minimap/select are explicit jumps.
          turningViewRef.current = true;
          setIsTurningView(true);
          try {
            await viewer.animate({ yaw: getDoorwayTurnYaw(doorwayNavigation, position.yaw, direction),
              pitch: position.pitch, speed: direction === "backward" ? 500 : 220 });
          } finally {
            turningViewRef.current = false;
            setIsTurningView(false);
          }
          return;
        }
        const link = getDoorwayForwardLink(doorwayNavigation, source.id, position);
        if (link) await goToNode(link.toId, "walk");
        return;
      }
      // Clicks use the live camera direction, independently of the throttled UI.
      const targets = getViewRelativeNavigationTargets(
        graph, source, viewer.getPosition().yaw, panoOnly,
        blockedNavigationPairKeys, additionalNavigationPairs, navigationYawOverrides, maxDirectionAngle,
      );
      const target = targets[direction].node;
      if (!target) {
        return;
      }

      await goToNode(target.id);
    },
    [arrivalMotion, additionalNavigationPairs, blockedNavigationPairKeys, doorwayNavigation, goToNode, graph, isTransitioning, navigationYawOverrides, panoOnly, maxDirectionAngle],
  );

  useEffect(() => {
    const host = viewerHostRef.current;
    if (!host) {
      return;
    }

    const navigateForward = () => {
      void navigateToDirection("forward");
    };

    const handleDoubleClick = (event: MouseEvent) => {
      event.preventDefault();
      event.stopPropagation();
      navigateForward();
    };

    const handlePointerDown = (event: PointerEvent) => {
      if (event.pointerType === "mouse") {
        return;
      }

      panoTapRef.current.pointerId = event.pointerId;
      panoTapRef.current.startX = event.clientX;
      panoTapRef.current.startY = event.clientY;
    };

    const handlePointerUp = (event: PointerEvent) => {
      const tapState = panoTapRef.current;

      if (
        event.pointerType === "mouse" ||
        tapState.pointerId !== event.pointerId
      ) {
        return;
      }

      tapState.pointerId = null;

      const travel = Math.hypot(
        event.clientX - tapState.startX,
        event.clientY - tapState.startY,
      );

      if (travel > 14) {
        return;
      }

      const now = performance.now();
      const isDoubleTap =
        now - tapState.lastTapAt < 320 &&
        Math.hypot(event.clientX - tapState.lastTapX, event.clientY - tapState.lastTapY) <
          34;

      tapState.lastTapAt = now;
      tapState.lastTapX = event.clientX;
      tapState.lastTapY = event.clientY;

      if (isDoubleTap) {
        event.preventDefault();
        event.stopPropagation();
        tapState.lastTapAt = 0;
        navigateForward();
      }
    };

    host.addEventListener("dblclick", handleDoubleClick);
    host.addEventListener("pointerdown", handlePointerDown);
    host.addEventListener("pointerup", handlePointerUp);

    return () => {
      host.removeEventListener("dblclick", handleDoubleClick);
      host.removeEventListener("pointerdown", handlePointerDown);
      host.removeEventListener("pointerup", handlePointerUp);
    };
  }, [navigateToDirection]);

  useEffect(() => {
    if (requestedBareShellMode !== isBareShellMode) {
      const timer = globalThis.setTimeout(() => {
        applyModeChange(requestedBareShellMode);
      }, 0);

      return () => {
        globalThis.clearTimeout(timer);
      };
    }
  }, [applyModeChange, isBareShellMode, requestedBareShellMode]);

  useEffect(() => {
    if (typeof window === "undefined") {
      return;
    }

    const mobileViewportMedia = window.matchMedia("(max-width: 767px)");
    const coarsePointerMedia = window.matchMedia("(pointer: coarse)");
    const anyCoarsePointerMedia = window.matchMedia("(any-pointer: coarse)");

    const syncMobileTouchViewport = () => {
      setIsMobileTouchViewport(
        mobileViewportMedia.matches &&
          (coarsePointerMedia.matches || anyCoarsePointerMedia.matches),
      );
    };

    syncMobileTouchViewport();
    mobileViewportMedia.addEventListener("change", syncMobileTouchViewport);
    coarsePointerMedia.addEventListener("change", syncMobileTouchViewport);
    anyCoarsePointerMedia.addEventListener("change", syncMobileTouchViewport);

    return () => {
      mobileViewportMedia.removeEventListener("change", syncMobileTouchViewport);
      coarsePointerMedia.removeEventListener("change", syncMobileTouchViewport);
      anyCoarsePointerMedia.removeEventListener(
        "change",
        syncMobileTouchViewport,
      );
    };
  }, []);

  useEffect(() => {
    // AIRA's versioned upload manifests were verified in R2. Do not delay its
    // first pano behind a metadata scan of every other room and balcony.
    // resolvePano still checks real metadata for each panorama when selected.
    if (getVerifiedInteriorNodeIds(allNodes, verifiedNodeIds)) return;
    let cancelled = false;

    const hydrateAvailableNodes = async () => {
      const candidates = allNodes.map((item) => {
        const { panoId, baseUrl } = getInteriorPanoSource(
          item.id, item.image_filename, {}, isBareShellMode,
          configuredBalconyNodeIds.has(item.id), panoBases,
        );
        return { item, panoId, baseUrl };
      });
      // Batch authorization once, then let the asset store retain parsed metadata.
      await getSignedAssetUrls(candidates.map(({ panoId, baseUrl }) => `${baseUrl}${panoId}/meta.json`));
      if (cancelled) return;
      const limit = pLimit(isSlowNetwork ? 2 : 6);
      const availability = await Promise.allSettled(candidates.map(({ item, panoId, baseUrl }) =>
        limit(async () => {
          if (cancelled) return null;
          const meta = await getAssetStoreForBaseUrl(baseUrl).getMeta(panoId);
          return canUseTiledPanorama(meta) ? { id: item.id, panoFolderId: panoId } : null;
        }),
      ));

      if (cancelled) {
        return;
      }

      const nextFolders: Record<string, string> = {};
      const nextIds = new Set<string>();

      availability.forEach((result) => {
        if (result.status === "fulfilled" && result.value) {
          nextIds.add(result.value.id);
          nextFolders[result.value.id] = result.value.panoFolderId;
        }
      });

      setAvailablePanoFolders((previous) =>
        Object.keys(previous).length === Object.keys(nextFolders).length &&
        Object.entries(nextFolders).every(([id, folder]) => previous[id] === folder)
          ? previous : nextFolders,
      );
      setAvailableNodeIds((previous) => previous?.size === nextIds.size &&
        [...nextIds].every((id) => previous.has(id)) ? previous : nextIds);

    };

    void hydrateAvailableNodes().catch((error) => {
      if (!cancelled) {
        console.error("Failed to load interior panorama metadata:", error);
        setViewerError("Unable to load walkthrough. Please refresh to try again.");
      }
    });

    return () => {
      cancelled = true;
    };
  }, [allNodes, configuredBalconyNodeIds, getAssetStoreForBaseUrl, isBareShellMode, isSlowNetwork, panoBases, verifiedNodeIds]);

  useEffect(() => {
    activeNodeIdRef.current = activeNodeId;
  }, [activeNodeId]);

  useEffect(() => {
    const host = viewerHostRef.current;
    if (!host) {
      return;
    }

    const handleWheel = (event: WheelEvent) => {
      if (event.ctrlKey || isTransitioning) {
        return;
      }

      const bindings = bindingsRef.current;
      const viewer = bindings?.viewer;
      if (!viewer) {
        return;
      }

      const wheelDelta = getWheelPixelDelta(event);
      const horizontalDelta =
        Math.abs(wheelDelta.x) >= Math.abs(wheelDelta.y) * 0.55
          ? wheelDelta.x
          : event.shiftKey
            ? wheelDelta.y
            : 0;

      if (Math.abs(horizontalDelta) < 0.5) {
        return;
      }

      event.preventDefault();

      const position = viewer.getPosition();
      const nextYaw = wrapAngleRad(
        position.yaw +
          horizontalDelta * TRACKPAD_PANO_YAW_RADIANS_PER_PIXEL,
      );

      viewer.rotate({
        yaw: nextYaw,
        pitch: position.pitch,
      });
    };

    host.addEventListener("wheel", handleWheel, { passive: false });

    return () => {
      host.removeEventListener("wheel", handleWheel);
    };
  }, [isTransitioning]);

  useEffect(() => {
    currentNodeIdRef.current = currentNodeId;
  }, [currentNodeId]);

  useEffect(() => {
    isDimensionsVisibleRef.current = isDimensionsVisible;
  }, [isDimensionsVisible]);

  useEffect(() => {
    const bindings = bindingsRef.current;

    if (!bindings || !currentNodeId) {
      return;
    }

    syncNodeMarkers(bindings.viewer, currentNodeId);
  }, [currentNodeId, isDimensionsVisible, isBareShellMode, syncNodeMarkers]);

  useEffect(() => {
    if (typeof navigator === "undefined") {
      return;
    }

    const nav = navigator as Navigator & {
      connection?: NetworkInformationLike;
      mozConnection?: NetworkInformationLike;
      webkitConnection?: NetworkInformationLike;
    };
    const connection = nav.connection ?? nav.mozConnection ?? nav.webkitConnection;

    if (!connection) {
      return;
    }

    const updateSlowNetworkState = () => {
      const effectiveType = connection.effectiveType?.toLowerCase() ?? "";
      setIsSlowNetwork(
        Boolean(connection.saveData) ||
          effectiveType === "slow-2g" ||
          effectiveType === "2g" ||
          effectiveType === "3g",
      );
    };

    updateSlowNetworkState();
    connection.addEventListener?.("change", updateSlowNetworkState);

    return () => {
      connection.removeEventListener?.("change", updateSlowNetworkState);
    };
  }, []);

  useEffect(() => {
    // Update motion options in place, rather than destroying/reloading WebGL
    // whenever touch detection, orientation or connection information changes.
    viewerProfileRef.current = { moveSpeed: interiorViewerMoveSpeed, moveInertia: interiorViewerMoveInertia,
      transitionSpeed: interiorNodeTransitionSpeed };
    bindingsRef.current?.viewer.setOptions({ moveSpeed: interiorViewerMoveSpeed, moveInertia: interiorViewerMoveInertia });
  }, [interiorNodeTransitionSpeed, interiorViewerMoveInertia, interiorViewerMoveSpeed]);

  useEffect(() => {
    const unsubscribe = viewStore.subscribe(() => {
      // Diagnostic attribute without a React render of the tour/minimaps.
      if (sectionRef.current) sectionRef.current.dataset.interiorYaw = String(viewStore.getSnapshot().yaw);
    });
    return () => { unsubscribe(); viewStore.cancel(); };
  }, [viewStore]);

  useEffect(() => {
    const viewer = bindingsRef.current?.viewer;
    const node = graph.byId[currentNodeId];
    if (!viewer || !node || isTransitioning || isTurningView || !readyPanoramaVersion) return;
    const runId = ++warmupRunRef.current;

    const warmNeighbors = async (shouldContinue: () => boolean) => {
      const position = viewer.getPosition();
      const targets = getViewRelativeNavigationTargets(graph, node, position.yaw, panoOnly,
        blockedNavigationPairKeys, additionalNavigationPairs, navigationYawOverrides, maxDirectionAngle);
      const connected = getConnectedNavigationCandidates(graph, node, blockedNavigationPairKeys, additionalNavigationPairs);
      const guidedForward = doorwayNavigation ? getDoorwayForwardLink(doorwayNavigation, node.id, position) : null;
      const prioritizedIds = doorwayNavigation
        ? [guidedForward?.toId, ...doorwayNavigation.links.filter(link => link.fromId === node.id).map(link => link.toId)]
        : [targets.forward.node?.id, ...connected.map((neighbor) => neighbor.id)];
      const ids = [...new Set(prioritizedIds
        .filter((id): id is string => Boolean(id)))].slice(0, isSlowNetwork || isMobileTouchViewport ? 1 : 2);
      for (const id of ids) {
        if (!shouldContinue()) return;
        try {
          const resolved = await resolvePano(id, { preferTiles: !isSlowNetwork });
          if (!shouldContinue()) return;
          // Use PSV's decoded-image cache, including the same panorama cache key.
          await viewer.textureLoader.loadImage(resolved.previewUrl, undefined, resolved.previewUrl);
          if (!shouldContinue() || isSlowNetwork) continue;
          const target = graph.byId[id];
          const arrival = doorwayNavigation ? getDoorwayArrivalView(doorwayNavigation, node.id, id, position) : null;
          const yaw = arrival?.yaw ?? (preserveViewDirection
            ? preserveViewYawBetweenNodes(node, target, position.yaw) : 0);
          const tiles = selectPriorityTiles(resolved.panoId, resolved.meta, resolved.baseUrl,
            { yaw, pitch: arrival?.pitch ?? (preserveViewDirection ? position.pitch : 0), zoom: viewer.getZoomLevel() }, isMobileTouchViewport ? 2 : 4);
          const panorama = resolved.panorama;
          const tileLimit = pLimit(2);
          await Promise.allSettled(tiles.map((tile) => tileLimit(async () => {
            if (!shouldContinue() || typeof panorama === "string") return;
            const url = panorama.tileUrl(tile.col, tile.row);
            if (url) await viewer.textureLoader.loadImage(url, undefined, resolved.previewUrl);
          })));
        } catch (error) {
          if (shouldContinue()) console.debug("Interior neighbor prefetch skipped:", error);
        }
      }
    };
    // Do not compete with dragging, foreground navigation or hidden tabs.
    // A cancelled request may finish, but cannot enqueue more speculative work.
    const warmup = createIdlePanoWarmup({
      run: warmNeighbors,
      canRun: () => !document.hidden && !navigationInFlightRef.current && !turningViewRef.current &&
        warmupRunRef.current === runId && bindingsRef.current?.viewer === viewer,
      schedule: callback => {
        const timer = globalThis.setTimeout(callback, isSlowNetwork ? 1200 : 800);
        return () => globalThis.clearTimeout(timer);
      },
    });
    const unsubscribe = viewStore.subscribe(warmup.request);
    document.addEventListener("visibilitychange", warmup.request);
    warmup.request();
    return () => {
      unsubscribe(); warmup.cancel();
      document.removeEventListener("visibilitychange", warmup.request);
    };
  }, [additionalNavigationPairs, blockedNavigationPairKeys, currentNodeId, graph, isSlowNetwork,
    isTransitioning, isTurningView, navigationYawOverrides, panoOnly, preserveViewDirection, readyPanoramaVersion, resolvePano, maxDirectionAngle, doorwayNavigation, isMobileTouchViewport, viewStore]);

  useEffect(() => {
    if (!viewerHostRef.current || !graph.nodes.length) {
      return;
    }

    let disposed = false;
    let initTimer: ReturnType<typeof globalThis.setTimeout> | null = null;
    let detachMarkerSelectListener: (() => void) | null = null;
    let detachViewerListeners: (() => void) | null = null;
    let ownedViewer: Viewer | undefined;

    const initializeViewer = async () => {
      const startNodeId = currentNodeIdRef.current;
      if (disposed || !viewerHostRef.current) return;

      setViewerError(null);
      viewerHostRef.current.replaceChildren();
      const profile = viewerProfileRef.current;
      const initialView = doorwayNavigation?.defaultViews[startNodeId] ?? { yaw: 0, pitch: 0 };
      const initialArrivalPlan = arrivalMotion.prepare(initialView, { allowTravel: false });
      pendingArrivalRef.current = { nodeId: startNodeId, plan: initialArrivalPlan, reveal: true };

      const viewer = new Viewer({
        container: viewerHostRef.current,
        adapter: EquirectangularTilesAdapter.withConfig({
          resolution: INTERIOR_SPHERE_RESOLUTION,
          showErrorTile: false,
          baseBlur: true,
          antialias: true,
        }),
        navbar: false,
        touchmoveTwoFingers: false,
        mousewheelCtrlKey: false,
        defaultYaw: initialArrivalPlan.start.yaw,
        defaultPitch: initialArrivalPlan.start.pitch,
        defaultZoomLvl: DEFAULT_ZOOM,
        minFov: INTERIOR_MIN_FOV,
        maxFov: INTERIOR_MAX_FOV,
        moveSpeed: profile.moveSpeed,
        moveInertia: profile.moveInertia,
        rendererParameters: {
          antialias: true,
          powerPreference: "high-performance",
        },
        plugins: [
          MarkersPlugin,
          ...(canUseDeviceOrientation() ? [GyroscopePlugin] : []),
        //    AutorotatePlugin.withConfig({
        //     autorotatePitch: '5deg',
        //     autostartDelay: 9000,
        // }),
          VirtualTourPlugin.withConfig({
            positionMode: "manual",
            renderMode: "3d",
            dataMode: "server",
            getNode: async (nodeId: string) => {
              const node = graph.byId[nodeId];
              if (!node) throw new Error(`Unknown interior node: ${nodeId}`);
              return buildTourNode(node, { preferTiles: true });
            },
            preload: false,
            transitionOptions: (to, from) => {
              const balconyBoundary = isUnitBalconyNode(to.id) || isUnitBalconyNode(from?.id ?? "");
              let arrival = pendingArrivalRef.current;
              if (arrival?.nodeId !== to.id) {
                const position = viewer.getPosition();
                const fromNode = from ? graph.byId[from.id] : undefined;
                const toNode = graph.byId[to.id];
                const target = isUnitBalconyNode(to.id) ? { yaw: 0, pitch: 0 }
                  : doorwayNavigation?.defaultViews[to.id] ?? (fromNode && toNode && preserveViewDirection
                    ? { yaw: preserveViewYawBetweenNodes(fromNode, toNode, position.yaw), pitch: position.pitch }
                    : position);
                const plan = arrivalMotion.prepare(target, { allowTravel: !balconyBoundary });
                arrival = { nodeId: to.id, plan, reveal: balconyBoundary };
                pendingArrivalRef.current = arrival;
              }
              return {
                // Do not blend unrestricted indoor views across balcony glass.
                // Reveal the constrained image itself instead, without turning it.
                effect: balconyBoundary ? "none" : "fade",
                showLoader: false,
                speed: arrival.plan.fadeMs,
                rotation: false,
                rotateTo: arrival.plan.start,
              };
            },
            linksOnCompass: false,
          }),
        ],
      });
      ownedViewer = viewer;
      viewer.renderer.setCustomRenderer(renderer => arrivalMotion.createRenderer(renderer));

      const virtualTour = viewer.getPlugin<VirtualTourPlugin>(VirtualTourPlugin);
      const detachBalconyLimits = installBalconyViewLimits(viewer);
      const handleNodeChanged = ({ node }: { node: VirtualTourNode }) => {
        if (disposed) return;
        const pendingNodeView = pendingNodeViewRef.current;
        const arrival = pendingArrivalRef.current;
        if (pendingNodeView && arrival?.nodeId !== node.id) {
          viewer.rotate(pendingNodeView);
        }
        pendingNodeViewRef.current = null;
        syncNodeMarkers(viewer, node.id);
        activeNodeIdRef.current = node.id;
        currentNodeIdRef.current = node.id;
        viewStore.update(viewer.getPosition(), true);
        setActiveNodeId(node.id);
        navigationInFlightRef.current = false;
        setReadyPanoramaVersion((version) => version + 1);
        setViewerError(null);
        setIsTransitioning(false);
        if (arrival?.nodeId === node.id) {
          pendingArrivalRef.current = null;
          arrivalMotion.play(viewer, arrival.plan, arrival.reveal ? viewerHostRef.current ?? undefined : undefined);
        }
      };
      const handlePanoramaError = () => {
        if (disposed) return;
        arrivalMotion.cancel();
        pendingArrivalRef.current = null;
        navigationInFlightRef.current = false;
        setViewerError("Panorama failed to load.");
        setIsTransitioning(false);
      };
      const handlePositionUpdated = (event: Event) => {
        const position = (event as Event & { position?: Position }).position;
        if (!position || disposed) return;
        viewStore.update(position);
      };
      const handleMarkerSelect = (event: Event) => {
        const targetNodeId = (
          event as Event & { marker?: { data?: { targetNodeId?: string } } }
        ).marker?.data?.targetNodeId;

        if (targetNodeId) {
          void goToNodeRef.current(targetNodeId);
        }
      };

      virtualTour.addEventListener(virtualTourEvents.NodeChangedEvent.type, handleNodeChanged);
      viewer.addEventListener(viewerEvents.PanoramaErrorEvent.type, handlePanoramaError);
      viewer.addEventListener(viewerEvents.PositionUpdatedEvent.type, handlePositionUpdated);
      detachViewerListeners = () => {
        detachBalconyLimits();
        virtualTour.removeEventListener(virtualTourEvents.NodeChangedEvent.type, handleNodeChanged);
        viewer.removeEventListener(viewerEvents.PanoramaErrorEvent.type, handlePanoramaError);
        viewer.removeEventListener(viewerEvents.PositionUpdatedEvent.type, handlePositionUpdated);
      };
      const markersPlugin = viewer.getPlugin<MarkersPlugin>(MarkersPlugin);
      markersPlugin?.addEventListener(
        markerEvents.SelectMarkerEvent.type,
        handleMarkerSelect,
      );
      detachMarkerSelectListener = () => {
        markersPlugin?.removeEventListener(
          markerEvents.SelectMarkerEvent.type,
          handleMarkerSelect,
        );
      };

      bindingsRef.current = { viewer };
      await virtualTour.setCurrentNode(startNodeId, { effect: "none", rotation: false, rotateTo: initialArrivalPlan.start });
    };

    initTimer = globalThis.setTimeout(() => {
      void initializeViewer().catch((error) => {
        if (disposed) return;
        navigationInFlightRef.current = false;
        console.error("Failed to initialize interior pano viewer:", error);
        setViewerError("Viewer failed to initialize.");
        setIsTransitioning(false);
      });
    }, 0);

    return () => {
      disposed = true;
      arrivalMotion.cancel();
      pendingArrivalRef.current = null;
      if (initTimer) {
        globalThis.clearTimeout(initTimer);
      }

      viewStore.cancel();
      detachViewerListeners?.();
      if (ownedViewer) {
        detachMarkerSelectListener?.();
        ownedViewer.destroy();
        if (bindingsRef.current?.viewer === ownedViewer) bindingsRef.current = null;
      }
    };
  }, [
    arrivalMotion,
    buildTourNode,
    graph,
    syncNodeMarkers,
    doorwayNavigation,
    preserveViewDirection,
    viewStore,
  ]);

  if (availableNodeIds === null) {
    return (
      <div className="flex h-full items-center justify-center rounded-[2rem] border border-white/10 bg-black/30 text-white/70">
        {viewerError ?? "Loading Walkthrough. Please Wait"}
      </div>
    );
  }

  if (!graph.nodes.length) {
    return (
      <div className="flex h-full items-center justify-center rounded-[2rem] border border-white/10 bg-black/30 text-white/70">
        No interior panoramas found.
      </div>
    );
  }

  const desktopMinimapActionClassName = `${uiFont.className} mt-3 flex w-full items-center justify-center gap-2 rounded-[1.1rem] border border-white/38 bg-white/[0.07] px-4 py-2.5 text-[10px] font-semibold uppercase tracking-[0.22em] text-white shadow-[0_12px_28px_rgba(0,0,0,0.14)] backdrop-blur-xl transition hover:border-white/58 hover:bg-white/[0.13]`;
  const compactMinimapActionClassName = `${uiFont.className} pointer-events-auto mt-2 flex min-h-11 w-full touch-manipulation items-center justify-center gap-1.5 overflow-hidden rounded-xl border border-white/45 bg-[linear-gradient(135deg,rgba(255,255,255,0.18),rgba(18,24,30,0.42))] px-2 py-2 text-[9px] font-semibold uppercase tracking-[0.12em] text-white backdrop-blur-xl backdrop-saturate-150 transition hover:border-white/65 hover:bg-[linear-gradient(135deg,rgba(255,255,255,0.24),rgba(18,24,30,0.5))]`;
  const backToMasterplanButton = (compact = false) => backToMasterplanHref ? (
    <Link
      href={backToMasterplanHref}
      className={`${compact ? compactMinimapActionClassName : desktopMinimapActionClassName} pointer-events-auto focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white`}
    >
      <FiArrowLeft aria-hidden="true" className={compact ? "h-3.5 w-3.5 shrink-0" : "h-4 w-4 shrink-0"} />
      <span>Back to Masterplan</span>
    </Link>
  ) : null;

  return (
    <section
      ref={sectionRef}
      data-interior-mode={isBareShellMode ? "bare-shell" : "furnished"}
      data-interior-yaw={viewStore.getSnapshot().yaw}
      data-interior-node={currentNodeId}
      data-interior-ready={!isTransitioning}
      className={`interior-pano-walkthrough relative isolate h-full w-full overflow-hidden rounded-[2.25rem] border border-white/10 bg-black text-white  ${className ?? ""}`}
    >
      {showDeveloperInfo && INTERIOR_PANO_DEV_TOOL_ENABLED && activeNode ? (
        <aside
          aria-label="Current panorama developer information"
          style={forceBareShell ? { bottom: "12rem" } : showPointNavigation ? { bottom: "15rem" } : undefined}
          className="interior-pano-dev-overlay absolute bottom-4 left-4 z-30 max-w-[calc(100%-2rem)] select-text rounded-xl border border-white/20 bg-black/70 px-3 py-2 font-mono text-[11px] leading-5 text-white backdrop-blur-md"
        >
          <div className="text-[10px] uppercase tracking-wider text-amber-200">
            Pano dev · {buildNodeModeLabel(isBareShellMode)}
          </div>
          <div className="break-all">Pano: {activeNode.imageFilename}</div>
          <div className="break-all text-white/65">Node: {activeNode.id}</div>
        </aside>
      ) : null}

      {/* {walkthroughContext.flatNumber ? (
        <div className="pointer-events-none absolute inset-x-4 top-4 z-30 flex justify-center sm:top-5">
          <div className={`${uiFont.className} rounded-[1.35rem] border border-white/16 bg-[rgba(14,20,27,0.58)] px-4 py-3 text-center text-white shadow-[0_18px_40px_rgba(0,0,0,0.22)] backdrop-blur-2xl`}>
            <div className="text-[10px] uppercase tracking-[0.26em] text-white/56">
              Requested Residence
            </div>
            <div className="mt-1 text-sm font-semibold tracking-[0.04em] text-white">
              Flat {walkthroughContext.flatNumber}
              {walkthroughContext.tower ? ` • ${walkthroughContext.tower}` : ""}
              {walkthroughContext.floorLabel
                ? ` • Floor ${walkthroughContext.floorLabel}`
                : ""}
              {walkthroughContext.bhk ? ` • ${walkthroughContext.bhk} BHK` : ""}
            </div>
            <div className="mt-1 text-[10px] uppercase tracking-[0.2em] text-white/45">
              Representative walkthrough
            </div>
          </div>
        </div>
      ) : null} */}

      <div className="absolute inset-0">
        <div
          ref={viewerHostRef}
          className="h-full w-full select-none [touch-action:none] [-webkit-user-drag:none] [-webkit-user-select:none]"
        />
        <div className="pointer-events-none absolute inset-0 bg-[linear-gradient(180deg,rgba(11,18,24,0.18)_0%,rgba(11,18,24,0.03)_22%,rgba(11,18,24,0.05)_68%,rgba(11,18,24,0.22)_100%)]" />
        <div
          className={`pointer-events-none absolute inset-0 bg-black/10 transition-opacity duration-200 ${
            isTransitioning ? "opacity-100" : "opacity-0"
          }`}
        />
        {viewerError ? (
          <div className="pointer-events-none absolute inset-x-4 top-20 z-20 flex justify-center sm:top-28">
            <div className={`${uiFont.className} rounded-full border border-[#ffb3b3]/30 bg-[rgba(38,10,10,0.58)] px-4 py-2 text-xs font-medium tracking-[0.12em] text-[#ffd4d4] backdrop-blur-xl`}>
              {viewerError}
            </div>
          </div>
        ) : null}
      </div>

      <div className="pointer-events-none absolute left-0 top-0 z-30 flex flex-col gap-2 p-3 sm:p-6">
        {!panoOnly ? (
          <button
            type="button"
            aria-label="Open room index"
            // Keep the menu implementation available, but hide its walkthrough trigger.
            style={{ display: "none" }}
            onClick={() => setIsMenuOpen(true)}
            className="pointer-events-auto flex h-12 w-12 items-center justify-center rounded-[1.2rem] border border-white/24 bg-[linear-gradient(180deg,rgba(255,255,255,0.14),rgba(189,202,211,0.06))] text-white shadow-[0_16px_34px_rgba(0,0,0,0.22)] backdrop-blur-2xl transition hover:border-white/34 hover:bg-white/12"
          >
            <Menu className="h-5 w-5" />
          </button>
        ) : null}
      </div>

      {showMinimap ? (
        <div style={isUnitMinimap ? { width: `min(20rem, 30vw, calc((100dvh - 15rem) * ${minimapAspect}))` } : undefined} className="interior-minimap-desktop pointer-events-none absolute right-4 top-[1.5rem] z-30 hidden w-[400px] lg:block 2xl:right-6 2xl:top-[2rem] 2xl:w-[460px]">
        <div className={isUnitMinimap ? "pointer-events-auto w-full" : panoOnly ? "pointer-events-auto ml-auto w-[320px] 2xl:w-[360px]" : "pointer-events-auto rounded-[1.6rem] p-3"}>
          {showFloorPlan && minimap && minimapImage ? <InteriorFloorPlanMinimap
            image={minimapImage}
            points={minimapPoints}
            densePoints={minimap.densePoints}
            isTransitioning={isTransitioning}
            onPointSelect={(nodeId) => {
              setPreferredFrame(null);
              void goToNode(nodeId);
            }}
            isCalibrationMode={isMinimapCalibrationMode}
            onPointMove={handleMinimapPointMove}
            className={isUnitMinimap ? "w-full" : panoOnly ? "ml-auto w-[320px] 2xl:w-[360px]" : "mx-auto mb-3 w-[210px] 2xl:w-[280px]"}
          /> : null}
          {backToMasterplanButton()}

          {isMinimapCalibrationMode ? (
            <div className={`${uiFont.className} ml-auto mt-3 w-full rounded-xl border border-amber-100/30 bg-black/55 px-3 py-2 text-[10px] font-semibold uppercase tracking-[0.14em] text-amber-50 backdrop-blur-xl`}>
              <div>Calibration mode: drag any dot.</div>
              <div className="mt-2 flex gap-2 normal-case tracking-normal">
                <button
                  type="button"
                  onClick={copyMinimapCalibration}
                  className="rounded-lg border border-white/25 bg-white/10 px-2 py-1 text-white transition hover:bg-white/20"
                >
                  Copy placed dots
                </button>
                <button
                  type="button"
                  onClick={() => setCalibratedMinimapPointPositions({})}
                  className="rounded-lg border border-white/18 px-2 py-1 text-white/78 transition hover:bg-white/10"
                >
                  Reset
                </button>
              </div>
            </div>
          ) : null}

          {showModeToggle ? <button
            type="button"
            onClick={handleModeToggle}
            className={desktopMinimapActionClassName}
          >
            {isBareShellMode ? <Sofa className="h-4 w-4" /> : <BedDouble className="h-4 w-4" />}
            {isBareShellMode ? "View Furnished" : "View Bare Shell"}
          </button> : null}

          {canShowDimensions ? <button
            type="button"
            onClick={handleDimensionsToggle}
            aria-pressed={isDimensionsVisible}
            style={dimensionMarkers ? { backgroundColor: "rgba(26,34,29,0.78)" } : undefined}
            className={`${uiFont.className} mt-3 flex w-full items-center justify-center rounded-[1.25rem] border px-4 py-3 text-[11px] font-semibold uppercase tracking-[0.24em] shadow-[0_16px_32px_rgba(0,0,0,0.2)] backdrop-blur-2xl transition ${
              isDimensionsVisible
                ? "border-[#ecd1a0]/40 bg-[linear-gradient(180deg,rgba(255,244,224,0.22),rgba(206,175,120,0.12))] text-[#fff3da] hover:border-[#f3dbb0]/54 hover:bg-[linear-gradient(180deg,rgba(255,244,224,0.26),rgba(206,175,120,0.16))]"
                : "border-white/18 bg-[linear-gradient(180deg,rgba(255,255,255,0.1),rgba(171,188,196,0.05))] text-white hover:border-white/30 hover:bg-white/12"
            }`}
          >
            {isDimensionsVisible ? "Hide Dimensions" : "Show Dimensions"}
          </button> : null}

        </div>
        </div>
      ) : null}

      {showMinimap ? (
        <div style={isUnitMinimap ? { width: `min(15rem, 44vw, calc((100dvh - 16rem) * ${minimapAspect}))` } : undefined} className="interior-minimap-compact pointer-events-auto absolute right-3 top-3 z-30 w-[min(12rem,calc(100%-1.5rem))] overflow-y-auto overscroll-contain sm:w-60 lg:hidden">
          {showFloorPlan && minimap && minimapImage ? <InteriorFloorPlanMinimap
            image={minimapImage}
            points={minimapPoints}
            densePoints={minimap.densePoints}
            isTransitioning={isTransitioning}
            onPointSelect={(nodeId) => {
              setPreferredFrame(null);
              void goToNode(nodeId);
            }}
            isCalibrationMode={isMinimapCalibrationMode}
            onPointMove={handleMinimapPointMove}
            className="w-full"
          /> : null}
          {backToMasterplanButton(true)}
          {isMinimapCalibrationMode ? (
            <div className={`${uiFont.className} pointer-events-auto mt-2 w-full rounded-lg border border-amber-100/30 bg-black/55 px-2 py-1.5 text-[9px] font-semibold uppercase tracking-[0.1em] text-amber-50 backdrop-blur-xl`}>
              <div>Drag dots, then copy.</div>
              <div className="mt-1 flex gap-1.5 normal-case tracking-normal">
                <button
                  type="button"
                  onClick={copyMinimapCalibration}
                  className="rounded-md border border-white/25 bg-white/10 px-1.5 py-1 text-white"
                >
                  Copy placed dots
                </button>
                <button
                  type="button"
                  onClick={() => setCalibratedMinimapPointPositions({})}
                  className="rounded-md border border-white/18 px-1.5 py-1 text-white/78"
                >
                  Reset
                </button>
              </div>
            </div>
          ) : null}
          {showModeToggle ? (
            <button
              type="button"
              onClick={handleModeToggle}
              className={compactMinimapActionClassName}
            >
              {isBareShellMode ? <Sofa className="h-3.5 w-3.5" /> : <BedDouble className="h-3.5 w-3.5" />}
              {isBareShellMode ? "View Furnished" : "View Bare Shell"}
            </button>
          ) : null}
          {canShowDimensions ? (
            <button
              type="button"
              onClick={handleDimensionsToggle}
              aria-pressed={isDimensionsVisible}
              className={`${uiFont.className} pointer-events-auto mt-2 flex min-h-11 w-full touch-manipulation items-center justify-center overflow-hidden rounded-xl border px-2 py-2 text-[9px] font-semibold uppercase tracking-[0.12em] text-white backdrop-blur-xl backdrop-saturate-150 transition ${
                isDimensionsVisible
                  ? "border-[#ecd1a0]/65 bg-[linear-gradient(135deg,rgba(236,209,160,0.28),rgba(55,43,24,0.5))]"
                  : "border-white/45 bg-[linear-gradient(135deg,rgba(255,255,255,0.18),rgba(18,24,30,0.42))] hover:border-white/65 hover:bg-[linear-gradient(135deg,rgba(255,255,255,0.24),rgba(18,24,30,0.5))]"
              }`}
            >
              {isDimensionsVisible ? "Hide Dimensions" : "Show Dimensions"}
            </button>
          ) : null}
        </div>
      ) : null}

      {!panoOnly && isMenuOpen ? (
        <div className="absolute inset-0 z-40 flex pointer-events-auto">
          <button
            type="button"
            aria-label="Close room index"
            onClick={() => setIsMenuOpen(false)}
            className="absolute inset-0 bg-[rgba(14,20,27,0.22)] transition duration-200 lg:bg-[rgba(14,20,27,0.12)]"
          />

          <div className="relative m-2 flex w-[calc(100vw-1rem)] max-h-[calc(100dvh-1rem)] self-start flex-col border-r border-white/14 bg-[linear-gradient(180deg,rgba(144,155,164,0.16)_0%,rgba(116,127,136,0.1)_100%)] p-4 text-white shadow-[0_24px_64px_rgba(0,0,0,0.16)] backdrop-blur-[24px] transition duration-300 sm:m-4 sm:w-[28rem] sm:max-h-[calc(100dvh-2rem)] lg:mb-6 lg:ml-6 lg:mr-0 lg:mt-24 lg:w-[24rem] lg:max-h-[min(58dvh,calc(100dvh-8rem))] lg:overflow-hidden lg:rounded-[2rem] lg:border lg:border-white/18 lg:bg-[linear-gradient(180deg,rgba(165,176,184,0.18)_0%,rgba(120,134,142,0.12)_100%)] 2xl:max-h-[min(60dvh,calc(100dvh-8rem))]">
            <div className="flex items-start justify-between gap-4">
              <div>
                <div className={`${uiFont.className} text-[10px] uppercase tracking-[0.32em] text-white/55`}>
                  {buildNodeModeLabel(isBareShellMode)}
                </div>
                <div className={`${editorialFont.className} mt-2 text-[2rem] leading-none text-white`}>
                  Rooms
                </div>
                {/* <p className={`${uiFont.className} mt-2 max-w-[18rem] text-sm leading-5 text-white/72`}>
                  Browse rooms from a very light glass panel and jump instantly to any panorama.
                </p> */}
              </div>
              <button
                type="button"
                aria-label="Close room index"
                onClick={() => setIsMenuOpen(false)}
                className="flex h-11 w-11 items-center justify-center rounded-[1rem] border border-white/18 bg-white/10 text-white transition hover:border-white/28 hover:bg-white/14"
              >
                <X className="h-4.5 w-4.5" />
              </button>
            </div>

            <div className="mt-5 lg:hidden">
              <div className="mx-auto w-full max-w-[16rem] rounded-[1.45rem] sm:max-w-[18rem]">
                <button
                  type="button"
                  onClick={handleModeToggle}
                  className={`${uiFont.className} mt-3 flex w-full items-center justify-center gap-2 rounded-[1.15rem] border border-white/22 bg-[linear-gradient(180deg,rgba(255,255,255,0.12),rgba(171,188,196,0.06))] px-4 py-3 text-[11px] font-semibold uppercase tracking-[0.24em] text-white shadow-[0_14px_28px_rgba(0,0,0,0.16)] backdrop-blur-2xl transition hover:border-white/34 hover:bg-white/12`}
                >
                  {isBareShellMode ? <Sofa className="h-4 w-4" /> : <BedDouble className="h-4 w-4" />}
                  {isBareShellMode ? "View Furnished" : "View Bare Shell"}
                </button>

                {canShowDimensions ? <button
                  type="button"
                  onClick={handleDimensionsToggle}
                  className={`${uiFont.className} mt-3 flex w-full items-center justify-center rounded-[1.15rem] border px-4 py-3 text-[11px] font-semibold uppercase tracking-[0.24em] shadow-[0_14px_28px_rgba(0,0,0,0.16)] backdrop-blur-2xl transition ${
                    isDimensionsVisible
                      ? "border-[#ecd1a0]/40 bg-[linear-gradient(180deg,rgba(255,244,224,0.22),rgba(206,175,120,0.12))] text-[#fff3da] hover:border-[#f3dbb0]/54 hover:bg-[linear-gradient(180deg,rgba(255,244,224,0.26),rgba(206,175,120,0.16))]"
                      : "border-white/18 bg-[linear-gradient(180deg,rgba(255,255,255,0.1),rgba(171,188,196,0.05))] text-white hover:border-white/30 hover:bg-white/12"
                  }`}
                >
                  {isDimensionsVisible ? "Hide Dimensions" : "Show Dimensions"}
                </button> : null}
              </div>
            </div>

            <div
              ref={setRoomMenuScrollAreaNode}
              className="custom-scrollbar mt-5 min-h-0 overflow-y-auto overscroll-contain pr-2 snap-y snap-mandatory"
              style={
                roomMenuViewportHeight
                  ? { height: `${roomMenuViewportHeight}px` }
                  : undefined
              }
            >
              <div ref={setRoomMenuListNode} className="space-y-3 pb-2">
                {menuRooms.map((room, index) => {
                  const isActive = room.id === currentNodeId;
                  return (
                    <button
                      key={room.id}
                      ref={index === 0 ? setRoomMenuFirstItemNode : undefined}
                      type="button"
                      onClick={() => {
                        setIsMenuOpen(false);
                        setPreferredFrame(null);
                        void goToNode(room.id);
                      }}
                      className={`group flex w-full snap-start snap-always items-center gap-3 rounded-[1.4rem] border p-2.5 text-left shadow-[0_12px_30px_rgba(0,0,0,0.1)] transition ${
                        isActive
                          ? "border-[#7fd9d5]/34 bg-[linear-gradient(135deg,rgba(175,223,223,0.16),rgba(88,122,131,0.12))]"
                          : "border-white/14 bg-[linear-gradient(135deg,rgba(255,255,255,0.08),rgba(181,197,204,0.05))] hover:border-white/22 hover:bg-white/10"
                      }`}
                    >
                      <div className="relative h-20 w-24 shrink-0 overflow-hidden rounded-[1rem] border border-white/18 bg-white/8">
                        <NextImage
                          src={
                            signedMenuRoomImages[room.image] ??
                            "data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///ywAAAAAAQABAAACAUwAOw=="
                          }
                          alt={room.label}
                          fill
                          sizes="96px"
                          unoptimized
                          className="object-cover object-center transition duration-300 group-hover:scale-[1.03]"
                        />
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="text-[15px] font-semibold text-white">{room.label}</div>
                        <div className="mt-1 text-sm leading-5 text-white/72">
                          {isActive
                            ? "You are currently inside this room."
                            : "Tap to switch the panorama view to this room."}
                        </div>
                        <div className={`${uiFont.className} mt-2 text-[10px] uppercase tracking-[0.28em] text-white/48`}>
                          {isActive ? "Current" : "Open"}
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      ) : null}

      {showPointNavigation ? (
        <div className={pointNavigationTitle
          ? "pointer-events-auto absolute bottom-28 left-4 z-30 max-w-[calc(100%-2rem)] rounded-2xl border border-[#f5ecda]/40 bg-[#242c24]/60 px-4 py-3 text-[#faf4e8] shadow-xl backdrop-blur-xl sm:left-6 lg:bottom-8 lg:left-28"
          : "pointer-events-auto absolute bottom-24 left-3 z-30 rounded-2xl border border-white/25 bg-black/50 p-3 text-white backdrop-blur-xl sm:left-5"}>
          <label htmlFor="interior-point" className="mb-1 block text-[10px] uppercase tracking-[.16em] text-white/75">{pointNavigationTitle ?? "Panorama position"}</label>
          <select
            id="interior-point"
            aria-label="Panorama position"
            value={currentNodeId}
            disabled={isTransitioning || !nodes.length}
            onChange={(event) => { setPreferredFrame(null); void goToNode(event.target.value); }}
            className={pointNavigationTitle ? "min-h-10 max-w-[70vw] rounded-lg border border-white/20 bg-[#29322b] px-3 text-sm text-[#faf4e8] disabled:opacity-50" : "min-h-10 max-w-[40vw] rounded-lg border border-white/25 bg-[#19221e] px-3 text-sm disabled:opacity-50"}
          >
            {!nodes.length ? <option value="">Loading…</option> : nodes.map((node) => (
              <option key={node.id} value={node.id}>{nodeLabels?.[node.id] ?? getRoomLabel(node.image_filename, node.id)}</option>
            ))}
          </select>
          {pointNavigationTitle ? <p className="mt-2 text-[9px] tracking-wide text-[#e1d7c3]">Representative interior · use the plan dots to explore</p> : null}
        </div>
      ) : null}
      <InteriorNavigationControls viewStore={viewStore} graph={graph} activeNode={activeNode}
        currentNodeId={currentNodeId} doorwayNavigation={doorwayNavigation} nodeLabels={nodeLabels}
        panoOnly={panoOnly} blockedNavigationPairKeys={blockedNavigationPairKeys}
        additionalNavigationPairs={additionalNavigationPairs} navigationYawOverrides={navigationYawOverrides}
        maxDirectionAngle={maxDirectionAngle} isTransitioning={isTransitioning}
        isTurningView={isTurningView} onNavigate={navigateToDirection} />

      <style jsx global>{`
        @keyframes walkthroughMinimapPulse {
          0%,
          100% {
            opacity: 0.45;
            transform: scale(0.92);
          }

          50% {
            opacity: 0.88;
            transform: scale(1.18);
          }
        }

        .interior-pano-walkthrough .psv-navbar,
        .interior-pano-walkthrough .psv-virtual-tour-arrows {
          display: none !important;
        }

        .interior-navigation-controls {
          right: auto;
          top: auto;
          bottom: max(0.75rem, env(safe-area-inset-bottom));
          left: 50%;
          transform: translateX(-50%);
        }

        .interior-minimap-compact {
          max-height: calc(
            100% - max(0.75rem, env(safe-area-inset-bottom)) - 5.25rem
          );
        }

        .interior-direction-rail {
          border: 1px solid rgba(255, 255, 255, 0.1);
          background: rgba(3, 5, 4, 0.62);
          box-shadow:
            inset 0 1px 0 rgba(255, 255, 255, 0.07),
            0 16px 36px rgba(0, 0, 0, 0.34);
          backdrop-filter: blur(20px) saturate(1.16);
        }

        .interior-direction-button {
          border: 1px solid rgba(255, 255, 255, 0.1);
          background: rgba(4, 6, 5, 0.68);
        }

        @media (max-width: 1023px), (max-height: 850px) {
          .interior-pano-walkthrough .interior-minimap-desktop {
            display: none;
          }

          .interior-pano-walkthrough .interior-minimap-compact {
            display: block;
          }

          .interior-pano-walkthrough .interior-pano-dev-overlay {
            bottom: calc(max(0.75rem, env(safe-area-inset-bottom)) + 4.5rem);
          }
        }

        @media (hover: hover) and (pointer: fine) {
          .interior-direction-button:hover:not(:disabled) {
            border-color: rgba(255, 255, 255, 0.22);
            background: rgba(8, 11, 9, 0.72);
          }
        }
      `}</style>
    </section>
  );
}
