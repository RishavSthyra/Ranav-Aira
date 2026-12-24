import assert from "node:assert/strict";
import test from "node:test";

import {
  AIRA_MASTER_PLAN_HOTSPOT_ALLOWLIST,
  MASTER_PLAN_HOTSPOT_FRAMES,
  MASTER_PLAN_HOTSPOT_KEYS,
  getApartmentUnitEnding,
  getNearestMasterPlanHotspot,
  isApartmentIdAllowedAtHotspot,
  isFlatNumberAllowedAtHotspot,
  isInventoryApartmentAllowedAtHotspot,
  type MasterPlanHotspotKey,
} from "./master-plan-hotspots";
import type { TowerType } from "@/types/inventory";

const ALLOWED_ENDINGS: Record<
  MasterPlanHotspotKey,
  Partial<Record<TowerType, readonly string[]>>
> = {
  A1: {
    "Tower A": ["04", "05"],
    "Tower B": ["01", "05", "06"],
    "Tower C": ["01", "02"],
    "Tower D": ["04"],
  },
  A2: {
    "Tower C": ["05"],
    "Tower D": ["02", "03"],
  },
  A3: {
    "Tower A": ["02", "03"],
    "Tower B": ["02", "03", "04"],
    "Tower C": ["03", "04"],
  },
  A4: {
    "Tower A": ["01"],
    "Tower D": ["01", "05"],
  },
};

const TOWERS = ["Tower A", "Tower B", "Tower C", "Tower D"] as const;
const UNIT_ENDINGS = ["01", "02", "03", "04", "05", "06"] as const;

test("AIRA only permits the requested stacks at each render angle on all twelve floors", () => {
  const views = [
    { frame: 1, hotspot: "A1", units: [1, 5] },
    { frame: 91, hotspot: "A2", units: [4] },
    { frame: 181, hotspot: "A3", units: [3] },
    { frame: 271, hotspot: "A4", units: [1, 2] },
  ] as const;
  views.forEach(({ frame, hotspot, units }) => {
    assert.equal(getNearestMasterPlanHotspot(frame, false, [1, 91, 181, 271]), hotspot);
    for (let floor = 1; floor <= 12; floor++) for (let unit = 1; unit <= 5; unit++) {
      const flatNumber = String(floor * 100 + unit);
      const id = `Tower_A_${String(floor).padStart(2, "0")}_${flatNumber}`;
      const expected = (units as readonly number[]).includes(unit);
      assert.equal(isApartmentIdAllowedAtHotspot(id, hotspot, "frontmost", AIRA_MASTER_PLAN_HOTSPOT_ALLOWLIST), expected, `${hotspot}: ${id}`);
      assert.equal(isInventoryApartmentAllowedAtHotspot({
        floor, flatNumber, tower: "Tower A",
      } as Parameters<typeof isInventoryApartmentAllowedAtHotspot>[0], hotspot, AIRA_MASTER_PLAN_HOTSPOT_ALLOWLIST), expected);
    }
    for (const tower of ["B", "C", "D"]) {
      assert.equal(isApartmentIdAllowedAtHotspot(`Tower_${tower}_04_403`, hotspot, "frontmost", AIRA_MASTER_PLAN_HOTSPOT_ALLOWLIST), false);
    }
  });
  assert.equal(isApartmentIdAllowedAtHotspot("Tower_A_04_403", "A3", "frontmost", AIRA_MASTER_PLAN_HOTSPOT_ALLOWLIST), true);
  assert.equal(isApartmentIdAllowedAtHotspot("Tower_A_04_403", "A1", "frontmost", AIRA_MASTER_PLAN_HOTSPOT_ALLOWLIST), false);
});

test("AIRA view policy follows the nearest stop through the orbit and wraps at zero", () => {
  const frames = [1, 91, 181, 271];
  for (const [frame, expected] of [[0, "A1"], [360, "A1"], [46, "A1"], [47, "A2"], [136, "A2"], [137, "A3"], [226, "A3"], [227, "A4"], [315, "A4"], [316, "A1"]] as const) {
    assert.equal(getNearestMasterPlanHotspot(frame, false, frames), expected);
  }
});

