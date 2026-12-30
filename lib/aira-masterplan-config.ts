import "server-only";

import { readFileSync } from "node:fs";
import { join } from "node:path";
import calibration from "@/data/aira-masterplan-calibration.json";
import { readGlbNodeAnchors } from "@/lib/glb-node-anchors";
import { AIRA_MASTER_PLAN_HOTSPOT_ALLOWLIST } from "@/lib/master-plan-hotspots";
import { getOrbitPreviewMasterPlanConfig, type OrbitPreviewOptions } from "@/lib/master-plan-orbit-preview";
import { AIRA_MASTERPLAN_FALLBACK_IMAGE_KEY, AIRA_MASTERPLAN_VIDEO_KEY, AIRA_MASTERPLAN_VIDEO_FPS, AIRA_MASTERPLAN_VIDEO_FRAMES } from "@/lib/aira-masterplan-media";
import type { MasterPlanDeveloperConfig, Vector3Config } from "@/types/developer-config";

// Keep the supplied source values in mm. The existing Max camera importer
// accepts meters, then converts Max Z-up to Three Y-up millimeters once.
const millimetersToMeters = (point: Vector3Config): Vector3Config => ({
  x: point.x / 1000, y: point.y / 1000, z: point.z / 1000,
});

type DebugOptions = Pick<OrbitPreviewOptions,
  "debugModel" | "fov" | "verticalTiltDegrees" | "modelOffset" | "modelScaleMultiplier" | "modelYawOffsetDegrees">;

export function getAiraMasterPlanConfig(options: DebugOptions = {}): MasterPlanDeveloperConfig {
  // The new render uses only dummy_01/02 (named dummy_1/2 in the existing GLB).
  // Never silently reintroduce the GLB's lower dummy_003/004 into this fit.
  if (calibration.dummyAnchors.length !== 2) {
    throw new Error("AIRA masterplan calibration requires only dummy_01 and dummy_02.");
  }
  const modelBytes = readFileSync(join(process.cwd(), "public", calibration.modelAssetKey.replace(/^local:/, "")));
  const modelDummyAnchors = readGlbNodeAnchors(modelBytes, calibration.dummyAnchors.map(anchor => anchor.name));
  const config = getOrbitPreviewMasterPlanConfig({
    ...options,
    fov: options.fov ?? calibration.horizontalFovDegrees,
    verticalTiltDegrees: options.verticalTiltDegrees ?? calibration.verticalTiltDegrees,
    modelAssetKey: calibration.modelAssetKey,
    modelDummyAnchors: [modelDummyAnchors[0], modelDummyAnchors[1]],
    hotspotFrames: calibration.cameraStops.map(stop => stop.frame),
    maxMetersCalibration: {
      cameraStops: calibration.cameraStops.map(stop => ({
        frame: stop.frame,
        position: millimetersToMeters(stop.position),
        rotationDegrees: stop.rotationDegrees,
      })),
      dummyAnchors: [
        millimetersToMeters(calibration.dummyAnchors[0].position),
        millimetersToMeters(calibration.dummyAnchors[1].position),
      ],
    },
  });
  return {
    ...config,
    scrubVideoKey: AIRA_MASTERPLAN_VIDEO_KEY,
    interactionVideoKey: AIRA_MASTERPLAN_VIDEO_KEY,
    fallbackImageKey: AIRA_MASTERPLAN_FALLBACK_IMAGE_KEY,
    fps: AIRA_MASTERPLAN_VIDEO_FPS,
    totalFrames: AIRA_MASTERPLAN_VIDEO_FRAMES,
    // Cameras are already ordered by the new video's exported frame indexes.
    reverseHotspotDirection: false,
    apartmentPickingMode: "frontmost",
    hotspotAllowlist: AIRA_MASTER_PLAN_HOTSPOT_ALLOWLIST,
    inventorySource: "aira",
    hlsPath: undefined,
  };
}
