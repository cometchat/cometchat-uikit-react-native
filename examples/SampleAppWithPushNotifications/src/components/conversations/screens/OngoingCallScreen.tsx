import React, { useMemo, useRef } from 'react';
import { navigate, navigationRef } from '../../../navigation/NavigationService';
import { CometChatCalls } from '@cometchat/calls-sdk-react-native';
import { CometChatOngoingCall } from '@cometchat/chat-uikit-react-native';
import { SCREEN_CONSTANTS } from '../../../utils/AppConstants';
import type { RouteProp } from '@react-navigation/native';
import { RootStackParamList } from '../../../navigation/types';

type Props = {
  navigation: any;
  route: RouteProp<RootStackParamList, 'OngoingCallScreen'>;
};

const OngoingCallScreen = ({ route }: Props) => {
  const { sessionId, callType } = route.params;
  const isAudioOnly = callType === 'audio';

  // Ending a call this device is IN means leaving the Calls SDK session. For a 1:1 (prepared
  // as a peer call) that ends it for both sides, and the backend records the end from the
  // session.
  const leaveCallScreen = () => {
    CometChatCalls.endSession();
    navigate('BottomTabNavigator', undefined as any);
    navigationRef.reset({
      index: 0,
      routes: [{ name: SCREEN_CONSTANTS.BOTTOM_TAB_NAVIGATOR }],
    });
  };

  const callListener = useRef<any>(
    new CometChatCalls.OngoingCallListener({
      onCallEnded: leaveCallScreen,
      onCallEndButtonPressed: leaveCallScreen,
    }),
  );

  const callSettings = useMemo(() => {
    return new CometChatCalls.CallSettingsBuilder()
      .enableDefaultLayout(true)
      .setCallEventListener(callListener.current)
      .setIsAudioOnlyCall(isAudioOnly);
  }, [isAudioOnly]);

  if (!sessionId) return null;

  return (
    <CometChatOngoingCall
      sessionID={sessionId}
      callSettingsBuilder={callSettings}
    />
  );
};

export default OngoingCallScreen;
