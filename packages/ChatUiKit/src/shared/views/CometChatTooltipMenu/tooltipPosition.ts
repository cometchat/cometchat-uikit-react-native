// Gap from the screen edge, and from the touch point when the menu opens beside it.
const EDGE = 12;
const TOUCH_GAP = 10;

export type TooltipPosition = {
  start?: number;
  end?: number;
  top?: number;
  bottom?: number;
  maxWidth?: number;
};

/**
 * Where the menu sits for a touch at (x, y). Horizontal placement is in start/end terms: x is a
 * physical page coordinate, but React Native swaps absolute `left`/`right` in RTL, so a trigger
 * at the left edge opened its menu at the right (ENG-41389). Near the start edge the menu opens
 * just past the touch; otherwise it hugs the end edge — so it stays on screen at both edges.
 */
export function tooltipPosition(
  x: number,
  y: number,
  width: number,
  height: number,
  isRTL: boolean
): TooltipPosition {
  const position: TooltipPosition = {};
  // Clamped: a touch outside the window (stale size, multi-window) still lands on screen.
  const fromStart = Math.min(Math.max(isRTL ? width - x : x, 0), width);
  if (fromStart <= width / 3) {
    position.start = fromStart + TOUCH_GAP;
    // Long or translated labels wrap instead of running past the end edge.
    position.maxWidth = width - position.start - EDGE;
  } else {
    position.end = EDGE;
    position.maxWidth = width - 2 * EDGE;
  }
  if (y <= height / 2) {
    position.top = y + 20;
  } else {
    position.bottom = Math.max(height - y + 10, 40);
  }
  return position;
}
