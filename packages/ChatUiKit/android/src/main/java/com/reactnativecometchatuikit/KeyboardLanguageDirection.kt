package com.reactnativecometchatuikit

import android.content.Context
import android.text.TextUtils
import android.view.View
import android.view.inputmethod.InputMethodManager
import java.util.Locale

/**
 * ENG-57281: the direction of the current keyboard's language, for putting an empty composer's caret
 * on that side. Used by RichTextEditorView (compact composer) and CometChatKeyboardModule (standard
 * composer).
 */
internal object KeyboardLanguageDirection {
    /**
     * true = right-to-left, false = left-to-right, null = the keyboard gave no language (emoji,
     * voice, a keyboard that reports none). Takes a BCP-47 tag ("ar-EG") or a legacy locale ("ar_EG").
     */
    fun isRtl(language: String?): Boolean? {
        val tag = language?.trim()?.replace('_', '-')
        if (tag.isNullOrEmpty()) return null
        val locale = Locale.forLanguageTag(tag)
        if (locale.language.isNullOrEmpty()) return null // "und", or not a language tag
        return TextUtils.getLayoutDirectionFromLocale(locale) == View.LAYOUT_DIRECTION_RTL
    }

    /**
     * The current keyboard's language: its subtype's language tag, else the subtype's locale string.
     * Android sends no event when the user switches keyboard languages, so callers poll this.
     */
    fun currentLanguage(context: Context): String? {
        val imm = context.getSystemService(Context.INPUT_METHOD_SERVICE) as? InputMethodManager ?: return null
        val subtype = try { imm.currentInputMethodSubtype } catch (e: Exception) { null } ?: return null
        return subtype.languageTag.takeUnless { it.isNullOrEmpty() }
            ?: @Suppress("DEPRECATION") subtype.locale.takeUnless { it.isNullOrEmpty() }
    }

    /** "rtl" / "ltr" / null for JS. */
    fun current(context: Context): String? = when (isRtl(currentLanguage(context))) {
        true -> "rtl"
        false -> "ltr"
        null -> null
    }
}
