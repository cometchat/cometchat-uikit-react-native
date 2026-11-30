import { useEffect, useState } from "react";
import { NativeEventEmitter, NativeModules } from "react-native";

type Direction = "ltr" | "rtl";

/**
 * Native CometChatKeyboardModule (ios/CometChatKeyboardModule.swift, android CometChatKeyboardModule.kt):
 * the direction of the current keyboard's language. `null` when the keyboard gives no language
 * (emoji keyboard, dictation, a keyboard that reports none).
 */
interface NativeCometChatKeyboardModuleSpec {
  getKeyboardDirection(): Promise<string | null>;
  addListener(eventName: string): void;
  removeListeners(count: number): void;
}

/** Sent with `{ direction: "ltr" | "rtl" | null }` when the user switches keyboards. */
export const KEYBOARD_DIRECTION_EVENT = "keyboardDirectionChange";

const asDirection = (value: unknown): Direction | undefined =>
  value === "ltr" || value === "rtl" ? value : undefined;

/**
 * ENG-57281: the direction of the keyboard's language, for putting an empty composer's caret on that
 * side. JS cannot see the keyboard, so it asks the native module, and listens only while `active`
 * (the input is focused and has no letter yet): on Android the module polls while someone listens.
 * A keyboard with no language (emoji panel, dictation) keeps the last direction seen, so opening
 * the emoji keyboard doesn't move the caret. `undefined` while inactive, before any language was
 * reported, or when the module is missing (an older native build, Expo Go); callers then keep the
 * kit's start edge.
 */
export function useKeyboardDirection(active: boolean): Direction | undefined {
  const [direction, setDirection] = useState<Direction>();
  useEffect(() => {
    const native = NativeModules.CometChatKeyboardModule as NativeCometChatKeyboardModuleSpec | undefined;
    if (!active || !native?.getKeyboardDirection) return;
    let live = true;
    // No language (null, or anything unexpected) keeps what we had.
    const keep = (value: unknown) => {
      const next = asDirection(value);
      if (live && next) setDirection(next);
    };
    const subscription = new NativeEventEmitter(native as any).addListener(
      KEYBOARD_DIRECTION_EVENT,
      (event?: { direction?: unknown }) => keep(event?.direction)
    );
    native.getKeyboardDirection().then(keep).catch(() => {});
    return () => {
      live = false;
      subscription.remove();
    };
  }, [active]);
  return active ? direction : undefined;
}
