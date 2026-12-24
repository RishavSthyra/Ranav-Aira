type MinimapPosition = { left: number; top: number };

/** Display portrait plans sideways without changing their source calibration. */
export function getInteriorMinimapLayout(width: number, height: number) {
  const rotateClockwise = height > width;
  return {
    rotateClockwise,
    aspectRatio: rotateClockwise ? height / width : width / height,
  };
}

export function toDisplayedMinimapPosition(position: MinimapPosition, rotateClockwise: boolean): MinimapPosition {
  return rotateClockwise
    ? { left: 100 - position.top, top: position.left }
    : position;
}

export function toSourceMinimapPosition(position: MinimapPosition, rotateClockwise: boolean): MinimapPosition {
  return rotateClockwise
    ? { left: position.top, top: 100 - position.left }
    : position;
}
