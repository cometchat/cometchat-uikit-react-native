import React, { JSX } from "react";
import {
  ColorValue,
  DimensionValue,
  Image,
  Platform,
  ImageSourcePropType,
  ImageStyle,
  StyleProp,
  View,
  ViewStyle,
} from "react-native";
import { useTheme } from "../../theme";
import { ICONS } from "./icon-mapping";
import FormatListNumberedRtl from "./components/format-list-numbered-rtl";
import { useKitRTL } from "../helper/layoutDirection";

export type IconName = keyof typeof ICONS;

// ENG-41312: directional icons flip horizontally in RTL (design: Storybook RTL, measured
// scaleX(-1); per-OS column from decision D-RTL-1). Names are matched without "-fill".
const MIRROR_ALWAYS = new Set([
  "arrow-back", "arrow-forward", "chevron-left", "chevron-right",
  "send", "ai-send-button", "reply", "reply-all", "forward",
  "subdirectory-arrow-right", "subdirectory-arrow-left", "right-arrow",
  "call-made", "call-received", "call-missed", "call-missed-outgoing",
  "phone-incoming", "phone-outgoing", "phone-missed",
  "incoming-audio", "outgoing-audio", "incoming-video", "outgoing-video", "missed-video-call",
  "format-list-bulleted", "logout",
]);
// Android/web flip these; iOS draws real-world objects as-is (Apple's rule).
const MIRROR_ANDROID_ONLY = new Set(["videocam", "content-copy", "ai-copy-option", "chat", "sticker"]);
// "format-list-numbered" isn't flipped (that would mirror the digits): RTL swaps in its own
// drawing with the numbers on the right (ENG-41386).
const RTL_DRAWINGS: Partial<Record<string, React.ComponentType<any>>> = {
  "format-list-numbered": FormatListNumberedRtl,
};

export function shouldMirrorIcon(name: string, isRTL: boolean, os: string): boolean {
  if (!isRTL) return false;
  const base = name.endsWith("-fill") ? name.slice(0, -5) : name;
  return MIRROR_ALWAYS.has(base) || (os === "android" && MIRROR_ANDROID_ONLY.has(base));
}

const MIRROR_STYLE: ViewStyle = { transform: [{ scaleX: -1 }] };

type IconProps = {
  name?: IconName;
  color?: ColorValue;
  size?: DimensionValue;
  height?: DimensionValue;
  width?: DimensionValue;
  containerStyle?: StyleProp<ViewStyle>;
  imageStyle?: StyleProp<ImageStyle>;
  icon?: ImageSourcePropType | JSX.Element;
};

export const Icon = (props: IconProps) => {
  const theme = useTheme();
  const isRTL = useKitRTL();
  const {
    name,
    color = theme.color.textSecondary,
    containerStyle = {},
    height,
    width,
    size = theme.spacing.spacing.s6,
    imageStyle = { height: theme.spacing.spacing.s6, width: theme.spacing.spacing.s6 },
    icon = null,
  } = props;
  if (React.isValidElement(icon)) {
    return <View style={[containerStyle]}>{props.icon as JSX.Element}</View>;
  }
  if (props.icon) {
    const ImageComp = () => {
      if (typeof icon === "number") {
        return <Image source={icon} style={imageStyle} />;
      } else if (typeof icon === "string") {
        return <Image source={{ uri: icon }} style={imageStyle} />;
      }
      return <Image source={icon as ImageSourcePropType} style={imageStyle} />;
    };
    return (
      <View style={[containerStyle]}>
        <ImageComp />
      </View>
    );
  }
  if ("name" in props && name) {
    const IconComponent = (isRTL && RTL_DRAWINGS[name]) || ICONS[name];
    if (IconComponent) {
      const mirror = shouldMirrorIcon(name, isRTL, Platform.OS);
      // The flip goes on the icon's own container, after containerStyle so it wins. No extra
      // wrapper view: an added non-collapsable child under a flattened container crashed
      // Fabric on Android ("addViewAt: failed to insert view", ENG-41312 A/B, 5/5 vs 0/5).
      return (
        <View style={[containerStyle, mirror && MIRROR_STYLE]}>
          <IconComponent
            color={color as any}
            height={typeof height === "number" ? height : (size as number)}
            width={typeof width === "number" ? width : (size as number)}
          />
        </View>
      );
    }
  }
  return null;
};
