package com.reactnativecometchatuikit

import android.os.Handler
import android.os.Looper
import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.LifecycleEventListener
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import com.facebook.react.modules.core.DeviceEventManagerModule

/**
 * ENG-57281: the keyboard's direction for the standard composer (a React Native TextInput), which
 * cannot see the keyboard from JS. JS listens only while the input is focused with no letter yet.
 */
class CometChatKeyboardModule(reactContext: ReactApplicationContext)
  : ReactContextBaseJavaModule(reactContext), LifecycleEventListener {

  override fun getName() = "CometChatKeyboardModule"

  companion object {
    const val EVENT = "keyboardDirectionChange"
  }

  /** The keyboard's direction ("rtl"/"ltr"/null). A seam so tests can stand in a keyboard. */
  internal var readDirection: () -> String? = { KeyboardLanguageDirection.current(reactApplicationContext) }

  private val main = Handler(Looper.getMainLooper())
  // Touched on the main thread only.
  private var listeners = 0
  private var paused = false

  // Polls only while JS listens (a focused standard composer with no letter yet) and the app is in
  // the foreground.
  private val watcher = KeyboardDirectionWatcher(
    post = { task, delay -> main.postDelayed(task, delay) },
    cancel = { main.removeCallbacks(it) },
    read = { when (readDirection()) { "rtl" -> true; "ltr" -> false; else -> null } },
    shouldPoll = { listeners > 0 && !paused },
    onChange = { rtl -> emit(if (rtl) "rtl" else "ltr") },
  )

  // After the fields above: registering can call onHostResume straight away.
  init {
    reactContext.addLifecycleEventListener(this)
  }

  private fun emit(direction: String) {
    if (!reactApplicationContext.hasActiveReactInstance()) return
    val body = Arguments.createMap().apply { putString("direction", direction) }
    reactApplicationContext
      .getJSModule(DeviceEventManagerModule.RCTDeviceEventEmitter::class.java)
      .emit(EVENT, body)
  }

  @ReactMethod
  fun getKeyboardDirection(promise: Promise) {
    try {
      promise.resolve(readDirection())
    } catch (e: Exception) {
      promise.reject("ERROR", e.message)
    }
  }

  // NativeEventEmitter calls these when JS adds and removes listeners.
  @ReactMethod
  fun addListener(eventName: String) {
    main.post {
      if (listeners++ == 0) watcher.prime()
    }
  }

  @ReactMethod
  fun removeListeners(count: Int) {
    main.post {
      listeners = (listeners - count).coerceAtLeast(0)
      watcher.schedule()
    }
  }

  // Backgrounded: no polling. Back: resume if JS still listens.
  override fun onHostPause() {
    main.post { paused = true; watcher.schedule() }
  }

  override fun onHostResume() {
    main.post { paused = false; watcher.schedule() }
  }

  override fun onHostDestroy() {
    main.post { paused = true; watcher.schedule() }
  }

  override fun invalidate() {
    // Also stops add/resume tasks already queued with main.post from restarting the poll.
    watcher.invalidate()
    reactApplicationContext.removeLifecycleEventListener(this)
    super.invalidate()
  }
}
