import { createContext, isValidElement, useContext, useMemo, useRef, useState, type ComponentRef, type ReactNode } from "react";
import { I18nManager, Platform, type LayoutChangeEvent, type ScrollView } from "react-native";
import { messageDirection } from "./textDirection";

/**
 * The kit's direction setting (ENG-41333, names locked by F2 / ENG-41244).
 * Global: `'auto'` (default, follow the app) | `'ltr'` | `'rtl'`. A component prop takes only
 * `'ltr'` | `'rtl'`; not set = inherit.
 */
export type CometChatLayoutDirection = "auto" | "ltr" | "rtl";
type Direction = "ltr" | "rtl";

const asDirection = (value?: string): Direction | undefined =>
  value === "ltr" || value === "rtl" ? value : undefined;

let globalDirection: CometChatLayoutDirection = "auto";

/** Set by `CometChatUIKit.init({ layoutDirection })` and `CometChatUIKit.setLayoutDirection()`. */
export function setGlobalLayoutDirection(value?: CometChatLayoutDirection): void {
  globalDirection = asDirection(value) ?? "auto";
}

export function getGlobalLayoutDirection(): CometChatLayoutDirection {
  return globalDirection;
}

/** The nearest kit component's direction. `undefined` = nothing set above (global `'auto'`). */
export const LayoutDirectionContext = createContext<Direction | undefined>(undefined);

/**
 * §4.1 resolution after the media rule (players pin LTR themselves, see PLAYER_DIRECTION):
 * own setting → nearest enclosing component → global `'ltr'`/`'rtl'`. `undefined` means leave
 * `direction` unset so Yoga inherits the app's direction (global `'auto'`, today's behaviour).
 */
export function resolveLayoutDirection(
  own: string | undefined,
  enclosing: Direction | undefined,
  global: CometChatLayoutDirection
): Direction | undefined {
  return asDirection(own) ?? enclosing ?? asDirection(global);
}

/**
 * For a public component's root and for overlays (Modal content starts a new native root, but
 * React context still reaches it). The global value is read once, when the component is created
 * (F2 decision 3: the runtime setter applies to components created afterwards).
 */
export function useComponentLayoutDirection(own?: string): Direction | undefined {
  const enclosing = useContext(LayoutDirectionContext);
  const [global] = useState(getGlobalLayoutDirection);
  return resolveLayoutDirection(own, enclosing, global);
}

/** Style for a component root or overlay content; nothing when the direction is inherited. */
export const directionStyle = (direction?: Direction) =>
  direction ? { direction } : undefined;

const appOrGlobal = (): Direction =>
  asDirection(globalDirection) ?? (I18nManager.isRTL ? "rtl" : "ltr");

/**
 * Public (F2 decision 5): the direction kit content around the caller lays out in, for an
 * integrator's own views in slots. Read it instead of `I18nManager.isRTL`.
 */
export function useCometChatLayoutDirection(): Direction {
  return useContext(LayoutDirectionContext) ?? appOrGlobal();
}

/** Internal (F2 decision 7): icon mirroring, tooltip placement, swipe-to-reply. */
export function useKitRTL(): boolean {
  return useCometChatLayoutDirection() === "rtl";
}

/**
 * ENG-41382: UI text (names, subtitles, titles, labels) starts at the layout's start edge in any
 * script. iOS natural alignment follows the string's first letter ("John" left in an RTL list);
 * React Native resolves `textAlign: "left"` against the Yoga direction, i.e. the start edge.
 * Android text already follows the layout. Not for message bodies: they align by their own
 * language (messageDirection). Put it first so a caller's own textAlign still wins.
 */
export const TEXT_START = Platform.OS === "ios" ? ({ textAlign: "left" } as const) : undefined;

const INPUT_LEFT = { textAlign: "left" } as const;
const INPUT_RIGHT = { textAlign: "right" } as const;
/**
 * ENG-41384: typed text and placeholder start at the kit's start edge. TextInput ignores Yoga
 * `direction` on both platforms and treats textAlign as absolute (Android maps it straight to
 * Gravity.LEFT/RIGHT; iOS TextInput carries no layout direction), so the side is spelled out.
 * Put it first so a caller's own textAlign still wins.
 */
export function useInputTextAlign() {
  return useKitRTL() ? INPUT_RIGHT : INPUT_LEFT;
}

const NATURAL: { textAlign?: "left" | "right" } = {};

/** The text a formatted node shows: its strings, in order (mention chips included). */
function textContent(node: ReactNode): string {
  if (typeof node === "string" || typeof node === "number") return String(node);
  if (Array.isArray(node)) return node.map(textContent).join("");
  if (isValidElement<{ children?: ReactNode }>(node)) return textContent(node.props.children);
  return "";
}

/**
 * ENG-57281: whether the composer's text has a letter yet. Pass the raw input string where there is
 * one: the standard composer's formatters turn ANY non-empty input into an element, digits and emoji
 * too. For an element, its shown text is read instead.
 */
