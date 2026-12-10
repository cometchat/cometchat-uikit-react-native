import React, { useEffect, useMemo, useState } from 'react';
import { Image, StyleProp, StyleSheet, Text, TextStyle, View, ViewStyle } from 'react-native';
import { CometChat } from '@cometchat/chat-sdk-react-native';
import { CometChatTheme } from '../../../theme/type';
import { useMediaOutOfReach, useOfflineMediaUri } from '../../offline/useOfflineMediaUri';
import { isMediaOutOfReach, requestMediaDownload, shouldUseCachedMedia } from '../../offline/media';
import { MediaOutOfReachLabel } from '../../offline/OfflineViews';
import { t as translate } from '../../resources/CometChatLocalizeNew/LocalizationManager';
import { useTheme } from '../../../theme';
import { useCompTheme } from '../../../theme/hook';
import { deepMerge } from '../../helper/helperFunctions';
import { CometChatUIKit } from '../../CometChatUiKit';
import { CometChatMediaViewer } from '../CometChatMediaViewer';
import { CometChatCaptionText } from '../CometChatCaptionText';
import { Icon } from '../../icons/Icon';
import { isImageMime } from '../CometChatMediaViewer/mediaViewerUtils';
import { localizeDigits } from '../../helper/LocalizedDateHelper';
import { pinLtr } from '../../helper/textDirection';
import { useTapHandlers } from '../../utils/tapGesture';
// The hook module itself: the folder index also loads the I18n provider.
import { useCometChatTranslation } from '../../resources/CometChatLocalizeNew/useCometChatTranslationHook';
import { AdditionalParams } from "../../base/Types";

// ---------------------------------------------------------------------------
// Design doc §8.1 — ImagesBubble: renders a single-kind IMAGE message (all images after the §7 fan-out)
// as a WhatsApp-style collage grid + a batch-spanning fullscreen viewer. Independent of the
// VideosBubble — image cells only (no video scrim / play button / duration chip / server thumbnails).
// ---------------------------------------------------------------------------

interface BorderRadii {
  topStart?: number;
  topEnd?: number;
  bottomStart?: number;
  bottomEnd?: number;
}

// ---- Cell ----------------------------------------------------------------

interface ImageCellProps {
  attachment: CometChat.Attachment;
  aspectRatio?: number;
  radii: BorderRadii;
  onPress?: () => void;
  testID?: string;
  overflowCount?: number;
  cellStyle?: StyleProp<ViewStyle>;
  overflowOverlayStyle?: StyleProp<ViewStyle>;
  overflowTextStyle?: TextStyle;
}

const ImageCell = ({
  attachment,
  aspectRatio = 1,
  radii,
  onPress,
  testID,
  overflowCount,
  cellStyle,
  overflowOverlayStyle,
  overflowTextStyle,
}: ImageCellProps) => {
  const theme = useTheme();
  const { language } = useCometChatTranslation();
  // Offline ON: the SDK's cached copy when it has one, else the URL (exactly today's with offline off).
  const imageUri = useOfflineMediaUri(attachment);
  // An IMAGE bubble previews images only. A non-image attachment (video/audio/file) OR an image that
  // can't be decoded (unsupported format / dead URL → onError) shows a "no preview" placeholder cell
  // instead of a broken/blank tile.
  const [failed, setFailed] = useState(false);
  // Offline ON: a reconnect or a finished download gets another try at the image.
  const outOfReach = useMediaOutOfReach(attachment);
  useEffect(() => {
    if (!outOfReach && shouldUseCachedMedia()) setFailed(false);
  }, [outOfReach, imageUri]);
  const handlePress = () => {
    // Offline ON: no copy on the device and no connection, so the viewer would only show an error.
    if (isMediaOutOfReach(attachment)) return;
    // Offline ON, online, no copy on the device: ask the SDK for one (AC-12.3).
    if (requestMediaDownload(attachment)) setFailed(false);
    onPress?.();
  };
  // Raw touches, not a Touchable: the message row keeps the touch, so a long-press opens the options.
  const tap = useTapHandlers(handlePress);
  const mime = attachment.getMimeType?.() ?? '';
  // Placeholder only for a KNOWN non-image kind (a proper "type/subtype" mime that isn't image/*) or a
  // genuine decode failure (onError). An empty / bare-extension mime — e.g. an optimistic OUTGOING
  // attachment the instant you press send, before the confirmed message resolves — is treated as an
  // image so a valid image never flashes the "no preview" placeholder for a frame before it loads.
  const showPlaceholder = (mime.includes('/') && !isImageMime(mime)) || failed;
  const borderStyle = {
    borderTopStartRadius: radii.topStart ?? 0,
    borderTopEndRadius: radii.topEnd ?? 0,
    borderBottomStartRadius: radii.bottomStart ?? 0,
    borderBottomEndRadius: radii.bottomEnd ?? 0,
  };

  return (
    <View
      testID={testID}
      {...tap}
      style={[{ flex: 1, aspectRatio, overflow: 'hidden' }, borderStyle, cellStyle]}
      accessibilityRole="button"
      accessibilityLabel={attachment.getName()}
    >
      {showPlaceholder ? (
        <View
          testID="grid-cell-nopreview"
          style={[StyleSheet.absoluteFill, borderStyle, { backgroundColor: theme.color.neutral200, justifyContent: 'center', alignItems: 'center' }]}
        >
          <Icon name="unknown-file-type" size={theme.spacing.spacing.s12} />
          {failed && shouldUseCachedMedia() ? (
            // Offline ON: never downloaded and not reachable now (AC-12.3).
            <MediaOutOfReachLabel
              t={translate}
              textStyle={{ color: theme.color.textSecondary }}
            />
          ) : null}
        </View>
      ) : (
        <Image
          source={{ uri: imageUri }}
          style={[StyleSheet.absoluteFill, borderStyle]}
          resizeMode="cover"
          onError={() => setFailed(true)}
        />
      )}

      {overflowCount != null && overflowCount > 0 && (
        <View
          testID="grid-overflow"
          pointerEvents="none"
          style={[StyleSheet.absoluteFill, { backgroundColor: theme.color.mediaOverlay, justifyContent: 'center', alignItems: 'center' }, overflowOverlayStyle]}
        >
          {/* heading1.bold = { fontSize: 24, fontWeight: '700' }; letterSpacing -0.5 is a micro-adjust. */}
          {/* Android ENG-57501: the language's digits, pinned LTR so RTL never draws "3+". */}
          <Text style={[{ ...theme.typography.heading1.bold, color: theme.color.staticWhite, letterSpacing: -0.5 }, overflowTextStyle]}>{pinLtr(localizeDigits(`+${overflowCount}`, language))}</Text>
        </View>
      )}
    </View>
  );
};

