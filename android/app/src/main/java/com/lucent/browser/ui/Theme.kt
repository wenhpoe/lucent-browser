package com.lucent.browser.ui

import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.darkColorScheme
import androidx.compose.material3.lightColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.staticCompositionLocalOf
import androidx.compose.ui.graphics.Color
import com.lucent.browser.data.LucentThemeId

data class LucentPalette(
    val isDark: Boolean,
    val bgCanvas: Color,
    val bgGlowA: Color,
    val bgGlowB: Color,
    val glassSurface: Color,
    val glassElevated: Color,
    val glassSubtle: Color,
    val borderHairline: Color,
    val textPrimary: Color,
    val textSecondary: Color,
    val textMuted: Color,
    val tint: Color,
    val tintSoft: Color,
    val ctaBg: Color,
    val ctaFg: Color
)

fun paletteFor(theme: LucentThemeId): LucentPalette = when (theme) {
    LucentThemeId.ALABASTER -> LucentPalette(
        isDark = false,
        bgCanvas = Color(0xFFF3F5FA),
        bgGlowA = Color(0x3893C5FD),
        bgGlowB = Color(0x30C4B5FD),
        glassSurface = Color(0xEBFFFFFF),
        glassElevated = Color(0xF8FFFFFF),
        glassSubtle = Color(0x120F172A),
        borderHairline = Color(0x1A0F172A),
        textPrimary = Color(0xFF0F172A),
        textSecondary = Color(0xFF475569),
        textMuted = Color(0xFF64748B),
        tint = Color(0xFF4F46E5),
        tintSoft = Color(0x184F46E5),
        ctaBg = Color(0xFF1E293B),
        ctaFg = Color(0xFFFFFFFF)
    )
    LucentThemeId.SAGE -> LucentPalette(
        isDark = false,
        bgCanvas = Color(0xFFF0F6EF),
        bgGlowA = Color(0x4086D6AC),
        bgGlowB = Color(0x36ABCAC1),
        glassSurface = Color(0xECF9FFFA),
        glassElevated = Color(0xFAFFFFFF),
        glassSubtle = Color(0x12451A03),
        borderHairline = Color(0x1A7C2D12),
        textPrimary = Color(0xFF1F1612),
        textSecondary = Color(0xFF57443B),
        textMuted = Color(0xFF786156),
        tint = Color(0xFF357853),
        tintSoft = Color(0x1C357853),
        ctaBg = Color(0xFF29201B),
        ctaFg = Color(0xFFFFFFFF)
    )
    LucentThemeId.MIST -> LucentPalette(
        isDark = false,
        bgCanvas = Color(0xFFFBF4F7),
        bgGlowA = Color(0x55D49AA6),
        bgGlowB = Color(0x55FAE0C8),
        glassSurface = Color(0xEBFFFFFF),
        glassElevated = Color(0xF8FFFFFF),
        glassSubtle = Color(0x120F172A),
        borderHairline = Color(0x1A0F172A),
        textPrimary = Color(0xFF0F172A),
        textSecondary = Color(0xFF475569),
        textMuted = Color(0xFF64748B),
        tint = Color(0xFF674F91),
        tintSoft = Color(0x184F46E5),
        ctaBg = Color(0xFF1E293B),
        ctaFg = Color(0xFFFFFFFF)
    )
    LucentThemeId.GRAPHITE -> LucentPalette(
        isDark = true,
        bgCanvas = Color(0xFF13161E),
        bgGlowA = Color(0x366366F1),
        bgGlowB = Color(0x2A38BDF8),
        glassSurface = Color(0xE81C212D),
        glassElevated = Color(0xF2242A38),
        glassSubtle = Color(0x18FFFFFF),
        borderHairline = Color(0x22FFFFFF),
        textPrimary = Color(0xFFF1F5F9),
        textSecondary = Color(0xFFCBD5E1),
        textMuted = Color(0xFF94A3B8),
        tint = Color(0xFF7C8CFF),
        tintSoft = Color(0x287C8CFF),
        ctaBg = Color(0xFFF1F5F9),
        ctaFg = Color(0xFF0F172A)
    )
}

val LocalLucentPalette = staticCompositionLocalOf { paletteFor(LucentThemeId.GRAPHITE) }

@Composable
fun LucentTheme(
    themeId: LucentThemeId,
    content: @Composable () -> Unit
) {
    val pal = paletteFor(themeId)
    val colorScheme = if (pal.isDark) {
        darkColorScheme(
            primary = pal.tint,
            background = pal.bgCanvas,
            surface = pal.glassSurface,
            onPrimary = Color.White,
            onBackground = pal.textPrimary,
            onSurface = pal.textPrimary
        )
    } else {
        lightColorScheme(
            primary = pal.tint,
            background = pal.bgCanvas,
            surface = pal.glassSurface,
            onPrimary = Color.White,
            onBackground = pal.textPrimary,
            onSurface = pal.textPrimary
        )
    }

    CompositionLocalProvider(LocalLucentPalette provides pal) {
        MaterialTheme(colorScheme = colorScheme, content = content)
    }
}
