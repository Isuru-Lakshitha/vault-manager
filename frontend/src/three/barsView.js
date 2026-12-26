/*
 * Camera distance for the cash-flow bars, so nothing is cut off: tall bars
 * with only a month or two of data (top edge), and six months on a narrow
 * phone (side edges). Plain maths, no three.js import, so it can be tested.
 */
export const BARS_FOV = 35;
export const BAR_HEIGHT = 3.2;
export const BAR_SPACING = 1.6;
export const BARS_CAMERA_Y = 3.4;
export const BARS_TARGET_Y = 1.35;
export const BARS_MAX_TURN = 0.3; // resting turn + pointer parallax, radians

const MIN_DISTANCE = 7.4; // full-height bar and the month label both fit
const SIDE_ROOM = 0.95; // half a pair of bars, plus a little air

export function barsCameraDistance(count, aspect) {
  const n = Math.max(1, count);
  const halfWidth = ((n - 1) * BAR_SPACING) / 2 + SIDE_ROOM;
  const halfView = Math.tan((BARS_FOV * Math.PI) / 360) * Math.max(0.1, aspect || 1);
  const sides = (halfWidth * Math.cos(BARS_MAX_TURN)) / halfView + halfWidth * Math.sin(BARS_MAX_TURN);
  return Math.max(MIN_DISTANCE, 5.2 + n * 0.55, sides);
}
