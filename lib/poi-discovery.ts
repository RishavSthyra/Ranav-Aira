import reviews from "@/data/aira-poi-reviews.json";

export const reviewSnapshot = reviews;
type PoiReview = {
  poiId: number;
  rating: number;
  reviewCount: number;
  sourceUrl: string;
};
// A valid selection may have no verified review snapshots. Keep the schema
// explicit instead of inferring `never` from an empty JSON array.
export const poiReviewsById = new Map<number, PoiReview>(
  (reviews.places as PoiReview[]).map(place => [place.poiId, place]),
);
export const DISCOVERY_MAX_DISTANCE_KM = 10;

export type DiscoveryFilters = {
  query: string;
  distanceRange: [number, number];
  minimumRating: number;
  photosOnly: boolean;
  reviewedOnly: boolean;
};

export const DEFAULT_DISCOVERY_FILTERS: DiscoveryFilters = {
  query: "",
  distanceRange: [0, DISCOVERY_MAX_DISTANCE_KM],
  minimumRating: 0,
  photosOnly: false,
  reviewedOnly: false,
};

export type DiscoveryCandidate = {
  name: string;
  category: string;
  distanceKm: number;
  rating?: number;
  reviewCount?: number;
  hasPhoto: boolean;
};

const normalize = (value: string) => value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

export function matchesDiscoveryFilters(place: DiscoveryCandidate, filters: DiscoveryFilters, includeDistance = true) {
  const terms = normalize(filters.query).trim().split(/\s+/).filter(Boolean);
  const searchable = normalize(`${place.name} ${place.category}`);
  return terms.every(term => searchable.includes(term)) &&
    (!includeDistance || (place.distanceKm >= filters.distanceRange[0] && place.distanceKm <= filters.distanceRange[1])) &&
    (!filters.minimumRating || (place.rating !== undefined && place.rating >= filters.minimumRating)) &&
    (!filters.photosOnly || place.hasPhoto) &&
    (!filters.reviewedOnly || (place.reviewCount ?? 0) > 0);
}

export function buildDistanceHistogram(distancesKm: number[], maxKm = DISCOVERY_MAX_DISTANCE_KM, bins = 30) {
  const counts = Array<number>(bins).fill(0);
  for (const distance of distancesKm) {
    if (!Number.isFinite(distance) || distance < 0 || distance > maxKm) continue;
    counts[Math.min(bins - 1, Math.floor(distance / maxKm * bins))] += 1;
  }
  return counts;
}
