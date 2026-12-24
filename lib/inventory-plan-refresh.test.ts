import assert from "node:assert/strict";
import test from "node:test";
import type { InventoryApartment } from "../types/inventory";
import { getApartmentSignature, refreshInventoryPlanAssets } from "./inventory-plan-refresh";
import manifest from "../data/unit-plan-assets.json";

const currentAsset = (tower: string, flat: string, floorRange: string) => {
  const asset = manifest.assets.find(item => item.tower === tower && item.flats.includes(flat) && item.floorRange === floorRange);
  assert(asset);
  return asset;
};
const imageUrl = (key: string) => `https://cdn.sthyra.com/TULA/Images/unit-plans/${key.split("/").map(encodeURIComponent).join("/")}`;

const stale: InventoryApartment = {
  id: "d-1104", unitKey: "D:11:04", title: "D-1104", flatNumber: "04",
  tower: "Tower D", bhk: 4, unitType: "4BHK 4T", priceLakhs: 207,
  areaSqft: 2791.97, carpetAreaSqft: 1707, balconyAreaSqft: 290,
  floor: 11, floorLabel: "11", floorRange: "First+Odd", facing: "North",
  status: "Reserved", roomDimensions: "Master Bedroom: 12'-0\" × 16'-0\"",
  floorPlanId: "fp_legacy_d_04",
  floorPlanImage: "https://cdn.sthyra.com/TULA/Images/New%20Floor%20Plans/Odd/D%20Odd/_0000_4BHK-FLAT-NO.04-FIRST-%2B-ODD-FLOORS.png",
  floorPlanR2Key: "legacy/d-04.png", floorPlanSourcePath: "Odd/D Odd/legacy.png",
};

test("cached D-1104 is corrected using the current manifest without changing inventory facts", () => {
  const [updated] = refreshInventoryPlanAssets([stale]);
  const expected = currentAsset("D", "04", "First+Odd");
  assert.equal(updated.floorPlanImage, imageUrl(expected.key));
  assert.equal(updated.floorPlanR2Key, expected.r2Key);
  assert.equal(updated.floorPlanSourcePath, expected.source);
  assert.deepEqual({
    ...updated,
    floorPlanImage: stale.floorPlanImage,
    floorPlanR2Key: stale.floorPlanR2Key,
    floorPlanSourcePath: stale.floorPlanSourcePath,
  }, stale);
  assert.equal(stale.floorPlanR2Key, "legacy/d-04.png", "Do not mutate cached data");
  assert.equal(refreshInventoryPlanAssets([updated])[0], updated);
});

test("every D-04 odd floor, including renamed floor 14, gets the revised plan", () => {
  for (const floor of [1, 3, 5, 7, 9, 11, 14]) {
    const [updated] = refreshInventoryPlanAssets([{ ...stale, floor, floorLabel: String(floor) }]);
    assert.equal(updated.floorPlanImage, imageUrl(currentAsset("D", "04", "First+Odd").key));
  }
  const [even] = refreshInventoryPlanAssets([{ ...stale, floor: 12, floorRange: "Ground+Even" }]);
  assert.equal(even.floorPlanImage, imageUrl(currentAsset("D", "04", "Ground+Even").key));
});

test("cached C-01 upper odd plans receive the corrected 3-BHK revision", () => {
  const [updated] = refreshInventoryPlanAssets([{ ...stale, tower: "Tower C", flatNumber: "01", floorRange: "Third+Odd" }]);
  assert.equal(updated.floorPlanImage, imageUrl(currentAsset("C", "01", "Third+Odd").key));
});

test("stale floor-range/parity metadata cannot assign an even plan to renamed floor 14", () => {
  const [updated] = refreshInventoryPlanAssets([{ ...stale, tower: "Tower B", flatNumber: "01", floor: 14, floorRange: "Second+Even" }]);
  assert.equal(updated.floorRange, "Third+Odd");
  assert.equal(updated.floorPlanImage, imageUrl(currentAsset("B", "01", "Third+Odd").key));
  assert.equal(updated.status, stale.status);
  assert.equal(updated.areaSqft, stale.areaSqft);
});

test("unmapped cached units fail instead of retaining a legacy/local plan", () => {
  assert.throws(() => refreshInventoryPlanAssets([{ ...stale, flatNumber: "99" }]), /Missing corrected unit mapping/);
});

test("image-only or dimensions-only changes trigger an inventory refresh with the same plan ID", () => {
  const signature = getApartmentSignature([stale]);
  for (const change of [
    { floorPlanImage: "https://cdn.sthyra.com/revised.avif" },
    { floorPlanR2Key: "revised.avif" },
    { floorPlanSourcePath: "revised.png" },
    { roomDimensions: "Corrected dimensions" },
  ]) assert.notEqual(getApartmentSignature([{ ...stale, ...change }]), signature);
  assert.equal(getApartmentSignature([{ ...stale }]), signature);
});
