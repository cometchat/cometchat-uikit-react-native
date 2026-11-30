import Foundation
import UIKit

/// ENG-57281: the writing direction of a keyboard's language (`UITextInputMode.primaryLanguage`), for
/// putting an empty composer paragraph's caret on that side. nil when the keyboard gives no language:
/// the emoji keyboard ("emoji", or no input mode at all), dictation ("dictation"), an empty code, or
/// one Locale has no direction for. Used by the editor and by CometChatKeyboardModule.
enum KeyboardLanguageDirection {
    static func of(_ language: String?) -> NSWritingDirection? {
        guard let language = language, !language.isEmpty,
              language != "emoji", language != "dictation" else { return nil }
        let direction: Locale.LanguageDirection
        if #available(iOS 16, *) {
            direction = Locale.Language(identifier: language).characterDirection
        } else {
            direction = Locale.characterDirection(forLanguage: language)
        }
        switch direction {
        case .rightToLeft: return .rightToLeft
        case .leftToRight: return .leftToRight
        default: return nil
        }
    }
}
