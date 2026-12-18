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
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material3.LocalContentColor
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.StrokeJoin
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.drawscope.scale
import androidx.compose.ui.semantics.*
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.style.TextAlign
import java.time.Instant
import java.time.LocalDate
import java.time.ZoneId
import java.time.format.DateTimeFormatter

typealias G = Glyph

@Composable
fun Symbol(g: G, size: Int = 21, tint: Color = LocalContentColor.current) {
    Canvas(Modifier.size(size.dp)) {
        scale(this.size.width / 24f, pivot = androidx.compose.ui.geometry.Offset.Zero) {
            drawPath(g.path, tint, style = Stroke(1.8f, cap = StrokeCap.Round, join = StrokeJoin.Round))
        }
    }
}

@Composable
fun Tap(g: G, description: String, size: Int = 21, enabled: Boolean = true,
        tint: Color = pal.textPrimary, click: () -> Unit) {
    Box(Modifier.size(46.dp).clip(CircleShape).clickable(enabled, role = Role.Button, onClick = click)
        .semantics { contentDescription = description }, contentAlignment = Alignment.Center) {
        Symbol(g, size, if (enabled) tint else tint.copy(alpha = .35f))
    }
}

@Composable
fun Label(value: String, size: Int = 15, color: Color = LocalContentColor.current,
          bold: Boolean = false, modifier: Modifier = Modifier) {
    Text(value, modifier, color, fontSize = size.sp, maxLines = 1, overflow = TextOverflow.Ellipsis,
        fontWeight = if (bold) FontWeight.SemiBold else FontWeight.Normal, lineHeight = (size + 5).sp)
}

@Composable
fun Heading(title: String, action: String? = null, click: () -> Unit = {}) {
    Row(Modifier.fillMaxWidth().padding(horizontal = 3.dp).heightIn(min = 46.dp),
        verticalAlignment = Alignment.CenterVertically) {
        Label(title, 18, bold = true, modifier = Modifier.weight(1f))
        if (action != null) Row(Modifier.height(44.dp).clickable(onClick = click),
            verticalAlignment = Alignment.CenterVertically) {
            Label(action, 13, pal.textSecondary)
            Symbol(G.CHEVRON_RIGHT, 15, pal.textSecondary)
        }
    }
}

@Composable
fun Top(title: String, actions: @Composable RowScope.() -> Unit = {}) {
    val n = nav
    Row(Modifier.fillMaxWidth().height(64.dp).padding(horizontal = 10.dp),
        verticalAlignment = Alignment.CenterVertically) {
        Tap(G.ARROW_LEFT, "返回", click = n::back)
        Label(title, 21, bold = true, modifier = Modifier.weight(1f).padding(start = 4.dp))
        actions()
    }
}

@Composable
fun Action(title: String, modifier: Modifier = Modifier, icon: G? = null,
           primary: Boolean = true, enabled: Boolean = true, textSize: Int = 15, click: () -> Unit) {
    val fg = if (primary) pal.ctaFg else pal.textPrimary
    val bg = if (primary) pal.ctaBg else pal.glassSubtle
    Row(modifier.heightIn(min = 48.dp).clip(CircleShape).background(if (enabled) bg else bg.copy(alpha = .46f))
        .clickable(enabled, role = Role.Button, onClick = click).padding(horizontal = 15.dp, vertical = 8.dp),
        horizontalArrangement = Arrangement.spacedBy(7.dp, Alignment.CenterHorizontally),
        verticalAlignment = Alignment.CenterVertically) {
        icon?.let { Symbol(it, 18, fg) }
        Label(title, textSize, fg, true)
    }
}

