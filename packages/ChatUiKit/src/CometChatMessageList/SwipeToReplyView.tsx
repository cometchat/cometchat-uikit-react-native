import React, { useCallback, useState } from "react";
import { Animated } from "react-native";
import {
  PanGestureHandler,
  PanGestureHandlerGestureEvent,
  PanGestureHandlerStateChangeEvent,
  State,
} from "react-native-gesture-handler";
import { useKitRTL } from "../shared/helper/layoutDirection";
import { shouldReply, swipeOffset } from "./swipeToReply";

type Props = {
  /** Emits the reply. Called only when a released drag qualifies (swipeToReply.ts). */
  onReply: () => void;
  /** Checked on release — e.g. an outgoing message still under moderation can't be replied to. */
  canReply: () => boolean;
  children: React.ReactNode;
};

/**
 * ENG-41315: a message bubble that slides toward the end side to reply — right in LTR, left in RTL.
 * Its own component so only swipeable rows pay for the gesture state, and its hooks never sit
 * behind the message list's template checks.
 */
export const SwipeToReplyView = ({ onReply, canReply, children }: Props) => {
  // useState initialiser: one Animated.Value per row, not a new one discarded every render.
  const [offset] = useState(() => new Animated.Value(0));
  const isRTL = useKitRTL();

  const onGestureEvent = useCallback(
    (event: PanGestureHandlerGestureEvent) => {
      offset.setValue(swipeOffset(event.nativeEvent.translationX, isRTL));
    },
    [offset, isRTL]
  );

  const onHandlerStateChange = useCallback(
    (event: PanGestureHandlerStateChangeEvent) => {
      const { state, translationX, velocityX } = event.nativeEvent;
      // Cancelled or failed (the list's scroll took over, the app went to the background) must
      // spring back too, or the bubble stays shifted sideways.
      if (state !== State.END && state !== State.CANCELLED && state !== State.FAILED) return;
      Animated.spring(offset, { toValue: 0, useNativeDriver: true }).start();
      if (state === State.END && canReply() && shouldReply(translationX, velocityX, isRTL)) {
        onReply();
      }
    },
    [offset, isRTL, canReply, onReply]
  );

  return (
    <PanGestureHandler
      onGestureEvent={onGestureEvent}
      onHandlerStateChange={onHandlerStateChange}
      activeOffsetX={[-10, 10]}
      failOffsetY={[-50, 50]}
    >
      <Animated.View style={{ transform: [{ translateX: offset }] }}>{children}</Animated.View>
    </PanGestureHandler>
  );
};
