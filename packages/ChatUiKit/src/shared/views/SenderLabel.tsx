import React from "react";
import { StyleProp, Text, TextStyle, View, ViewStyle } from "react-native";
import { TEXT_START } from "../helper/layoutDirection";
import { isolateText } from "../helper/textDirection";

/**
 * "Name:" before a message preview (ENG-41391 and its reviews). The colon is its own Text right
 * after the name, so the row layout puts it between the name and the message in both directions
 * and for a name in any script, and a long name ellipsizes without taking the colon with it.
 * Name and colon share a gap-free row (the caller's row may space its children); the gap before
 * the message is a logical margin, not a trailing space (that one isn't drawn at the end of an
 * RTL label).
 */
export const SenderLabel = ({
  name,
  textStyle,
  containerStyle,
}: {
  name?: string | null;
  /** Font and colour, shared by the name and the colon. */
  textStyle?: StyleProp<TextStyle>;
  /** Layout limits for the label in the caller's row (max width, shrink). */
  containerStyle?: StyleProp<ViewStyle>;
}) => {
  if (!name) return null;
  return (
    // One accessibility stop for "Name:", as the single Text it replaces was.
    <View style={[ROW, containerStyle]} accessible accessibilityLabel={`${name}:`}>
      <Text style={[TEXT_START, textStyle, SHRINKS]} numberOfLines={1} ellipsizeMode='tail'>
        {isolateText(name)}
      </Text>
      <Text style={[textStyle, KEEPS]}>:</Text>
    </View>
  );
};

// No shrink by default, like a plain Text in a row; callers that should yield pass flexShrink/maxWidth.
const ROW: ViewStyle = { flexDirection: "row", alignItems: "center", flexShrink: 0, marginEnd: 4 };
// The caller's text style may carry a width (e.g. 90%); inside the label both parts hug their text.
const SHRINKS: TextStyle = { width: undefined, maxWidth: undefined, flexGrow: 0, flexShrink: 1 };
const KEEPS: TextStyle = { width: undefined, maxWidth: undefined, flexGrow: 0, flexShrink: 0 };
