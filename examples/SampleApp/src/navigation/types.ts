import { NavigatorScreenParams } from '@react-navigation/native';
import { CometChat } from '@cometchat/chat-sdk-react-native';

export type RootStackParamList = {
  Login: undefined;
  BottomTabNavigator: NavigatorScreenParams<BottomTabParamList>;
  AppCredentials: undefined;
  SampleUser: undefined;
  Conversation: undefined;
  CreateConversation: undefined;
  Messages: {
    user?: CometChat.User;
    group?: CometChat.Group;
    fromMention?: boolean;
    fromMessagePrivately?: boolean;
    parentMessageId?: string;
    messageId?: string;
    searchKeyword?: string;
    navigatedFromSearch?: boolean;
  };
  SearchMessages: {
    user?: CometChat.User;
    group?: CometChat.Group;
  };
  AIAgents: undefined;
  BannedMembers: undefined;
  UserInfo: {
    user: CometChat.User;
  };
  GroupInfo: {
    group: CometChat.Group;
  };
  ThreadView: {
    message: CometChat.BaseMessage;
    user?: CometChat.User;
    group?: CometChat.Group;
    highlightMessageId?: string;
  };
  AddMember: {
    group: CometChat.Group;
  };
  TransferOwnershipSection: {
    group: CometChat.Group;
  };
  BannedMember: {
    group: CometChat.Group;
  };
  ViewMembers: {
    group: CometChat.Group;
  };
  Users: undefined;
  Groups: undefined;
  SavedMessages: undefined;
  PinnedMessages: { user?: any; group?: any } | undefined;
  QRScreen: undefined;
};

export type BottomTabParamList = {
  Chats: undefined;
  Users: undefined;
  Groups: undefined;
};
