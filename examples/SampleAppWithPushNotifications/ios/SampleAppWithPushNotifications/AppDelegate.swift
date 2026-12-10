import UIKit
import React
import React_RCTAppDelegate
import ReactAppDependencyProvider
import UserNotifications
import react_native_cometchat_push_notifications
import react_native_cometchat_push_notifications_voip

@main
class AppDelegate: UIResponder, UIApplicationDelegate {

  // SceneDelegate creates and owns the window, but this property must stay:
  // React Native still reads `application.delegate.window` directly, in
  // RCTDeviceInfo.interfaceOrientationDidChange and RCTLogBoxView. SceneDelegate assigns it.
  var window: UIWindow?
  var reactNativeDelegate: ReactNativeDelegate?
  var reactNativeFactory: RCTReactNativeFactory?
  var launchOptions: [UIApplication.LaunchOptionsKey: Any]?

  func application(
    _ application: UIApplication,
    didFinishLaunchingWithOptions launchOptions: [UIApplication.LaunchOptionsKey: Any]? = nil
  ) -> Bool {


    let delegate = ReactNativeDelegate()
    let factory = RCTReactNativeFactory(delegate: delegate)
    delegate.dependencyProvider = RCTAppDependencyProvider()
 
    reactNativeDelegate = delegate
    reactNativeFactory = factory

    // BEFORE React Native starts: a VoIP push that wakes a killed app has to reach CallKit
    // within about five seconds, long before the JS bridge exists. The VoIP package owns the
    // PushKit registry once installed; this core entry point hands off to it.
    CometChatPushNotificationsAppDelegate.registerForVoIPPushes()

    // NOTE: the package sets itself as the UNUserNotificationCenter delegate
    // (to honour showInForeground + emit notificationTapped), so the app does
    // not set one here.

    // React Native is started by SceneDelegate once a UIWindowScene exists.
    self.launchOptions = launchOptions

    return true
  }

  // MARK: - UIScene Life Cycle

  func application(
    _ application: UIApplication,
    configurationForConnecting connectingSceneSession: UISceneSession,
    options: UIScene.ConnectionOptions
  ) -> UISceneConfiguration {
    let configuration = UISceneConfiguration(
      name: "Default Configuration",
      sessionRole: connectingSceneSession.role
    )
    configuration.delegateClass = SceneDelegate.self
    return configuration
  }

   // MARK: - Standard APNs Token Methods

  func application(
    _ application: UIApplication,
    didRegisterForRemoteNotificationsWithDeviceToken deviceToken: Data
  ) {
    print("⚡️[AppDelegate] didRegisterForRemoteNotificationsWithDeviceToken deviceToken => \(deviceToken)")
    CometChatPushNotificationsAppDelegate.didRegisterAPNsToken(deviceToken)
  }

  func application(
    _ application: UIApplication,
    didFailToRegisterForRemoteNotificationsWithError error: Error
  ) {
    print("⚡️[AppDelegate] didFailToRegisterForRemoteNotificationsWithError => \(error)")
  }

  func application(
    _ application: UIApplication,
    didReceiveRemoteNotification userInfo: [AnyHashable : Any],
    fetchCompletionHandler completionHandler: @escaping (UIBackgroundFetchResult) -> Void
  ) {
    CometChatPushNotificationsAppDelegate.didReceiveRemoteNotification(userInfo)
    completionHandler(.noData)
  }

}
class ReactNativeDelegate: RCTDefaultReactNativeFactoryDelegate {
  override func sourceURL(for bridge: RCTBridge) -> URL? {
    self.bundleURL()
  }

  override func bundleURL() -> URL? {
#if DEBUG
    return RCTBundleURLProvider.sharedSettings().jsBundleURL(forBundleRoot: "index")
#else
    return Bundle.main.url(forResource: "main", withExtension: "jsbundle")
#endif
  }
}
