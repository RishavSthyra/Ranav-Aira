import assert from "node:assert/strict";
import test from "node:test";
import { buildDistanceHistogram, DEFAULT_DISCOVERY_FILTERS, matchesDiscoveryFilters, poiReviewsById } from "./poi-discovery";
import curatedPlaces from "@/data/poi.json";
import mappedPlaces from "@/data/aira-osm-pois.json";

const park = { name: "Laké View Park", category: "Parks", distanceKm: 2, hasPhoto: true };

test("search handles accents, case and multiple words across place and category", () => {
  assert.equal(matchesDiscoveryFilters(park, { ...DEFAULT_DISCOVERY_FILTERS, query: "LAKE parks" }), true);
  assert.equal(matchesDiscoveryFilters(park, { ...DEFAULT_DISCOVERY_FILTERS, query: "lake shopping" }), false);
});

test("distance handles include endpoints and histogram stays independent of the selected range", () => {
  assert.equal(matchesDiscoveryFilters(park, { ...DEFAULT_DISCOVERY_FILTERS, distanceRange: [2, 4] }), true);
  assert.equal(matchesDiscoveryFilters(park, { ...DEFAULT_DISCOVERY_FILTERS, distanceRange: [0, 1.9] }), false);
  assert.equal(matchesDiscoveryFilters(park, { ...DEFAULT_DISCOVERY_FILTERS, distanceRange: [0, 1.9] }, false), true);
  const bins = buildDistanceHistogram([0, 1, 2, 9.99, 10, -1, 11, Number.NaN], 10, 10);
  assert.equal(bins.reduce((sum, count) => sum + count, 0), 5);
  assert.equal(bins[0], 1);
  assert.equal(bins[9], 2);
});

test("unrated places remain available by default and are excluded by explicit review filters", () => {
  assert.equal(matchesDiscoveryFilters(park, DEFAULT_DISCOVERY_FILTERS), true);
  assert.equal(matchesDiscoveryFilters(park, { ...DEFAULT_DISCOVERY_FILTERS, minimumRating: 4 }), false);
  assert.equal(matchesDiscoveryFilters(park, { ...DEFAULT_DISCOVERY_FILTERS, reviewedOnly: true }), false);
  assert.equal(matchesDiscoveryFilters({ ...park, rating: 4.4, reviewCount: 673 }, { ...DEFAULT_DISCOVERY_FILTERS, minimumRating: 4, reviewedOnly: true }), true);
  assert.equal(matchesDiscoveryFilters({ ...park, hasPhoto: false }, { ...DEFAULT_DISCOVERY_FILTERS, photosOnly: true }), false);
});

test("review snapshots map to existing POIs and keep source URLs with their ratings", () => {
  const places = [...curatedPlaces, ...mappedPlaces];
  for (const [id, review] of poiReviewsById) {
    assert.ok(places.some(place => place.id === id), `Unmatched reviewed POI: ${id}`);
    assert.ok(review.rating > 0 && review.rating <= 5);
    assert.ok(review.reviewCount > 0);
    assert.match(new URL(review.sourceUrl).hostname, /(?:^|\.)tripadvisor\./);
  }
});
