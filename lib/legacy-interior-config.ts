import kitchenFoyerNavData from "@/data/Interior Kitchen and Foyer_Pano_pano_walkthrough_data.json";
import { exteriorImageFilenameToPanoId } from "@/lib/exterior-tour/nodes";
import type { ExteriorPanoNodeSource } from "@/lib/exterior-tour/types";
import type { InteriorDeveloperConfig } from "@/types/developer-config";

// Data-only defaults for retained legacy interior routes. Server configuration
// must not import viewer modules, local artwork or their client dependencies.
export const KITCHEN_FOYER_PANO_BASE_PATH =
  "TULA/Panos/interior-kitchen-foyer-v1/";
export const KITCHEN_FOYER_BARE_SHELL_PANO_BASE_PATH =
  "TULA/Panos/interior-kitchen-foyer-bare-shell-v1/";

export const KITCHEN_FOYER_BALCONY_PANO_BASE_PATH = "TULA/Panos/interior-balcony-v2/";

export const KITCHEN_FOYER_BLOCKED_NAVIGATION_PAIRS = [
  ["spline_pano_01_F0006", "spline_pano_05_F0025"],
  ["spline_pano_01_F0007", "spline_pano_05_F0025"],
  ["spline_pano_01_F0008", "spline_pano_01_F0012"],
  ["spline_pano_01_F0008", "spline_pano_05_F0024"],
  ["spline_pano_01_F0009", "spline_pano_01_F0012"],
  ["spline_pano_01_F0010", "spline_pano_04_F0023"],
  ["spline_pano_03_F0017", "spline_pano_04_F0021"],
] as const;

export const KITCHEN_FOYER_ADDITIONAL_NAVIGATION_PAIRS = [
  ["spline_pano_01_F0006", "spline_pano_01_F0007"],
  ["spline_pano_03_F0018", "spline_pano_04_F0019"],
  ["spline_pano_04_F0023", "spline_pano_05_F0024"],
] as const;

const KITCHEN_FOYER_EXCLUDED_NODE_IDS = new Set([
  "spline_pano_02_F0015",
]);

// R2 assets are intentionally immutable at the delivery layer. These render
// replacements therefore use fresh folder IDs rather than overwriting a URL
// which a visitor may have cached already.
const VERSIONED_BARE_SHELL_PANO_IDS = new Set([
  "PANO.00006",
  "PANO.00020",
  "PANO.00021",
  "PANO.00023",
  "PANO.00024",
  "PANO.00025",
]);

const KITCHEN_FOYER_NODES = (
  kitchenFoyerNavData as ExteriorPanoNodeSource[]
).filter(({ id }) => !KITCHEN_FOYER_EXCLUDED_NODE_IDS.has(id));

// Real balcony renders share the furnished tour graph; coordinates match upstream.
const KITCHEN_FOYER_BALCONY_NODES: ExteriorPanoNodeSource[] = [
  {
    id: "tula_balcony_render2",
    x: -725.467,
    y: -271.595,
    z: 150,
    pitch: 0,
    yaw: 0,
    roll: 0,
    frame: 9001,
    image_filename: "render2.png",
    facing_axis: "+X",
    forward_vector: { x: 1, y: 0, z: 0 },
    right_vector: { x: 0, y: -1, z: 0 },
    left_vector: { x: 0, y: 1, z: 0 },
  },
  {
    id: "tula_balcony_render3",
    x: 139.376,
    y: -271.595,
    z: 150,
    pitch: 0,
    yaw: 0,
    roll: 0,
    frame: 9002,
    image_filename: "render3.png",
    facing_axis: "+X",
    forward_vector: { x: 1, y: 0, z: 0 },
    right_vector: { x: 0, y: -1, z: 0 },
    left_vector: { x: 0, y: 1, z: 0 },
  },
];

export const KITCHEN_FOYER_NAVIGATION_YAW_OVERRIDES = [
  ["spline_pano_03_F0018", "spline_pano_04_F0019", 0],
  ["spline_pano_04_F0019", "spline_pano_03_F0018", 180],
] as const;

// Labels use stable navigation IDs so both render sets show the same room names.
export const INTERIOR_PANO_ROOM_LABELS: Record<string, string> = {
  spline_pano_01_F0000: "Walk-in Wardrobe",
  spline_pano_01_F0001: "Master Bedroom",
  spline_pano_01_F0002: "Master Bedroom",
  spline_pano_01_F0003: "Hallway",
  spline_pano_01_F0004: "Hallway",
  spline_pano_01_F0005: "Living",
  spline_pano_01_F0006: "Living",
  spline_pano_01_F0007: "Dining",
  spline_pano_01_F0008: "Bedroom",
  spline_pano_01_F0010: "Bedroom",
  spline_pano_01_F0011: "Bedroom",
  spline_pano_02_F0013: "Master Bedroom",
  spline_pano_02_F0014: "Master Bedroom",
  spline_pano_03_F0016: "Bedroom",
  spline_pano_03_F0017: "Bedroom",
  spline_pano_03_F0018: "Foyer",
  spline_pano_04_F0021: "Living",
  spline_pano_05_F0024: "Kitchen",
  spline_pano_05_F0026: "Dining",
  spline_pano_05_F0027: "Dining",
  tula_balcony_render2: "Balcony 01",
  tula_balcony_render3: "Balcony 02",
};

export const INTERIOR_PANO_CONFIG: InteriorDeveloperConfig = {
  furnishedPanoBasePath: KITCHEN_FOYER_PANO_BASE_PATH,
  bareShellPanoBasePath: KITCHEN_FOYER_BARE_SHELL_PANO_BASE_PATH,
  balconyPanoBasePath: KITCHEN_FOYER_BALCONY_PANO_BASE_PATH,
  furnishedNodes: KITCHEN_FOYER_NODES,
  // Keep the shared camera IDs and coordinates; only the R2 render folder changes.
  bareShellNodes: KITCHEN_FOYER_NODES.map((node) => {
    const panoId = exteriorImageFilenameToPanoId(node.image_filename);

    return {
      ...node,
      image_filename: `${panoId}${VERSIONED_BARE_SHELL_PANO_IDS.has(panoId) ? "-v2" : ""}.jpeg`,
    };
  }),
  balconyNodes: KITCHEN_FOYER_BALCONY_NODES,
  furnishedInitialNodeId: "spline_pano_03_F0018",
  bareShellInitialNodeId: "spline_pano_03_F0018",
};

