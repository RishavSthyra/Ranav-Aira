import {
  BufferGeometry, DataTexture, DoubleSide, Group, Mesh, MeshBasicMaterial,
  PlaneGeometry, RingGeometry, RGBAFormat, Vector3,
} from "three";
import { AIRA_CLUBHOUSE_PANO_BASE_PATH } from "./clubhouse-assets";
import { AIRA_EXTERIOR_PANO_BASE_PATH } from "./aira-assets";

export const GROUND_POINTER_MODEL_URL = "/models/arrow.glb";
const POINTER_HEIGHT_METRES = 0.65;
export type GroundPointerPosition = { yawDegrees: number; pitchDegrees: number; distanceMetres: number };

// Calibrated to the floor immediately in front of the clubhouse glass door.
// These are marker bearings, not replacements for the user's camera headings.
const CLUBHOUSE_ENTRANCES: Record<string, GroundPointerPosition> = {
  Exterior_PANO_Spline_F0003: { yawDegrees: 38.16, pitchDegrees: -6.48, distanceMetres: 12 },
  Exterior_PANO_Spline_F0004: { yawDegrees: 80.64, pitchDegrees: -8.1, distanceMetres: 10 },
  Exterior_PANO_Spline_F0047: { yawDegrees: 153.36, pitchDegrees: -7.2, distanceMetres: 10 },
  Exterior_PANO_Spline_F0048: { yawDegrees: -159.3, pitchDegrees: -5.4, distanceMetres: 12 },
};

const CLUBHOUSE_EXITS: Record<string, GroundPointerPosition> = {
  CLUBHOUSE_PANO_01_F0001: { yawDegrees: 179, pitchDegrees: -38.5, distanceMetres: 4 },
  CLUBHOUSE_PANO_01_F0002: { yawDegrees: -105.3, pitchDegrees: -30.42, distanceMetres: 5 },
  CLUBHOUSE_PANO_01_F0004: { yawDegrees: 76.5, pitchDegrees: -26.1, distanceMetres: 6 },
  CLUBHOUSE_PANO_01_F0016: { yawDegrees: 176, pitchDegrees: -22.5, distanceMetres: 7 },
  CLUBHOUSE_PANO_01_F0017: { yawDegrees: 176.4, pitchDegrees: -16.2, distanceMetres: 8 },
};

export function getWalkthroughDoorway(nodeId: string, assetBasePath: string) {
  const base = assetBasePath.replace(/\/$/, "");
  const position = base === AIRA_CLUBHOUSE_PANO_BASE_PATH ? CLUBHOUSE_EXITS[nodeId] : getClubhouseEntrance(nodeId, base);
  if (!position) return undefined;
  const isExit = base === AIRA_CLUBHOUSE_PANO_BASE_PATH;
  return { position, href: isExit ? "/exterior-walkthrough" : "/clubhouse-walkthrough",
    label: isExit ? "Return to exterior walkthrough" : "Enter clubhouse ground floor" };
}

export function getClubhouseEntrance(nodeId: string, assetBasePath: string) {
  return assetBasePath.replace(/\/$/, "") === AIRA_EXTERIOR_PANO_BASE_PATH ? CLUBHOUSE_ENTRANCES[nodeId] : undefined;
}

export function getGroundPointerMotion(seconds: number, reducedMotion = false) {
  const lift = reducedMotion ? 0 : (1 - Math.cos(seconds * Math.PI * 2 / 1.8)) / 2;
  return { lift: lift * 0.07, rotation: reducedMotion ? 0 : seconds * Math.PI * 2 / 5.5,
    shadowScale: 1 - lift * 0.18, shadowOpacity: 0.3 - lift * 0.1 };
}

export function createGroundPointer(source: BufferGeometry, position: GroundPointerPosition) {
  const group = new Group();
  group.name = "aira-clubhouse-entrance";
  // Tiled panoramas draw in the transparent queue. Keep all pointer parts above them.
  group.renderOrder = 20;
  const yaw = position.yawDegrees * Math.PI / 180;
  const pitch = position.pitchDegrees * Math.PI / 180;
  const distance = position.distanceMetres;
  group.position.set(-Math.sin(yaw) * Math.cos(pitch) * distance,
    Math.sin(pitch) * distance, Math.cos(yaw) * Math.cos(pitch) * distance);
  const geometry = source.clone();
  geometry.computeBoundingBox();
  const bounds = geometry.boundingBox!;
  const center = bounds.getCenter(new Vector3());
  const scale = POINTER_HEIGHT_METRES / Math.max(bounds.max.y - bounds.min.y, 0.001);
  geometry.translate(-center.x, -bounds.min.y, -center.z);
  geometry.scale(scale, scale, scale);
  const arrow = new Mesh(geometry, new MeshBasicMaterial({ color: "#ffffff", side: DoubleSide,
    transparent: true, opacity: 1, depthWrite: false, depthTest: false }));
  arrow.name = "rotating-clubhouse-arrow";
  arrow.renderOrder = 23;
  group.add(arrow);

  const pixels = new Uint8Array(64 * 64 * 4);
  for (let y = 0; y < 64; y++) for (let x = 0; x < 64; x++) {
    const radius = Math.hypot((x - 31.5) / 31.5, (y - 31.5) / 31.5);
    pixels[(y * 64 + x) * 4 + 3] = Math.round(Math.max(0, 1 - radius) ** 2 * 255);
  }
  const shadowTexture = new DataTexture(pixels, 64, 64, RGBAFormat);
  shadowTexture.needsUpdate = true;
  const shadowMaterial = new MeshBasicMaterial({ map: shadowTexture, transparent: true, opacity: 0.3,
    depthWrite: false, depthTest: false });
  const footprintScale = POINTER_HEIGHT_METRES / 0.5;
  const shadow = new Mesh(new PlaneGeometry(0.81 * footprintScale, 0.81 * footprintScale), shadowMaterial);
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = 0.008;
  shadow.renderOrder = 21;
  const ring = new Mesh(new RingGeometry(0.234 * footprintScale, 0.25 * footprintScale, 48), new MeshBasicMaterial({ color: "#ffffff",
    transparent: true, opacity: 0.65, depthWrite: false, depthTest: false, side: DoubleSide }));
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = 0.012;
  ring.renderOrder = 22;
  group.add(shadow, ring);
  // A projected accessible link handles clicks; meshes don't intercept pano gestures.
  group.traverse(object => { if (object instanceof Mesh) object.raycast = () => {}; });
  const update = (seconds: number, reducedMotion = false) => {
    const motion = getGroundPointerMotion(seconds, reducedMotion);
    arrow.position.y = 0.08 + motion.lift;
    arrow.rotation.y = motion.rotation;
    shadow.scale.setScalar(motion.shadowScale);
    shadowMaterial.opacity = motion.shadowOpacity;
  };
  update(0);
  return { group, update, dispose() {
    group.traverse(object => {
      if (object instanceof Mesh) {
        object.geometry.dispose();
        const materials = Array.isArray(object.material) ? object.material : [object.material];
        materials.forEach(material => material.dispose());
      }
    });
    shadowTexture.dispose();
  } };
}
