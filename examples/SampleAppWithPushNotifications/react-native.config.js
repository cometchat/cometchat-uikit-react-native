// react-native-performance is here only because @cometchat/calls-sdk-react-native 5.1 requires it
// from its polyfill at import time. Its iOS native module (5.1.4) does not compile against RN 0.87,
// and its JS falls back to the pure-JS Performance API when the native module is absent, so it is
// left unlinked on iOS. Android still links and builds it.
module.exports = {
  dependencies: {
    'react-native-performance': {
      platforms: { ios: null },
    },
  },
};