test("matches the complete hotspot tower and unit-ending allowlist", () => {
  MASTER_PLAN_HOTSPOT_KEYS.forEach((hotspot) => {
    TOWERS.forEach((tower) => {
      const towerCode = tower.at(-1);

      UNIT_ENDINGS.forEach((unitEnding) => {
        const expected =
          ALLOWED_ENDINGS[hotspot][tower]?.includes(unitEnding) ?? false;

        assert.equal(
          isFlatNumberAllowedAtHotspot(
            hotspot,
            tower,
            `${towerCode}-12${unitEnding}`,
          ),
          expected,
          `${hotspot} ${tower} ${unitEnding}`,
        );
      });
    });
  });
});

test("treats X as every non-negative floor", () => {
  ["00", "01", "07", "12"].forEach((floorCode) => {
    assert.equal(
      isApartmentIdAllowedAtHotspot(
        `Block_A_${floorCode}_${floorCode}05`,
        "A1",
      ),
      true,
    );
    assert.equal(
      isApartmentIdAllowedAtHotspot(
        `Block_A_${floorCode}_${floorCode}06`,
        "A1",
      ),
      false,
    );
  });
});

test("normalizes one- and two-digit flat endings", () => {
  assert.equal(getApartmentUnitEnding("Tower A - 5"), "05");
  assert.equal(getApartmentUnitEnding("A-1205"), "05");
  assert.equal(getApartmentUnitEnding("G05"), "05");
  assert.equal(getApartmentUnitEnding("no flat"), null);
});

test("rejects malformed, unknown, and negative-floor apartment ids", () => {
  [
    null,
    "",
    "Block_E_01_0105",
    "Block_A_-1_0105",
    "Block_A_01",
    "Block_A_01_FOO",
    "Block_A_01_0105_extra",
    "Unknown_A_01_0105",
  ].forEach((apartmentId) => {
    assert.equal(
      isApartmentIdAllowedAtHotspot(apartmentId, "A1"),
      false,
      String(apartmentId),
    );
  });
});

test("rejects inventory apartments on negative floors", () => {
  assert.equal(
    isInventoryApartmentAllowedAtHotspot(
      {
        floor: -1,
        flatNumber: "A-05",
        tower: "Tower A",
      } as Parameters<typeof isInventoryApartmentAllowedAtHotspot>[0],
      "A1",
    ),
    false,
  );
});

test("maps each camera-stop frame to its hotspot", () => {
  MASTER_PLAN_HOTSPOT_FRAMES.forEach((frame, index) => {
    assert.equal(
      getNearestMasterPlanHotspot(frame),
      MASTER_PLAN_HOTSPOT_KEYS[index],
    );
  });
});

test("reverses the quarter-turn hotspot order for the new orbit", () => {
  const expectedKeys = ["A1", "A4", "A3", "A2"] as const;

  MASTER_PLAN_HOTSPOT_FRAMES.forEach((frame, index) => {
    assert.equal(getNearestMasterPlanHotspot(frame, true), expectedKeys[index]);
  });
});

test("honors an explicit hotspot-key order for irregular new-orbit stops", () => {
  const frames = [1, 92, 154, 241] as const;
  const keys = ["A1", "A4", "A3", "A2"] as const;

  frames.forEach((frame, index) => {
    assert.equal(
      getNearestMasterPlanHotspot(frame, false, frames, keys),
      keys[index],
    );
  });

  assert.equal(
    getNearestMasterPlanHotspot(92, false, frames, keys),
    "A4",
    "Tower A unit 01 filters must use the 91-degree/A4 view",
  );
  assert.equal(
    getNearestMasterPlanHotspot(241, false, frames, keys),
    "A2",
    "the 240-degree stop must remain A2",
  );
});
