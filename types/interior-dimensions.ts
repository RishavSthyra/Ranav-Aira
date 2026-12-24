/** Positions are panorama-local radians; wall rotation is in degrees. */
export type InteriorWallDimension = {
  yaw: number;
  pitch: number;
  roomNumber: string;
  roomName: string;
  dimensions: string;
  size?: number;
  rotation?: { yaw?: number; pitch?: number; roll?: number };
  tone?: "ink" | "light";
};

/** Original node IDs, scoped to ONE exact unit-plan package. */
export type InteriorWallDimensions = Record<string, InteriorWallDimension[]>;
