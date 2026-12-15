package com.lucent.browser.state

internal class AccountGeneration {
    var current = 0L
        private set

    fun invalidate() { current++ }
    fun accepts(generation: Long) = current == generation
}
