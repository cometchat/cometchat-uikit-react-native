package com.reactnativecometchatuikit

/**
 * ENG-57281: re-reads the keyboard language's direction on a timer, for putting an empty composer's
 * caret on that side. Shared by RichTextEditorView (compact composer) and CometChatKeyboardModule
 * (standard composer); each caller decides when polling is wanted ([shouldPoll]) and posts on its
 * own thread ([post] / [cancel]).
 *
 * [read] gives true = right-to-left, false = left-to-right, null = no language (emoji, voice): no
 * language keeps the last direction, so opening the emoji keyboard moves nothing.
 */
internal class KeyboardDirectionWatcher(
    private val post: (Runnable, Long) -> Unit,
    private val cancel: (Runnable) -> Unit,
    private val read: () -> Boolean?,
    private val shouldPoll: () -> Boolean,
    private val onChange: (Boolean) -> Unit,
) {
    companion object {
        const val POLL_MS = 500L
    }

    /** The last direction seen; null until a language is reported. */
    var last: Boolean? = null
        private set

    private var invalidated = false
    private val tick = Runnable { refresh() }

    /** Reads now; a new language calls [onChange]. Then polls on while [shouldPoll]. */
    fun refresh() {
        if (invalidated) return
        val now = read()
        if (now != null && now != last) {
            last = now
            onChange(now)
        }
        schedule()
    }

    /** Takes the current reading (null included) as the baseline without [onChange], then polls. */
    fun prime() {
        if (invalidated) return
        last = read()
        schedule()
    }

    // ponytail: Android sends no event when the user switches keyboard languages, so this polls every
    // POLL_MS, only while the caller's shouldPoll holds (a focused composer whose caret paragraph has
    // no letter yet, in the foreground). Ceiling: a switch shows up to POLL_MS late; drop the poll if
    // Android ever reports IME subtype changes to the app.
    fun schedule() {
        cancel(tick)
        if (!invalidated && shouldPoll()) post(tick, POLL_MS)
    }

    fun stop() = cancel(tick)

    /** For good: nothing reads or polls after this, even a task the caller had already queued. */
    fun invalidate() {
        invalidated = true
        cancel(tick)
    }
}