// ---- Grid layout (by count) ----------------------------------------------

const ImageGrid = ({
  attachments,
  onAttachmentPress,
  containerStyle,
  cellStyle,
  overflowOverlayStyle,
  overflowTextStyle,
}: {
  attachments: CometChat.Attachment[];
  onAttachmentPress: (attachment: CometChat.Attachment, index: number) => void;
  containerStyle?: StyleProp<ViewStyle>;
  cellStyle?: StyleProp<ViewStyle>;
  overflowOverlayStyle?: StyleProp<ViewStyle>;
  overflowTextStyle?: TextStyle;
}) => {
  const theme = useTheme();
  const GAP = theme.spacing.spacing.s0_5; // 2 — inter-tile gutter
  const CORNER = theme.spacing.radius.r2; // tiles nest at radius_2 (8)
  const count = attachments.length;
  if (count === 0) return null;

  const cell = (i: number, radii: BorderRadii, aspectRatio?: number, overflowCount?: number) => (
    <ImageCell
      testID={`grid-cell-${i}`}
      attachment={attachments[i]}
      aspectRatio={aspectRatio}
      radii={radii}
      overflowCount={overflowCount}
      onPress={() => onAttachmentPress(attachments[i], i)}
      cellStyle={cellStyle}
      overflowOverlayStyle={overflowOverlayStyle}
      overflowTextStyle={overflowTextStyle}
    />
  );

  const renderLayout = () => {
    if (count === 1) {
      return (
        <View style={{ flexDirection: 'row' }}>
          {cell(0, { topStart: CORNER, topEnd: CORNER, bottomStart: CORNER, bottomEnd: CORNER }, 4 / 3)}
        </View>
      );
    }
    if (count === 2) {
      return (
        <View style={{ flexDirection: 'row', gap: GAP }}>
          {cell(0, { topStart: CORNER, bottomStart: CORNER })}
          {cell(1, { topEnd: CORNER, bottomEnd: CORNER })}
        </View>
      );
    }
    if (count === 3) {
      return (
        <View style={{ gap: GAP }}>
          <View style={{ flexDirection: 'row' }}>{cell(0, { topStart: CORNER, topEnd: CORNER }, 4 / 3)}</View>
          <View style={{ flexDirection: 'row', gap: GAP }}>
            {cell(1, { bottomStart: CORNER })}
            {cell(2, { bottomEnd: CORNER })}
          </View>
        </View>
      );
    }
    if (count === 4) {
      return (
        <View style={{ gap: GAP }}>
          <View style={{ flexDirection: 'row', gap: GAP }}>
            {cell(0, { topStart: CORNER })}
            {cell(1, { topEnd: CORNER })}
          </View>
          <View style={{ flexDirection: 'row', gap: GAP }}>
            {cell(2, { bottomStart: CORNER })}
            {cell(3, { bottomEnd: CORNER })}
          </View>
        </View>
      );
    }
    // 5+ → 2×2 with a "+N" overlay on the 4th slot
    const overflowCount = count - 4;
    return (
      <View style={{ gap: GAP }}>
        <View style={{ flexDirection: 'row', gap: GAP }}>
          {cell(0, { topStart: CORNER })}
          {cell(1, { topEnd: CORNER })}
        </View>
        <View style={{ flexDirection: 'row', gap: GAP }}>
          {cell(2, { bottomStart: CORNER })}
          {cell(3, { bottomEnd: CORNER }, undefined, overflowCount)}
        </View>
      </View>
    );
  };

  return <View style={[styles.gridContainer, containerStyle]}>{renderLayout()}</View>;
};

