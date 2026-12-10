import {AppRegistry} from 'react-native';

// Before anything is AWAITED: a call push may be what started this process, and every await
// ahead of this one is spent out of the caller's ring window. Kept below the react-native
// import deliberately — the push packages reach for native modules while their module bodies
// run, so nothing is gained by evaluating them before React Native itself.
import './src/utils/CometChatPushBoot';
import App from './App';
import {name as appName} from './app.json';
import AppErrorBoundary from './AppErrorBoundary';
import {ActiveChatProvider} from './src/utils/ActiveChatContext';
import {registerBackgroundCallTask} from '@cometchat/push-notifications-voip-react-native';

// Lets a FULLY KILLED Android app send a notification's inline reply, and reject a call
// declined from its notification. Registers the package's headless task; no-op on iOS.
registerBackgroundCallTask();

if (global?.ErrorUtils) {
  const defaultHandler = global.ErrorUtils.getGlobalHandler();

  function globalErrorHandler(error, isFatal) {
    console.log(
      '[GlobalErrorHandler]:',
      isFatal ? 'Fatal:' : 'Non-Fatal:',
      error,
    );
    defaultHandler?.(error, isFatal);
  }

  global.ErrorUtils.setGlobalHandler(globalErrorHandler);
}

if (typeof process === 'object' && process.on) {
  process.on('unhandledRejection', (reason, promise) => {
    console.log('[Unhandled Promise Rejection]:', reason);
  });
}

const Root = () => (
  <AppErrorBoundary>
    <ActiveChatProvider>
      <App />
    </ActiveChatProvider>
  </AppErrorBoundary>
);

AppRegistry.registerComponent(appName, () => Root);