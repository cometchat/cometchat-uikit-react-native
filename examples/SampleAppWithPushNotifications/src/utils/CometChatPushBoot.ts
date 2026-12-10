/**
 * Push and calling, started at the app's ENTRY POINT — before anything else is awaited.
 *
 * A call push can be what started this process. The ring window is measured from the caller's
 * side, so every await that happens before the calls package is wired up is spent out of it:
 * a credentials read, the UI Kit init, a login. Starting here, at module scope imported from
 * index.js, is what makes a cold-launched call survive.
 *
 * The app id and region are deliberately NOT passed: the core package inherits them from the
 * Chat SDK when it registers a token (which needs a logged-in user, so the Chat SDK exists by
 * then). Passing them here would pin the app to AppConstants and break an app whose
 * credentials come from the AppCredentials screen.
 */
import {
  CometChatPushNotifications,
  CometChatPNHelper,
} from '@cometchat/push-notifications-react-native';
import {CometChatVoipNotifications} from '@cometchat/push-notifications-voip-react-native';

import {AppConstants} from './AppConstants';

/**
 * The one configuration, used by both the boot init and the re-init after login. Kept in one
 * place because re-running `init()` with anything less drops the options the first run set.
 */
export const pushConfig = {
  fcmProviderId: AppConstants.fcmProviderId,
  apnsProviderId: AppConstants.apnsProviderId,
  // Monochrome status-bar icon; without it Android falls back to the launcher icon, which
  // renders as a solid square.
  notificationSmallIcon: 'ic_notification',
  // The name CallKit shows on the incoming-call screen.
  callKitName: 'Sample App',
  // Show the chat notification while the app is open too.
  showInForeground: true,
};

/**
 * Re-run the core init once the Chat SDK is up and a user is logged in.
 *
 * The boot init runs before `CometChatUIKit.init()`, so it could not save the chat settings a
 * killed process needs, and nobody was logged in for the push token to register under.
 * `init()` disposes and re-configures, so running it a second time with the SAME config is
 * safe and is what the SDK expects.
 */
export async function refreshPushAfterLogin(): Promise<void> {
  await CometChatPushNotifications.init(pushConfig);
}

/**
 * Resolves once push is initialised. Awaited by `setupVoipOnLogin` so the login path does not
 * race the boot.
 */
export const pushBoot: Promise<void> = (async () => {
  // This app does chat as well as calls, so it uses the chat shape: the CORE takes the whole
  // configuration, and the calls package's init() is then called with NOTHING. Passing a
  // config to the calls package instead re-runs this initialisation and drops every chat
  // option set here.
  await CometChatPushNotifications.init(pushConfig);
  await CometChatVoipNotifications.init();

  // Ask for the notification permission AFTER both init() calls on purpose: anything awaited
  // before them is spent out of the cold-launch ring window. Incoming CALLS do not need it —
  // iOS rings through PushKit and Android through the call channel — so a denial costs
  // notifications, not calls, and must not stop boot.
  try {
    if (!(await CometChatPNHelper.hasNotificationPermission())) {
      await CometChatPNHelper.requestNotificationPermission();
    }
  } catch (e) {
    console.log('[CometChatPush] notification permission request failed', e);
  }

  // Microphone + camera must be granted before an answered call connects: the Calls SDK's
  // ongoing-call foreground service crashes without them on Android 14+. Requested only after
  // the notification prompt has been answered, because Android allows one runtime prompt at a
  // time. No-op on iOS.
  try {
    await CometChatPNHelper.requestCallPermissions();
  } catch (e) {
    console.log('[CometChatPush] call permission request failed', e);
  }
})().catch(e => {
  console.log('[CometChatPush] boot init failed', e);
});
