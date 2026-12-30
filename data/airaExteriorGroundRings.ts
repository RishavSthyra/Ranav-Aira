type RoadRingPlacement = { yawDegrees?: number; distanceMetres?: number; radiusMetres?: number };

/** V3 render review, 2026-12-30. The exported route crosses closed gates/fences.
 * Keep these cues on the visible side's paving; never paint over an obstruction.
 * Bearings are local to the named panorama, not modifications to camera data.
 */
export const airaExteriorGroundRingPlacements: Record<string, Partial<Record<"forward" | "backward", RoadRingPlacement>>> = {
  Exterior_PANO_Spline_F0000: { forward: { distanceMetres: 4.8, radiusMetres: 0.42 } },
  Exterior_PANO_Spline_F0001: { forward: { yawDegrees: 60, distanceMetres: 3, radiusMetres: 0.38 } },
  Exterior_PANO_Spline_F0002: { backward: { distanceMetres: 3, radiusMetres: 0.42 } },
  // Fit the individual concrete stepping stones, not their grass joints.
  Exterior_PANO_Spline_F0003: { forward: { radiusMetres: 0.22, distanceMetres: 2.8 } },
  Exterior_PANO_Spline_F0004: { forward: { radiusMetres: 0.22 }, backward: { radiusMetres: 0.22 } },
  Exterior_PANO_Spline_F0005: { forward: { radiusMetres: 0.22 }, backward: { radiusMetres: 0.22 } },
  Exterior_PANO_Spline_F0006: { forward: { yawDegrees: 0, distanceMetres: 2.15, radiusMetres: 0.20 }, backward: { radiusMetres: 0.22 } },
  // Court-side cues stay inside the painted hard surface, not beyond its fence.
  Exterior_PANO_Spline_F0007: { backward: { yawDegrees: 70, distanceMetres: 2.4, radiusMetres: 0.28 } },
  Exterior_PANO_Spline_F0009: { forward: { yawDegrees: 115, distanceMetres: 2.8, radiusMetres: 0.30 } },
  Exterior_PANO_Spline_F0010: { backward: { yawDegrees: 270, distanceMetres: 2.8, radiusMetres: 0.33 } },
  // The return pass revisits the same closed entrance gate with reversed headings.
  Exterior_PANO_Spline_F0024: { forward: { distanceMetres: 2.8, radiusMetres: 0.42 } },
  Exterior_PANO_Spline_F0025: { forward: { yawDegrees: 315, distanceMetres: 1.5, radiusMetres: 0.28 } },
  Exterior_PANO_Spline_F0026: { backward: { distanceMetres: 2.8, radiusMetres: 0.42 } },
};
