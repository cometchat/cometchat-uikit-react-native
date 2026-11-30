import { Icon, useCometChatLayoutDirection, useTheme } from "@cometchat/chat-uikit-react-native";
import { JSX, useMemo } from "react";
import {
  ColorValue,
  ImageSourcePropType,
  Modal,
  StyleSheet,
  Text,
  TouchableOpacity,
  TouchableWithoutFeedback,
  View,
  useWindowDimensions,
} from "react-native";

type CometChatTooltipMenuProps = {
  visible?: boolean;
  onDismiss?: () => void;
  onClose?: () => void;
  event: {
    nativeEvent: {
      pageX: number;
      pageY: number;
    };
  };
  menuItems: {
    text: string;
    onPress: () => void;
    textColor?: ColorValue;
    iconColor?: ColorValue;
    icon?: ImageSourcePropType | JSX.Element;
  }[];
};

export const TooltipMenu = (props: CometChatTooltipMenuProps) => {
  const { visible = false, onDismiss = () => null, onClose = () => null, event, menuItems } = props;
  const theme = useTheme();
  // A Modal is a new layout root: it doesn't inherit the kit's direction, so take it from the kit
  // (the "your own overlays" rule in the RTL guide) and lay the menu out from the start edge.
  const direction = useCometChatLayoutDirection();
  // The live window size: it changes on rotation and split screen.
  const { width: screenWidth, height: screenHeight } = useWindowDimensions();

  const position = useMemo(() => {
    const x = event.nativeEvent.pageX;
    const y = event.nativeEvent.pageY;
    const position: {
      start?: number;
      end?: number;
      maxWidth?: number;
      top?: number;
      bottom?: number;
    } = {};
    // Clamped, so a touch measured against a stale size still lands on screen.
    const fromStart = Math.min(Math.max(direction === "rtl" ? screenWidth - x : x, 0), screenWidth);
    // maxWidth keeps long or translated labels inside the window (they wrap instead).
    if (fromStart <= screenWidth / 3) {
      position.start = fromStart + 10;
      position.maxWidth = screenWidth - position.start - 12;
    } else {
      position.end = 12;
      position.maxWidth = screenWidth - 24;
    }

    if (y <= screenHeight / 2) {
      position.top = y + 20;
    } else if (y >= screenHeight / 2) {
      position.bottom = Math.max(screenHeight - y + 10, 40);
    }
    return position;
  }, [event, direction, screenWidth, screenHeight]);

  return (
    <Modal
      presentationStyle='overFullScreen'
      transparent={true}
      visible={visible}
      onRequestClose={onClose}
      onDismiss={onDismiss}
      animationType='fade'
    >
      <TouchableWithoutFeedback onPress={onClose}>
        <View style={[tooltipStyles.overlay, { direction }]}>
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
                      // Never wider than the menu's own cap (narrow split-screen windows).
                      minWidth: Math.min(160, position.maxWidth ?? 160),
                    },
                    i === 0
                      ? {
                          borderTopLeftRadius: theme.spacing.radius.r2,
                          borderTopRightRadius: theme.spacing.radius.r2,
                        }
                      : {},
                    i === menuItems.length - 1
                      ? {
                          borderBottomLeftRadius: theme.spacing.radius.r2,
                          borderBottomRightRadius: theme.spacing.radius.r2,
                        }
                      : {},
                  ]}
                >
                  <Icon
                    color={item.iconColor ?? theme.color.textSecondary}
                    size={theme.spacing.spacing.s6}
                    icon={item.icon}
                  />
                  <Text
                    style={[
                      {
                        flexShrink: 1,
                        color: item.textColor ?? theme.color.textPrimary,
                        ...theme.typography.heading4.regular,
                      },
                    ]}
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