export function composerHasLetters(text: ReactNode): boolean {
  return messageDirection(typeof text === "string" ? text : textContent(text)) !== null;
}

/**
 * ENG-57281: the composer's typed text aligns by its own language, like a message bubble: English
 * starts on the left in an RTL screen, Arabic on the right in an LTR one. A TextInput takes one
 * textAlign for all its lines, so with letters the alignment is left unset (natural): each line then
 * follows its own first strong letter on iOS and Android. With no letter yet, the caret goes on the
 * side of the keyboard's language (`keyboard`, see useKeyboardDirection): an English keyboard starts
 * at the left of an RTL screen. No keyboard language, the kit's start edge (ENG-41384). A TextInput
 * draws its placeholder with the same textAlign, so while focused it moves with the caret.
 * `hasLetters`: composerHasLetters() of the raw input, computed once by the caller.
 */
export function useComposerTextAlign(
  hasLetters: boolean,
  keyboard?: Direction
): { textAlign?: "left" | "right" } {
  const start = useInputTextAlign();
  if (hasLetters) return NATURAL;
  return keyboard === "rtl" ? INPUT_RIGHT : keyboard === "ltr" ? INPUT_LEFT : start;
}

/**
 * ENG-41390: for drawings with fixed x positions (SVG loading skeletons). Flex layouts mirror by
 * themselves; an SVG doesn't, so it is flipped as a whole in RTL.
 */
const MIRROR_X = { transform: [{ scaleX: -1 }] } as const;
export function useRtlMirror() {
  return useKitRTL() ? MIRROR_X : undefined;
}

/**
 * ENG-41316: audio and video players read left to right in every language — play at the left, the
 * waveform or seek bar filling from the left (design: Audio Bubble, Media Recorder, RTL). The one
 * place the kit pins a direction; everything else follows the layout.
 */
export const PLAYER_DIRECTION = { direction: "ltr" } as const;
/** Player times (elapsed/total) align under the player's left end; iOS text ignores `direction`. */
export const PLAYER_TIME_ALIGN = { textAlign: "left", writingDirection: "ltr" } as const;
/**
 * ENG-41314: code reads left to right in every language (as on Android and Flutter). For a code
 * block's Text, before any integrator style: `textAlign: "left"` resolves against the node's own
 * direction (see ownLanguageTextStyle), and iOS text ignores `direction`, hence writingDirection.
 */
export const CODE_DIRECTION = { direction: "ltr", writingDirection: "ltr", textAlign: "left" } as const;

type ScrollViewRef = ComponentRef<typeof ScrollView>;
type ScrollStartProps = {
  ref?: (view: ScrollViewRef | null) => void;
  onLayout?: (e: LayoutChangeEvent) => void;
  onContentSizeChange?: (width: number, height: number) => void;
  onScrollBeginDrag?: (e: unknown) => void;
};
const NO_SCROLL_START: ScrollStartProps = {};

/**
 * ENG-41342: a horizontal ScrollView opens at its start edge in RTL on iOS. RN iOS mirrors an RTL
 * ScrollView with scaleX(-1) on the UIScrollView and on its zoom view; when the native view is
 * recycled (a remount, e.g. the Messages screen's composer key), prepareForRecycle sets zoomScale 1
 * after resetting the offset, UIKit reads the mirrored zoom view as zoom -1 and moves the offset to
 * the END, and reuse keeps it. So until the user drags, scroll back to the start whenever either
 * width changes. RN takes an RTL scrollTo x as contentWidth - width - x natively, so the start is
 * x = contentWidth - width. The state lives as long as one ScrollView: a new one (the toolbar
 * remounted after the voice recorder) starts undragged and unmeasured. Spread the result on the
 * ScrollView; LTR and Android get nothing.
 */
export function useIosRtlScrollStart(direction?: Direction): ScrollStartProps {
  const rtl = (direction ?? (I18nManager.isRTL ? "rtl" : "ltr")) === "rtl";
  const active = Platform.OS === "ios" && rtl;
  const size = useRef({ view: null as ScrollViewRef | null, content: 0, viewport: 0, dragged: false });
  return useMemo(() => {
    if (!active) return NO_SCROLL_START;
    const toStart = () => {
      const { content, viewport, dragged } = size.current;
      if (dragged || !viewport || content <= viewport) return;
      size.current.view?.scrollTo({ x: content - viewport, animated: false });
    };
    return {
      ref: (view) => {
        if (view !== size.current.view) size.current = { view, content: 0, viewport: 0, dragged: false };
      },
      onLayout: (e) => {
        size.current.viewport = e.nativeEvent.layout.width;
        toStart();
      },
      onContentSizeChange: (width) => {
        size.current.content = width;
        toStart();
      },
      onScrollBeginDrag: () => {
        size.current.dragged = true;
      },
    };
  }, [active]);
}
