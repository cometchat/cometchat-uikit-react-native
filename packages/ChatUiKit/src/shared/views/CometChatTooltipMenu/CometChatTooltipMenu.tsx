import { JSX, useMemo } from "react";
import {
  ColorValue,
  ImageSourcePropType,
  ImageStyle,
  Modal,
  StyleSheet,
  Text,
  TextStyle,
  TouchableOpacity,
  TouchableWithoutFeedback,
  useWindowDimensions,
  View,
  ViewStyle,
} from "react-native";
import { useTheme } from "../../../theme";
import { Icon } from "../../icons/Icon";
import { tooltipPosition } from "./tooltipPosition";
import { directionStyle, useComponentLayoutDirection, useKitRTL } from "../../helper/layoutDirection";

/**
 * Interface for the menu items (tooltip actions).
 */
export interface MenuItemInterface {
  text: string;
  translationKey?: string; // for localization
  onPress: () => void;
  icon?: ImageSourcePropType | JSX.Element;
  textStyle?: TextStyle;
  iconStyle?: ImageStyle;
  iconContainerStyle?: ViewStyle;
  disabled?: boolean;
}

/**
 * Props for the CometChatTooltipMenu component.
 */
type CometChatTooltipMenuProps = {
  /**
   * Controls the visibility of the tooltip menu.
   */
  visible?: boolean;
  /**
   * Callback function invoked when the tooltip menu is dismissed.
   */
  onDismiss?: () => void;
  /**
   * Callback function invoked when the tooltip menu is closed.
   */
  onClose?: () => void;
  /**
   * The event object containing the coordinates where the tooltip menu should appear.
   */
  event: {
    nativeEvent: {
      /**
       * The X coordinate of the event.
       */
      pageX: number;
      /**
       * The Y coordinate of the event.
       */
      pageY: number;
    };
  };
  /**
   * An array of menu item objects that define the options in the tooltip menu.
   */
  menuItems: MenuItemInterface[];
};

export const CometChatTooltipMenu = (props: CometChatTooltipMenuProps) => {
  const { visible = false, onDismiss = () => null, onClose = () => null, event, menuItems } = props;
  const theme = useTheme();
  // The live window size: it changes on rotation, split screen and foldables.
  const { width, height } = useWindowDimensions();
  const isRTL = useKitRTL();
  // Modal content is a new native root: give it the opener's direction (§4.7).
  const direction = useComponentLayoutDirection();

  const position = useMemo(
    () => tooltipPosition(event.nativeEvent.pageX, event.nativeEvent.pageY, width, height, isRTL),
    [event, width, height, isRTL]
  );

  return (
    <Modal
      presentationStyle='overFullScreen'
      transparent={true}
      visible={visible}
      onRequestClose={onClose}
      onDismiss={onDismiss}
      animationType='none'
    >
      <TouchableWithoutFeedback onPress={onClose}>
        <View style={[tooltipStyles.overlay, directionStyle(direction)]}>
          <View
            style={[
              tooltipStyles.menu,
              position,
              {
                backgroundColor: theme.color.background1,
                borderWidth: 1,
                borderColor: theme.color.borderLight,
                borderRadius: theme.spacing.radius.r2,
                shadowColor: theme.color.neutral900,
              },
            ]}
          >
            {menuItems.map((item, i) => {
              return (
                <TouchableOpacity
                  key={i} // Ensure each item has a unique key
                  onPress={() => {
                    item.onPress();
                    onClose();
                  }}
                  style={[
                    {
                      flexDirection: "row",
                      alignItems: "center",
                      paddingVertical: 10,
                      paddingHorizontal: 16,
                      gap: 8,
                      backgroundColor: theme.color.background1,
                      minWidth: 160,
                    },
                    i === 0
                      ? {
                          borderTopStartRadius: theme.spacing.radius.r2,
                          borderTopEndRadius: theme.spacing.radius.r2,
                        }
                      : {},
                    i === menuItems.length - 1
                      ? {
                          borderBottomStartRadius: theme.spacing.radius.r2,
                          borderBottomEndRadius: theme.spacing.radius.r2,
                        }
                      : {},
                  ]}
                >
                  <Icon
                    color={item?.iconStyle?.tintColor ?? theme.color.textSecondary}
                    size={item?.iconStyle?.height ?? theme.spacing.spacing.s6}
                    height={item?.iconStyle?.height ?? theme.spacing.spacing.s6}
                    width={item?.iconStyle?.width ?? theme.spacing.spacing.s6}
                    icon={item.icon}
                    containerStyle={item?.iconContainerStyle}
                  />
                  <Text
                    style={{
                      // Shrinks inside the menu's maxWidth, so a long label wraps instead of
                      // overflowing the menu.
                      flexShrink: 1,
                      color: theme.color.textPrimary,
                      ...theme.typography.heading4.regular,
                      ...item?.textStyle,
                    }}
                  >
                    {item.text}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>
        </View>
      </TouchableWithoutFeedback>
    </Modal>
  );
};

const tooltipStyles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: "transparent",
    justifyContent: "center",
    alignItems: "center",
  },
  menu: {
    position: "absolute",
    shadowOffset: {
      width: 0,
      height: 8,
    },
    shadowOpacity: 0.025,
    shadowRadius: 4,
    elevation: 3,
  },
  menuItem: {
    fontSize: 16,
    paddingVertical: 5,
  },
});
