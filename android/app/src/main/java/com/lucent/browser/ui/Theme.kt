package com.lucent.browser.ui

import androidx.compose.foundation.*
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Text
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.lucent.browser.data.*
import com.lucent.browser.state.*
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.darkColorScheme
import androidx.compose.material3.lightColorScheme
import androidx.compose.ui.draw.shadow
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Shape
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.res.painterResource
import com.lucent.browser.R

data class LucentPalette(
    val bgCanvas: Color, val textPrimary: Color, val textSecondary: Color, val textMuted: Color,
    val tint: Color, val ctaBg: Color, val glow: Color, val isDark: Boolean = false
) {
    val ctaFg = if (isDark) Color(0xff13233a) else Color.White
    val glassSurface = if (isDark) Color(0x9430394a) else Color(0x99ffffff)
    val glassElevated = if (isDark) Color(0xb32c3547) else Color(0xb3fafeff)
    val glassSubtle = if (isDark) Color(0x16d7e6ff) else Color(0x101c4269)
    val borderHairline = textPrimary.copy(alpha = .1f)
    val tintSoft = tint.copy(alpha = .12f)
    val rim = Color.White.copy(alpha = if (isDark) .31f else .92f)
    val lip = Color.White.copy(alpha = if (isDark) .11f else .53f)
    val sheet = if (isDark) Color(0xff1e2531) else Color(0xfffafcff)
    val danger = if (isDark) Color(0xffffa9b5) else Color(0xffb42543)
}

fun paletteFor(mode: LucentThemeId) = when (mode) {
    LucentThemeId.ALABASTER -> LucentPalette(Color(0xffeef3f8), Color(0xff102339), Color(0xff394f66),
        Color(0xff455972), Color(0xff205987), Color(0xff172f47), Color(0xffb5d4ef))
    LucentThemeId.GRAPHITE -> LucentPalette(Color(0xff10141e), Color(0xfff4f7fb), Color(0xffc8d5e6),
        Color(0xffb2c1d5), Color(0xffb3d7fd), Color(0xffe3edf9), Color(0xff475977), true)
    LucentThemeId.SAGE -> LucentPalette(Color(0xffeff5f1), Color(0xff102e2c), Color(0xff365753),
        Color(0xff45615e), Color(0xff18614e), Color(0xff143d38), Color(0xffacd6c4))
    LucentThemeId.MIST -> LucentPalette(Color(0xfff9f2f1), Color(0xff38212f), Color(0xff604253),
        Color(0xff755669), Color(0xff934760), Color(0xff472538), Color(0xfff3c3b9))
}

private val LocalPalette = staticCompositionLocalOf { paletteFor(LucentThemeId.ALABASTER) }
val pal: LucentPalette @Composable get() = LocalPalette.current

@Composable
fun LucentTheme(themeId: LucentThemeId, content: @Composable () -> Unit) {
    val colors = remember(themeId) { paletteFor(themeId) }
    val scheme = (if (colors.isDark) darkColorScheme() else lightColorScheme()).copy(
        primary = colors.tint, onPrimary = colors.ctaFg, background = colors.bgCanvas,
        onBackground = colors.textPrimary, surface = colors.sheet, onSurface = colors.textPrimary,
        onSurfaceVariant = colors.textSecondary, outline = colors.textMuted
    )
    CompositionLocalProvider(LocalPalette provides colors) {
        MaterialTheme(colorScheme = scheme, content = content)
    }
}

@Composable
fun Silk(mode: LucentThemeId, modifier: Modifier = Modifier, opacity: Float = 1f) {
    val image = when (mode) {
        LucentThemeId.ALABASTER -> R.drawable.silk_alabaster
        LucentThemeId.GRAPHITE -> R.drawable.silk_graphite
        LucentThemeId.SAGE -> R.drawable.silk_sage
        LucentThemeId.MIST -> R.drawable.silk_mist
    }
    Image(painterResource(image), null, modifier, contentScale = ContentScale.FillBounds, alpha = opacity)
}

@Composable
fun Modifier.glass(radius: Int = 22, floating: Boolean = false, fill: Color? = null): Modifier {
    val shape: Shape = RoundedCornerShape(radius.dp)
    val surface = fill ?: if (floating) pal.glassElevated else pal.glassSurface
    val edge = Brush.verticalGradient(listOf(pal.rim, pal.lip, pal.lip, pal.rim.copy(alpha = pal.lip.alpha)))
    val shade = pal.textPrimary.copy(alpha = if (pal.isDark) .04f else .055f)
    val light = Brush.verticalGradient(listOf(pal.lip.copy(alpha = pal.lip.alpha * .48f), Color.Transparent, shade))
    return shadow(if (floating) 9.dp else 1.dp, shape, clip = false,
        ambientColor = Color(0xff204266), spotColor = Color(0xff203858))
        .clip(shape).background(surface).background(light).border(1.dp, edge, shape)
}
