import { useRef } from 'react';
import { AccessibilityActionEvent, GestureResponderEvent } from 'react-native';

// Same tolerances as React Native's Pressability: a touch is still a tap within 10pt of where it started.
export const TAP_SLOP = 10;
// A longer hold is a long-press (the bubble's message options), not a tap.
export const TAP_MAX_MS = 500;

export interface TouchStart {
  x: number;
  y: number;
  at: number;
}

export const touchStartOf = (e: GestureResponderEvent, now = Date.now()): TouchStart => ({
  x: e.nativeEvent.pageX,
  y: e.nativeEvent.pageY,
  at: now,
});

export const movedBeyondSlop = (start: TouchStart, e: GestureResponderEvent): boolean =>
  Math.abs(e.nativeEvent.pageX - start.x) > TAP_SLOP || Math.abs(e.nativeEvent.pageY - start.y) > TAP_SLOP;

export const isTapDuration = (start: TouchStart, now = Date.now()): boolean => now - start.at < TAP_MAX_MS;

const ACTIVATE = [{ name: 'activate' }];

/**
 * Props that make a plain View tappable through raw touches. Unlike a Touchable, the View never
 * claims the responder, so an enclosing touchable (the message list's row) keeps the touch and its
 * long-press still opens the message options (ENG-58596). Timed with the native timestamp: when the
 * JS thread is busy, a long hold reaches JS late and Date.now() would read it as a tap.
 */
export const useTapHandlers = (onTap: () => void) => {
  const start = useRef<TouchStart | null>(null);
  return {
    onTouchStart: (e: GestureResponderEvent) => {
      // A second finger is a pinch, not a tap. Its own touchStart lands here too, so this also
      // cancels a tap when a finger joins mid-press.
      start.current = e.nativeEvent.touches.length > 1 ? null : touchStartOf(e, e.nativeEvent.timestamp);
    },
    onTouchMove: (e: GestureResponderEvent) => {
      if (start.current && movedBeyondSlop(start.current, e)) start.current = null;
    },
    // A scroll or the list's swipe-to-reply took the gesture.
    onTouchCancel: () => {
      start.current = null;
    },
    onTouchEnd: (e: GestureResponderEvent) => {
      const s = start.current;
      start.current = null;
      // No check on `touches` here: platforms differ on whether the lifted finger is still listed,
      // and onTouchStart already drops multi-finger presses.
      if (s && isTapDuration(s, e.nativeEvent.timestamp)) onTap();
    },
    // A screen reader's double-tap.
    accessible: true,
    accessibilityActions: ACTIVATE,
    onAccessibilityAction: (e: AccessibilityActionEvent) => {
      if (e.nativeEvent.actionName === 'activate') onTap();
    },
  };
};
