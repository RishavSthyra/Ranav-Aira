import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const inventory = JSON.parse(readFileSync(new URL('../data/aira-unit-inventory.json', import.meta.url), 'utf8'));
const { units, summary, planVariants, metadata } = inventory;
const close = (actual, expected, tolerance = 0.0001) => {
  assert(Math.abs(actual - expected) <= tolerance, `${actual} differs from ${expected}`);
};
const sum = field => units.reduce((total, unit) => total + unit[field], 0);
const ids = new Set(units.map(unit => unit.unitNumber));
assert.equal(inventory.schemaVersion, 2);
assert.equal(units.length, 60);
assert.equal(ids.size, 60);
assert.equal(metadata.integratedIntoLiveFilters, true);
assert.equal(summary.directlyListedUnits, 60);
assert.equal(summary.inferredUnits, 0);
assert.equal(summary.officialUniquePlanCount, null);
assert.equal(planVariants.length, 9);
assert.equal(new Set(units.map(unit => unit.marketingTag)).size, 5);

for (let floor = 1; floor <= 12; floor++) {
  const floorUnits = units.filter(unit => unit.floor === floor);
  assert.equal(floorUnits.length, 5);
  for (let stack = 1; stack <= 5; stack++) assert(ids.has(String(floor * 100 + stack)));
}

const variantIds = new Set(planVariants.map(variant => variant.id));
for (const unit of units) {
  assert.equal(unit.evidenceStatus, 'client_workbook_listed');
  assert.equal(unit.referenceUnitNumber, unit.unitNumber);
  assert.equal(unit.floor, Math.floor(Number(unit.unitNumber) / 100));
  assert.equal(unit.stack, unit.unitNumber.slice(-2));
  assert(variantIds.has(unit.planVariantId));
  assert.equal(unit.bhk, 3);
  assert.equal(unit.bedrooms, 3);
  assert.equal(unit.parkingSpaces, 1);
  assert.equal(unit.availability, null);
  assert.equal(unit.priceInr, null);
  assert.equal(unit.roomDimensions, null);
  assert.equal(unit.builtUpAreaSqft, null);
  assert.equal(unit.toilets, unit.marketingTag.includes('_2T_') ? 2 : null);
  assert.equal(unit.marketingType, /TYPE ([A-Z]+)/.exec(unit.marketingTag)[1]);
  assert.equal(unit.facing.toUpperCase(), unit.marketingTag.split('_').at(-1));
  assert.equal(unit.superBuiltUpAreaSqft, unit.saleableAreaSqft);
  close(unit.plinthAreaSqm, unit.carpetAreaSqm + unit.externalWallAreaSqm + unit.balconyAreaSqm);
  close(unit.saleableAreaSqm, unit.plinthAreaSqm + unit.saleableCommonAreaLoadingSqm);
  close(unit.reraTotalAreaAllottedSqm, unit.carpetAreaSqm + unit.reraExclusiveCommonAreaSqm);
  close(unit.carpetAreaSqft, unit.carpetAreaSqm * 10.76391);
  close(unit.saleableAreaSqft, unit.saleableAreaSqm * 10.76391);
  assert.equal(unit.undividedShareSqm, null);
  assert.equal(unit.undividedShareEvidence.status, 'conflicting_source_values');
  assert.notEqual(unit.undividedShareEvidence.reraAreaTableSqm, unit.undividedShareEvidence.calculationsSheetSqm);
  assert.equal(unit.sourceWorkbook.range, `A${unit.sourceWorkbook.row}:T${unit.sourceWorkbook.row}`);
}

const specificationFields = ['marketingTag', 'carpetAreaSqm', 'externalWallAreaSqm', 'balconyAreaSqm', 'plinthAreaSqm', 'saleableAreaSqft'];
for (const variant of planVariants) {
  const members = units.filter(unit => unit.planVariantId === variant.id);
  assert.equal(members.length, variant.unitCount);
  assert.deepEqual(members.map(unit => unit.unitNumber), variant.unitNumbers);
  for (const unit of members) {
    for (const field of specificationFields) assert.equal(unit[field], variant[field]);
  }
}
for (const unit of units.filter(unit => unit.floor >= 2)) {
  const reference = units.find(candidate => candidate.floor === 2 && candidate.stack === unit.stack);
  for (const field of specificationFields) assert.equal(unit[field], reference[field]);
}
for (const [field, expected] of Object.entries(summary.areaTotals)) close(sum(field), expected);
close(sum('saleableAreaSqft'), summary.saleableAreaSqft);
close(sum('saleableAreaSqm'), summary.saleableAreaSqm);
close(sum('carpetAreaSqm'), 5536.23);
close(sum('balconyAreaSqm'), 1039.87);
close(sum('saleableCommonAreaLoadingSqm'), 2329.64);
close(summary.saleableAreaSqft, 99900.063988);
assert.equal(sum('parkingSpaces'), summary.parkingSpaces);
assert.equal(units.filter(unit => unit.undividedShareEvidence.status === 'conflicting_source_values').length, summary.undividedShareConflictCount);
for (const [facing, count] of Object.entries(summary.facingCounts)) assert.equal(units.filter(unit => unit.facing === facing).length, count);
for (const floorTotal of summary.floorTotals) {
  close(units.filter(unit => unit.floor === floorTotal.floor).reduce((total, unit) => total + unit.saleableAreaSqft, 0), floorTotal.saleableAreaSqft);
}
console.log('PASS: 60 client-listed units, identifiers, 9 specification groups, area arithmetic, totals, source references, repeat floors and unknown/conflicting values.');
