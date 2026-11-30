#import <React/RCTBridgeModule.h>
#import <React/RCTEventEmitter.h>

@interface RCT_EXTERN_MODULE(CometChatKeyboardModule, RCTEventEmitter)

RCT_EXTERN_METHOD(getKeyboardDirection:(RCTPromiseResolveBlock)resolve
                  reject:(RCTPromiseRejectBlock)reject)

@end
