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
import android.app.Activity
import android.view.ViewGroup
import android.widget.FrameLayout
import androidx.activity.compose.BackHandler
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.LocalContentColor
import androidx.compose.runtime.saveable.rememberSaveableStateHolder
import androidx.compose.ui.draw.blur
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.lerp
import androidx.compose.ui.platform.LocalConfiguration
import androidx.compose.ui.platform.LocalView
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.viewinterop.AndroidView
import androidx.core.view.WindowCompat
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.compose.LocalLifecycleOwner
import androidx.lifecycle.repeatOnLifecycle
import com.lucent.browser.update.Offer
import com.lucent.browser.update.UpdateSession

@Composable
internal fun BrowserScreen(vm: BrowserViewModel, updates: UpdateSession = vm.updates) {
    val state by vm.uiState.collectAsState()
    val controller = remember(vm, updates) { BrowserNav(vm, updates) }
    val owner = LocalLifecycleOwner.current
    LaunchedEffect(controller, owner) {
        owner.repeatOnLifecycle(Lifecycle.State.RESUMED) {
            updates.prompts.collect { release ->
                val offer = updates.status.value as? Offer
                val canShow = controller.page == Page.ABOUT || controller.page == Page.BROWSER && !controller.find
                if (canShow && controller.modal == null && offer?.release == release) controller.show(Sheet.UPDATE)
            }
        }
    }
    val view = LocalView.current
    LaunchedEffect(state.theme) {
        val window = (view.context as? Activity)?.window ?: return@LaunchedEffect
        WindowCompat.getInsetsController(window, view).apply {
            isAppearanceLightStatusBars = !state.theme.isDark
            isAppearanceLightNavigationBars = !state.theme.isDark
        }
    }
    LaunchedEffect(state.authState.status) {
        if (state.authState.status == "pending" && controller.page == Page.ACCOUNT) controller.browse()
    }
    LaunchedEffect(state.config.lastSyncError) { state.config.lastSyncError?.let { vm.showToast(it) } }
    BackHandler(controller.page != Page.BROWSER || controller.modal != null || controller.find) { controller.back() }
    LucentTheme(state.theme) {
        CompositionLocalProvider(LocalBrowser provides state, LocalNav provides controller,
            LocalContentColor provides pal.textPrimary) {
            BrowserLayers()
        }
    }
}

@Composable
private fun BrowserLayers() {
    val n = nav
    val st = browser
    val current = n.modal
    val holder = rememberSaveableStateHolder()
    Box(Modifier.fillMaxSize().background(pal.bgCanvas)) {
        val masked = if (current != null) Modifier.blur(5.dp).clearAndSetSemantics {} else Modifier
        Box(Modifier.fillMaxSize().then(masked)) {
            Backdrop(st.theme, n.page)
            Box(Modifier.fillMaxSize().safeDrawingPadding()) {
                holder.SaveableStateProvider(n.page.name) {
                    when (n.page) {
                        Page.BROWSER -> BrowserPage()
                        Page.SEARCH -> SearchPage()
                        Page.TABS -> TabDeckSheet()
                        Page.READER -> ReaderPage()
                        Page.LIBRARY -> LibraryPage()
                        Page.DEVICES -> DevicesPage()
                        Page.ACCOUNT -> SyncCenterSheet()
                        Page.SETTINGS -> SettingsPage()
                        Page.ABOUT -> AboutPage()
                    }
                }
            }
        }
        if (current != null) ModalLayer(current)
        if (st.toastMessage != null) {
            // Keep a just-saved reminder from intercepting the next update action.
            val onTop = current == Sheet.UPDATE
            val position = if (onTop) Alignment.TopCenter else Alignment.BottomCenter
            val space = when {
                onTop -> Modifier.padding(top = 12.dp)
                current == null -> Modifier.padding(bottom = 96.dp)
                else -> Modifier.padding(bottom = 16.dp)
            }
            Row(Modifier.align(position).safeDrawingPadding().padding(horizontal = 18.dp)
                .then(space).clip(RoundedCornerShape(22.dp)).background(pal.ctaBg)
                .clickable { n.vm.dismissToast() }.padding(horizontal = 16.dp, vertical = 4.dp)
                .heightIn(min = 44.dp), verticalAlignment = Alignment.CenterVertically) {
                Text(st.toastMessage, Modifier.weight(1f, fill = false), color = pal.ctaFg, fontSize = 14.sp,
                    maxLines = 3, overflow = TextOverflow.Ellipsis)
                st.undoId?.let { id ->
                    Box(Modifier.size(55.dp, 44.dp).clickable { n.vm.restoreTab(id) }, Alignment.Center) {
                        Label("撤销", 14, pal.ctaFg, true)
                    }
                }
            }
        }
    }
}

@Composable
private fun Backdrop(theme: LucentThemeId, page: Page) {
    val full = page == Page.BROWSER
    val light = page == Page.TABS || page == Page.SEARCH
    val (height, strength) = when {
        full -> 1f to 1f
        light -> 1f to .48f
        page == Page.ABOUT -> .91f to .72f
        else -> .79f to .39f
    }
    Silk(theme, Modifier.fillMaxWidth().fillMaxHeight(height), strength)
    if (!full) Box(Modifier.fillMaxSize().background(Brush.verticalGradient(
        0f to Color.Transparent, .4f to pal.bgCanvas.copy(alpha = .26f), .8f to pal.bgCanvas)))
}

