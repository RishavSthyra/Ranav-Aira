/** Reviewed paved junctions in the V3 renders. The authored sequence detours
 * through the pergola/court, so adjacency alone is not the walkable road graph.
 * Never infer these from proximity: nearby court cameras are behind a fence.
 */
export const AIRA_EXTERIOR_ROAD_LINKS: readonly (readonly [string, string])[] = [
  ['Exterior_PANO_Spline_F0003', 'Exterior_PANO_Spline_F0010'],
  ['Exterior_PANO_Spline_F0003', 'Exterior_PANO_Spline_F0011'],
  ['Exterior_PANO_Spline_F0002', 'Exterior_PANO_Spline_F0024'],
];
