package com.lucent.browser.state

internal enum class InboxTrigger {
    MANUAL, PROFILE_SYNC, POLL;

    fun allowed(autoReceive: Boolean) = this == MANUAL || autoReceive
}
