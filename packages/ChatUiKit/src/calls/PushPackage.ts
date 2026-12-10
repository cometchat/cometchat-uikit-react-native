declare const require: any;

/**
 * Presence check for the Push Notifications 2.0 packages, modelled on {@link CallingPackage}.
 *
 * The two push packages are OPTIONAL peers (see package.json `peerDependenciesMeta`): a
 * chat-only app installs neither, and a ringing app installs
 * `@cometchat/push-notifications-react-native` alone or both it and
 * `@cometchat/push-notifications-voip-react-native`. A bare `import` of either at module scope
 * would therefore throw at bundle time for the apps that do not have them — which is exactly
 * why every Kit reach into the Calls SDK goes through CallingPackage rather than importing it,
 * and why every Kit reach into the push packages must go through here.
 *
 * ONE place requires them, so there is one place to look when a host app's install does not
 * match what the Kit expects. Nothing else in the Kit may `require("@cometchat/push-...")`:
 * `calls/CallingExtensionDecorator.tsx` is the intended single consumer.
 *
 * Note the two are requireable INDEPENDENTLY. The voip package imports from the push package
 * (it builds on its `CometChatPushCore` seam), so voip-without-push cannot happen, but
 * push-without-voip is the normal shape of an app that only wants notifications and no
 * CallKit/ConnectionService ring — so they get a flag each rather than one shared flag.
 *
 * Unlike CallingPackage, the flag is set only once the handle actually resolved. A require that
 * succeeds but hands back a module without the expected export (a version mismatch, a broken
 * build) would otherwise report "installed" and every caller would then crash on the first
 * property access instead of taking its degraded path.
 */

let isPushPackageInstalled = false;
let CometChatPushNotifications: any;
let CometChatPNHelper: any;

try {
  const pushPackage = require("@cometchat/push-notifications-react-native");
  CometChatPushNotifications = pushPackage?.CometChatPushNotifications;
  CometChatPNHelper = pushPackage?.CometChatPNHelper;
  isPushPackageInstalled = !!CometChatPushNotifications;
} catch (error) {
  // Not installed. Every consumer must degrade to its pre-push behaviour, not throw.
  isPushPackageInstalled = false;
}

let isVoipPackageInstalled = false;
let CometChatVoipNotifications: any;

try {
  const voipPackage = require("@cometchat/push-notifications-voip-react-native");
  CometChatVoipNotifications = voipPackage?.CometChatVoipNotifications;
  isVoipPackageInstalled = !!CometChatVoipNotifications;
} catch (error) {
  // Not installed, or installed without the push package it builds on.
  isVoipPackageInstalled = false;
}

export const PushPackage = {
  isPushPackageInstalled,
  CometChatPushNotifications,
  CometChatPNHelper,
  isVoipPackageInstalled,
  CometChatVoipNotifications,
};
