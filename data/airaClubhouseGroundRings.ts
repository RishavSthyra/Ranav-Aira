export type ClubhouseRoomRingPlacement = {
  targetFrame: number;
  yawDegrees: number;
  pitchDegrees: number;
};

/** Bearings are authored against CLUBHOUSE 01 replacement panoramas, not the
 * nearest camera: adjacent cameras can be behind walls. Each marker sits on a
 * visible threshold/clear walking surface, never on a table, sofa or pool water.
 * In particular the arrival lobby offers independent billiards, reception,
 * corridor and kids' room choices. Inside enclosed rooms the exit is explicit.
 */
export const airaClubhouseGroundRings = {
  1: [
    { targetFrame: 2, yawDegrees: -48, pitchDegrees: -46 },
    { targetFrame: 3, yawDegrees: 25, pitchDegrees: -31 },
    { targetFrame: 10, yawDegrees: 0, pitchDegrees: -18 },
    { targetFrame: 5, yawDegrees: 60, pitchDegrees: -22 },
  ],
  2: [{ targetFrame: 1, yawDegrees: 90, pitchDegrees: -30 }],
  3: [
    { targetFrame: 1, yawDegrees: 126, pitchDegrees: -24 },
    { targetFrame: 2, yawDegrees: 167, pitchDegrees: -23 },
    { targetFrame: 4, yawDegrees: -12, pitchDegrees: -42 },
    { targetFrame: 6, yawDegrees: -142, pitchDegrees: -27 },
  ],
  4: [
    { targetFrame: 5, yawDegrees: -88, pitchDegrees: -55 },
    { targetFrame: 3, yawDegrees: -170, pitchDegrees: -31 },
    { targetFrame: 1, yawDegrees: 158, pitchDegrees: -22 },
  ],
  5: [{ targetFrame: 4, yawDegrees: 178, pitchDegrees: -43 }],
  6: [
    { targetFrame: 7, yawDegrees: 7, pitchDegrees: -45 },
    { targetFrame: 1, yawDegrees: -111, pitchDegrees: -22 },
    { targetFrame: 3, yawDegrees: -150, pitchDegrees: -46 },
    { targetFrame: 10, yawDegrees: 92, pitchDegrees: -24 },
  ],
  7: [
    { targetFrame: 6, yawDegrees: -154, pitchDegrees: -42 },
    { targetFrame: 8, yawDegrees: 4, pitchDegrees: -42 },
  ],
  8: [{ targetFrame: 7, yawDegrees: 6, pitchDegrees: -34 }],
  9: [{ targetFrame: 10, yawDegrees: -18, pitchDegrees: -39 }],
  10: [
    { targetFrame: 6, yawDegrees: -163, pitchDegrees: -25 },
    { targetFrame: 9, yawDegrees: 107, pitchDegrees: -29 },
    { targetFrame: 11, yawDegrees: 0, pitchDegrees: -24 },
  ],
  11: [
    { targetFrame: 10, yawDegrees: 168, pitchDegrees: -27 },
    { targetFrame: 12, yawDegrees: 0, pitchDegrees: -18 },
  ],
  12: [
    { targetFrame: 11, yawDegrees: -90, pitchDegrees: -28 },
    { targetFrame: 13, yawDegrees: -18, pitchDegrees: -54 },
  ],
  13: [
    { targetFrame: 12, yawDegrees: 171, pitchDegrees: -26 },
    { targetFrame: 14, yawDegrees: -168, pitchDegrees: -54 },
  ],
  14: [
    { targetFrame: 13, yawDegrees: 140, pitchDegrees: -55 },
    { targetFrame: 12, yawDegrees: 179, pitchDegrees: -24 },
  ],
} as const satisfies Record<number, readonly ClubhouseRoomRingPlacement[]>;