@Composable
fun Chip(title: String, active: Boolean, modifier: Modifier = Modifier, enabled: Boolean = true,
         icon: G? = null, size: Int = 14, padding: Int = 12, click: () -> Unit) {
    val fg = when {
        !enabled && active -> pal.textSecondary
        !enabled -> pal.textMuted.copy(alpha = .65f)
        active -> pal.ctaFg
        else -> pal.textSecondary
    }
    Row(modifier.heightIn(min = 44.dp).widthIn(min = 44.dp).clip(CircleShape)
        .background(if (active && enabled) pal.ctaBg else Color.Transparent).semantics { selected = active }
        .clickable(enabled = enabled, onClick = click).padding(horizontal = padding.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(5.dp, Alignment.CenterHorizontally)) {
        if (icon != null) Symbol(icon, 15, fg)
        Label(title, size, fg, active)
    }
}

@Composable
fun Choice(icon: G, label: String, note: String? = null, danger: Boolean = false, minHeight: Int = 54,
           end: @Composable () -> Unit = { Symbol(G.CHEVRON_RIGHT, 17, pal.textMuted) }, click: () -> Unit) {
    val color = if (danger) pal.danger else pal.textPrimary
    Row(Modifier.fillMaxWidth().heightIn(min = minHeight.dp).clickable(onClick = click).padding(vertical = 8.dp),
        horizontalArrangement = Arrangement.spacedBy(13.dp), verticalAlignment = Alignment.CenterVertically) {
        Symbol(icon, 20, color)
        Column(Modifier.weight(1f)) {
            Label(label, color = color)
            if (note != null) Text(note, color = pal.textMuted, fontSize = 12.sp, lineHeight = 18.sp)
        }
        end()
    }
}

@Composable
fun Toggle(icon: G, label: String, checked: Boolean, note: String? = null,
           minHeight: Int = 54, change: (Boolean) -> Unit) {
    Choice(icon, label, note, minHeight = minHeight, end = {
        Box(Modifier.size(40.dp, 24.dp).clip(CircleShape).background(if (checked) pal.ctaBg else pal.textMuted)
            .semantics { role = Role.Switch
                toggleableState = androidx.compose.ui.state.ToggleableState(checked) }
            .padding(3.dp), contentAlignment = if (checked) Alignment.CenterEnd else Alignment.CenterStart) {
            Box(Modifier.size(18.dp).background(pal.ctaFg, CircleShape))
        }
    }) { change(!checked) }
}

@Composable
fun SearchField(
    value: String, hint: String, modifier: Modifier = Modifier, autoFocus: Boolean = false,
    icon: G = G.SEARCH, action: ImeAction = ImeAction.Search, submit: () -> Unit = {}, change: (String) -> Unit
) {
    val focus = remember { FocusRequester() }
    Row(modifier.fillMaxWidth().heightIn(min = 48.dp).glass(26, autoFocus)
        .clickable { focus.requestFocus() }.padding(start = 16.dp),
        verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
        Symbol(icon, 19, pal.textSecondary)
        BasicTextField(value, change, Modifier.weight(1f).focusRequester(focus).semantics { contentDescription = hint },
            textStyle = TextStyle(color = pal.textPrimary, fontSize = 15.sp), singleLine = true,
            cursorBrush = SolidColor(pal.tint), keyboardOptions = KeyboardOptions(imeAction = action),
            keyboardActions = KeyboardActions(onSearch = { submit() }, onSend = { submit() }),
            decorationBox = { inner ->
                Box { if (value.isEmpty()) Label(hint, 15, pal.textMuted)
                    inner() }
            })
        if (value.isNotEmpty()) Tap(G.X, "清空输入", 18) { change("") }
    }
    LaunchedEffect(autoFocus) { if (autoFocus) focus.requestFocus() }
}

@Composable
fun Section(label: String) {
    Label(label, 13, pal.textSecondary, modifier = Modifier.padding(start = 2.dp, top = 14.dp, bottom = 8.dp))
}

@Composable
fun Empty(label: String) {
    Text(label, Modifier.fillMaxWidth().padding(horizontal = 12.dp, vertical = 30.dp),
        color = pal.textSecondary, fontSize = 14.sp, lineHeight = 21.sp, textAlign = TextAlign.Center)
}

@Composable
fun Rule() = Box(Modifier.fillMaxWidth().height(1.dp).background(pal.borderHairline))

@Composable
fun Block(content: @Composable ColumnScope.() -> Unit) {
    Column(Modifier.fillMaxWidth().glass().padding(horizontal = 15.dp, vertical = 2.dp), content = content)
}

@Composable
fun SiteIcon(url: String, size: Int = 30) {
    val icon = nav.vm.webViewPool.images.icon(url)
    val host = remember(url) { webHost(url) }
    val box = Modifier.size(size.dp).clip(RoundedCornerShape((size * .26f).dp))
    if (icon != null && !icon.isRecycled) Image(icon.asImageBitmap(), null, box)
    else BuiltInIcon(host, size, box)
}

@Composable
fun SiteRow(title: String, url: String, note: String = webHost(url),
            end: @Composable () -> Unit = {}, click: () -> Unit) {
    Row(Modifier.fillMaxWidth().heightIn(min = 65.dp), verticalAlignment = Alignment.CenterVertically) {
        Row(Modifier.weight(1f).heightIn(min = 63.dp).clickable(onClick = click),
            verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
            SiteIcon(url)
            Column(Modifier.weight(1f)) {
                Label(title.ifBlank { webHost(url) }, bold = true)
                Label(note, 12, pal.textMuted)
            }
        }
        end()
    }
}

fun localDate(time: Long) = Instant.ofEpochMilli(time).atZone(ZoneId.systemDefault())
fun relative(time: Long?): String {
    if (time == null || time <= 0) return "尚未同步"
    val age = (System.currentTimeMillis() - time) / 60000
    return when {
        age < 1 -> "刚刚"
        age < 60 -> "$age 分钟前"
        age < 1440 -> "${age / 60} 小时前"
        else -> localDate(time).format(DateTimeFormatter.ofPattern("MM 月 dd 日"))
    }
}
