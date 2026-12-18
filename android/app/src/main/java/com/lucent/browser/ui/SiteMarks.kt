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
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.drawscope.scale
import androidx.compose.ui.graphics.vector.PathParser

// The design uses a 32-unit viewport for the built-in destinations.
private const val GITHUB_MARK = "M16 1a15 15 0 0 0-4.74 29.23c.75.14 1.03-.32 1.03-.72v-2.8c-4.18.9-5.07-1.75-5.07-1.75-.68-1.74-1.67-2.2-1.67-2.2-1.36-.93.1-.91.1-.91 " +
    "1.51.1 2.31 1.55 2.31 1.55 1.34 2.31 3.52 1.64 4.37 1.25.14-.98.53-1.64.96-2.02-3.34-.38-6.85-1.67-6.85-7.43a5.83 " +
    "5.83 0 0 1 1.55-4.03c-.15-.38-.67-1.91.15-3.98 0 0 1.26-.4 4.13 1.54a14.25 14.25 0 0 1 7.5 0c2.86-1.94 " +
    "4.12-1.54 4.12-1.54.82 2.07.3 3.6.15 3.98a5.82 5.82 0 0 1 1.55 4.03c0 5.78-3.52 7.05-6.87 7.42.54.46 1.02 " +
    "1.39 1.02 2.81v4.08c0 .4.27.87 1.04.72A15 15 0 0 0 16 1Z"
private val bing = listOf(
    Color(0xff1598eb) to "M8 1.7 15.5 5v15l-7.5 6Z",
    Color(0xff17c5cb) to "m16 10 8.2 3.8c3.7 1.7 4.3 6.3 1.3 9L21 25l-.8-5.4Z",
    Color(0xff0878ca) to "m8 24.7 13.6-6.4c3.3-1.6 5.3.6 4.3 3.8l-10.8 8Z"
)
private val figma = listOf(
    Color(0xfff24e1e) to "M16 1h-5a5 5 0 0 0 0 10h5Z",
    Color(0xffff7262) to "M16 1h5a5 5 0 0 1 0 10h-5Z",
    Color(0xffa259ff) to "M16 11h-5a5 5 0 0 0 0 10h5Z",
    Color(0xff0acf83) to "M16 21h-5a5 5 0 1 0 5 5Z",
    Color(0xff1abcfe) to "M16 16a5 5 0 1 0 10 0a5 5 0 1 0 -10 0Z"
)

private fun mark(path: String): Path = PathParser().parsePathString(path).toPath()

@Composable
fun BuiltInIcon(host: String, side: Int, modifier: Modifier) {
    val ink = pal.textPrimary
    val layers = remember(host, ink) {
        when (host) {
            "github.com", "docs.github.com" -> listOf(ink to GITHUB_MARK)
            "bing.com" -> bing
            "figma.com" -> figma
            "developer.android.com" -> listOf(Color(0xff27ad67) to "M1 23a15 15 0 0 1 30 0Z")
            "bilibili.com" -> listOf(Color(0xfffa7298) to "M10 3l4 5M22 3l-4 5M10 16v4M22 16v4")
            else -> emptyList()
        }.map { (color, shape) -> color to mark(shape) }
    }
    if (layers.isEmpty()) {
        InitialIcon(host, side, modifier)
        return
    }
    Canvas(modifier) {
        scale(size.width / 32, pivot = Offset.Zero) {
            if (host == "bilibili.com") {
                val stroke = Stroke(2.8f, cap = StrokeCap.Round)
                drawRoundRect(layers.first().first, Offset(2.5f, 8f), Size(27f, 20.5f), CornerRadius(6f), style = stroke)
                drawPath(layers.first().second, layers.first().first, style = stroke)
            } else layers.forEach { (color, path) -> drawPath(path, color) }
            if (host == "developer.android.com") {
                drawLine(layers.first().first, Offset(5f, 4f), Offset(11f, 14f), 1.7f)
                drawLine(layers.first().first, Offset(27f, 4f), Offset(21f, 14f), 1.7f)
                for (x in listOf(9f, 23f)) drawCircle(Color.White, 1.65f, Offset(x, 17f))
            }
        }
    }
}

@Composable
private fun InitialIcon(host: String, size: Int, modifier: Modifier) {
    val (title, tint, surface) = when (host) {
        "zhihu.com" -> Triple("知", Color.White, Color(0xff1677ff))
        "git-scm.com" -> Triple("git", Color.White, Color(0xffce422d))
        "developer.mozilla.org" -> Triple("M_", Color.White, Color(0xff17191c))
        "maps.google.com" -> Triple("G", Color(0xff247253), Color(0xffd9f2df))
        else -> Triple(host.take(1).uppercase(), pal.tint, pal.tintSoft)
    }
    Box(modifier.background(surface), Alignment.Center) {
        if (title.isEmpty()) Symbol(G.COMPASS, size * 2 / 3, pal.tint)
        else Label(title, if (title.length > 1) size * 47 / 100 else size * 2 / 3, tint, true)
    }
}
