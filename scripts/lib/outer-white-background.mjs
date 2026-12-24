/** Extract the border-connected white paper and its neutral grey drop shadows.
 * Enclosed whites, plan geometry, labels and retained opaque RGB stay untouched.
 * Neutral exterior shadows are un-matted from white, not clipped or repainted:
 * compositing them back onto white reproduces the source (within one 8-bit step).
 * Scanline flood-fill avoids a huge per-pixel queue on the client's 8K exports.
 */
export function removeOuterWhiteBackground(rgb, width, height, threshold = 254) {
  if (!Number.isInteger(width) || !Number.isInteger(height) || width < 1 || height < 1 || rgb.length !== width * height * 3) {
    throw new Error("Expected a complete 8-bit RGB image.");
  }
  const count = width * height;
  const mask = new Uint8Array(count);
  for (let i = 0; i < count; i++) {
    const j = i * 3;
    const min = Math.min(rgb[j], rgb[j + 1], rgb[j + 2]);
    const max = Math.max(rgb[j], rgb[j + 1], rgb[j + 2]);
    mask[i] = min >= 160 && max - min <= 2 ? 1 : 0;
  }
  const stack = [];
  for (let x = 0; x < width; x++) stack.push(x, (height - 1) * width + x);
  for (let y = 1; y < height - 1; y++) stack.push(y * width, y * width + width - 1);
  while (stack.length) {
    const seed = stack.pop();
    if (mask[seed] !== 1) continue;
    const row = Math.floor(seed / width) * width;
    let left = seed;
    let right = seed;
    while (left > row && mask[left - 1] === 1) left--;
    while (right < row + width - 1 && mask[right + 1] === 1) right++;
    for (let i = left; i <= right; i++) mask[i] = 2;
    for (const offset of [-width, width]) {
      if (left + offset < 0 || right + offset >= count) continue;
      let inRun = false;
      for (let i = left + offset; i <= right + offset; i++) {
        if (mask[i] === 1) {
          if (!inRun) stack.push(i);
          inRun = true;
        } else inRun = false;
      }
    }
  }
  const rgba = Buffer.alloc(count * 4);
  let removedPixels = 0;
  let shadowPixels = 0;
  let minX = width, minY = height, maxX = -1, maxY = -1;
  for (let i = 0; i < count; i++) {
    const j = i * 3, k = i * 4;
    if (mask[i] === 2) {
      const min = Math.min(rgb[j], rgb[j + 1], rgb[j + 2]);
      if (min >= threshold) { removedPixels++; continue; }
      const alpha = 255 - min;
      for (let channel = 0; channel < 3; channel++) rgba[k + channel] = Math.round((rgb[j + channel] - min) * 255 / alpha);
      rgba[k + 3] = alpha;
      shadowPixels++;
    } else {
      rgba[k] = rgb[j]; rgba[k + 1] = rgb[j + 1]; rgba[k + 2] = rgb[j + 2]; rgba[k + 3] = 255;
    }
    const x = i % width, y = Math.floor(i / width);
    minX = Math.min(minX, x); maxX = Math.max(maxX, x);
    minY = Math.min(minY, y); maxY = Math.max(maxY, y);
  }
  if (maxX < 0) throw new Error("No foreground remains; refusing to publish an empty plan.");
  return { rgba, removedPixels, shadowPixels, bounds: { left: minX, top: minY, width: maxX - minX + 1, height: maxY - minY + 1 } };
}
