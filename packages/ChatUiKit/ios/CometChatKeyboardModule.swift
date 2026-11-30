import Foundation
import React
import UIKit

/// The responder found by `sendAction(_:to: nil, …)`: UIKit delivers an untargeted action to the
/// first responder, which is the only responder whose `textInputMode` is the keyboard on screen.
private weak var cometChatFoundFirstResponder: UIResponder?

extension UIResponder {
    @objc fileprivate func cometChatReportFirstResponder(_ sender: Any?) {
        cometChatFoundFirstResponder = self
    }
}

/// ENG-57281: the direction of the current keyboard's language, for the standard composer (a React
/// Native TextInput), which cannot see the keyboard from JS. The compact composer reads its own
/// keyboard (RichTextEditorView). Events go out only while JS listens (startObserving).
@objc(CometChatKeyboardModule)
class CometChatKeyboardModule: RCTEventEmitter {

    static let directionChangeEvent = "keyboardDirectionChange"
    /// Set in start/stopObserving, so nothing is sent with no JS listener (as SoundPlayer.m does).
    private var hasListeners = false

    override class func requiresMainQueueSetup() -> Bool { return false }

    override func supportedEvents() -> [String]! { return [Self.directionChangeEvent] }

    override func startObserving() {
        hasListeners = true
        NotificationCenter.default.addObserver(
            self, selector: #selector(inputModeDidChange),
            name: UITextInputMode.currentInputModeDidChangeNotification, object: nil)
    }

    override func stopObserving() {
        hasListeners = false
        NotificationCenter.default.removeObserver(
            self, name: UITextInputMode.currentInputModeDidChangeNotification, object: nil)
    }

    @objc func getKeyboardDirection(
        _ resolve: @escaping RCTPromiseResolveBlock,
        reject: @escaping RCTPromiseRejectBlock
    ) {
        DispatchQueue.main.async { resolve(Self.currentDirection()) }
    }

    @objc private func inputModeDidChange() {
        // The first responder may report the new mode a moment after the notification. A keyboard
        // with no language (emoji panel, dictation) sends nothing, so the composer keeps its side.
        DispatchQueue.main.async { [weak self] in
            guard let self = self, self.hasListeners, let direction = Self.currentDirection() else { return }
            self.sendEvent(withName: Self.directionChangeEvent, body: ["direction": direction])
        }
    }

    /// "ltr" / "rtl" for the focused input's keyboard; nil with nothing focused or no language.
    private static func currentDirection() -> String? {
        cometChatFoundFirstResponder = nil
        UIApplication.shared.sendAction(
            #selector(UIResponder.cometChatReportFirstResponder(_:)), to: nil, from: nil, for: nil)
        let language = cometChatFoundFirstResponder?.textInputMode?.primaryLanguage
        cometChatFoundFirstResponder = nil
        switch KeyboardLanguageDirection.of(language) {
        case .rightToLeft?: return "rtl"
        case .leftToRight?: return "ltr"
        default: return nil
        }
    }
}