@Composable
private fun BrowserPage() {
    val tab = browser.activeTab
    val n = nav
    if (tab == null || tab.isNewTab) {
        HomePage()
        return
    }
    Column(Modifier.fillMaxSize().background(pal.sheet)) {
        if (n.find) FindBar(tab)
        Box(Modifier.weight(1f).fillMaxWidth()) {
            key(tab.id) { WebContent(tab) }
            if (tab.isLoading) LinearProgressIndicator(progress = { tab.progress / 100f },
                modifier = Modifier.fillMaxWidth().height(2.dp), color = pal.tint)
        }
        WebBar(tab)
    }
}

@Composable
private fun WebContent(tab: BrowserTab) {
    val pool = nav.vm.webViewPool
    AndroidView(modifier = Modifier.fillMaxSize(), factory = { context -> FrameLayout(context) },
        onRelease = { host -> host.removeAllViews() },
        update = { host ->
            val web = pool.getOrCreate(tab.id, tab.url, tab.desktopMode)
            if (host.getChildAt(0) !== web) {
                host.removeAllViews()
                (web.parent as? ViewGroup)?.removeView(web)
                host.addView(web)
            }
            val zoom = (tab.zoomFactor * 100).toInt().coerceIn(75, 200)
            if (web.settings.textZoom != zoom) web.settings.textZoom = zoom
        })
}

@Composable
private fun ModalLayer(sheet: Sheet) {
    val n = nav
    Box(Modifier.fillMaxSize().background(Color(0x55091528)).safeDrawingPadding()) {
        Box(Modifier.fillMaxSize().clickable(interactionSource = null, indication = null, onClick = n::back))
        val update = sheet == Sheet.UPDATE
        val screen = LocalConfiguration.current
        val narrow = update && screen.screenWidthDp <= 361
        // Keep underlying controls from showing through on devices without hardware blur.
        val fill = when {
            !update -> pal.bgCanvas.copy(alpha = .985f)
            pal.isDark -> pal.bgCanvas
            else -> lerp(pal.bgCanvas, pal.textPrimary, .055f)
        }
        val bottom = when {
            !update -> 12.dp
            narrow -> 9.dp
            else -> (screen.screenHeightDp * .027f).dp.coerceIn(10.dp, 24.dp)
        }
        Box(Modifier.align(Alignment.BottomCenter).padding(horizontal = if (narrow) 5.dp else 10.dp)
            .padding(top = if (narrow) 5.dp else 12.dp, bottom = bottom)
            .widthIn(max = 540.dp).fillMaxWidth().wrapContentHeight()
            .glass(31, true, fill)
            .padding(horizontal = if (narrow) 14.dp else 19.dp)) {
            key(sheet) {
                Column(Modifier.fillMaxWidth().verticalScroll(rememberScrollState())
                    .padding(top = 10.dp, bottom = if (update) 12.dp else 22.dp)) {
                    Box(Modifier.align(Alignment.CenterHorizontally).size(38.dp, 4.dp)
                        .background(pal.textPrimary.copy(alpha = .16f), CircleShape))
                    Spacer(Modifier.height(if (update) 18.dp else 8.dp))
                    SheetContent(sheet)
                }
            }
        }
    }
}

@Composable
private fun SheetContent(sheet: Sheet) {
    when (sheet) {
        Sheet.UPDATE -> UpgradeSheet()
        Sheet.AI -> AiDrawerSheet()
        Sheet.MODEL -> ModelEditor()
        Sheet.SITES -> SiteEditor()
        Sheet.ENGINE -> EnginePicker()
        Sheet.BOOKMARK -> BookmarkEditor()
        Sheet.CLEAR -> ClearHistory()
        Sheet.SEND -> SendSheet()
        Sheet.DOCK -> ToolbarEditor()
        Sheet.TOOLS -> MenuSettingsSheet()
        Sheet.SHARE, Sheet.PDF, Sheet.SECURITY -> WebTool(sheet)
        else -> TabActions(sheet)
    }
}

@Composable
fun SheetTitle(title: String, detail: String? = null, leading: @Composable () -> Unit = {}) {
    val n = nav
    val update = n.modal == Sheet.UPDATE
    Row(Modifier.fillMaxWidth().padding(bottom = if (update) 0.dp else 6.dp),
        horizontalArrangement = Arrangement.spacedBy(if (update) 12.dp else 10.dp),
        verticalAlignment = Alignment.CenterVertically) {
        leading()
        Column(Modifier.weight(1f)) {
            Label(title, if (update) 22 else if (detail == null) 21 else 17, bold = true)
            if (detail != null) Label(detail, 13, pal.textMuted,
                modifier = if (update) Modifier.padding(top = 4.dp) else Modifier)
        }
        Box(Modifier.size(46.dp).clip(CircleShape).clickable(onClick = n::back), Alignment.Center) {
            Box(Modifier.size(32.dp).background(pal.glassSubtle, CircleShape)
                .semantics { contentDescription = "关闭面板" }, Alignment.Center) {
                Symbol(G.X, 19, pal.textSecondary)
            }
        }
    }
}