// ---- Bubble --------------------------------------------------------------

export interface CometChatImagesBubbleProps {
  message: CometChat.MediaMessage;
  theme: CometChatTheme;
  /** Per-instance style overrides — shares the `mediaGridBubbleStyles` theme key with VideosBubble. */
  style?: CometChatTheme["mediaGridBubbleStyles"];
  /** Render-time params from the message list — carries the consumer's `textFormatters`. */
  additionalParams?: AdditionalParams;
}

/**
 * Renders a single-kind IMAGE message (all images, after the §7 fan-out) as a grid, with a
 * batch-spanning fullscreen pager on tap. Fully independent of CometChatVideosBubble.
 */
export function CometChatImagesBubble({
  message: initialMessage,
  theme,
  style,
  additionalParams,
}: CometChatImagesBubbleProps) {
  const compTheme = useCompTheme();
  const s = deepMerge(theme.mediaGridBubbleStyles ?? {}, compTheme.mediaGridBubbleStyles ?? {}, style ?? {});
  const [viewerVisible, setViewerVisible] = useState(false);
  const [viewerInitialIndex, setViewerInitialIndex] = useState(0);
  // §8.2 — the media set fed to the fullscreen pager (batch-spanning union when the list provides it).
  const [viewerItems, setViewerItems] = useState<CometChat.Attachment[]>([]);
  // §8.7 — local copy so onMessageEdited can refresh a caption edit.
  const [message, setMessage] = useState<CometChat.MediaMessage>(initialMessage);

  // An IMAGE message renders ALL its attachments; off-kind ones (video/audio/file) show a "no preview"
  // placeholder cell + a "No preview available" fullscreen. getAttachments() preserves pick order.
  const allAttachments = useMemo(
    () => (message.getAttachments?.() ?? []).filter((a) => a != null && typeof a.getUrl === 'function'),
    [message]
  );
  const caption = message.getCaption() ?? '';
  const isSentByMe = message.getSender()?.getUid() === CometChatUIKit.loggedInUser?.getUid();

  useEffect(() => {
    setMessage(initialMessage);
  }, [initialMessage]);

  if (allAttachments.length === 0) return null;

  return (
    <View testID="bubble-image">
      <ImageGrid
        attachments={allAttachments}
        containerStyle={s.containerStyle}
        cellStyle={s.cellStyle}
        overflowOverlayStyle={s.overflowOverlayStyle}
        overflowTextStyle={s.overflowTextStyle}
        onAttachmentPress={(_, index) => {
          // Page THIS message's attachments (grid & viewer share the same list → index aligns).
          // The viewer renders off-kind items (non-image) as "No preview available".
          setViewerItems(allAttachments);
          setViewerInitialIndex(index);
          setViewerVisible(true);
        }}
      />
      {Boolean(caption) && (
        <CometChatCaptionText
          message={message}
          additionalParams={additionalParams}
          caption={caption}
          theme={theme}
          containerStyle={{
            paddingHorizontal: theme.spacing.padding.p3,
            paddingTop: theme.spacing.padding.p2,
            paddingBottom: theme.spacing.padding.p1,
          }}
          textStyle={{
            ...theme.typography.body.regular,
            color: isSentByMe ? theme.color.staticWhite : theme.color.neutral900,
          }}
        />
      )}
      <CometChatMediaViewer
        mediaItems={viewerItems.length > 0 ? viewerItems : allAttachments}
        canPreview={(att) => isImageMime(att.getMimeType?.() ?? '')}
        startIndex={viewerInitialIndex}
        visible={viewerVisible}
        message={message}
        onClose={() => setViewerVisible(false)}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  // Standard media footprint (240 − 4 − 4 padding) as the grid's MIN width; alignSelf:'stretch' lets it
  // grow to fill a wider sibling, maxWidth:'100%' clamps it in a narrower one.
  gridContainer: {
    alignSelf: 'stretch',
    minWidth: 232,
    maxWidth: '100%',
  },
});
