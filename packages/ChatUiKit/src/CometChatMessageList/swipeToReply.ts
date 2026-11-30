// ENG-41315: swipe-to-reply goes toward the end side — right in LTR, left in RTL. Gesture
// translation/velocity and translateX are physical; these helpers work in "toward the end" terms.

export const SWIPE_REPLY_THRESHOLD = 80;
export const SWIPE_MAX_DISTANCE = 120;
export const SWIPE_FLICK_VELOCITY = 500;

/** Physical translateX for the bubble while dragging; 0 when dragged toward the start side. */
export function swipeOffset(translationX: number, isRTL: boolean): number {
  const sign = isRTL ? -1 : 1;
  const towardEnd = translationX * sign;
  return towardEnd <= 0 ? 0 : Math.min(towardEnd, SWIPE_MAX_DISTANCE) * sign;
}

/**
 * Whether a released drag replies: far enough toward the end, or flicked toward the end. The flick
 * only counts when the drag itself went toward the end — a drag back toward the start followed
 * by a quick end-ward flick on release doesn't reply.
 */
export function shouldReply(translationX: number, velocityX: number, isRTL: boolean): boolean {
  const sign = isRTL ? -1 : 1;
  const towardEnd = translationX * sign;
  if (towardEnd <= 0) return false;
  return towardEnd > SWIPE_REPLY_THRESHOLD || velocityX * sign > SWIPE_FLICK_VELOCITY;
}
