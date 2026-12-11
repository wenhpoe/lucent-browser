package com.lucent.browser

import android.content.Intent
import android.net.Uri
import android.os.Bundle
import android.view.View
import android.view.ViewGroup
import android.webkit.ValueCallback
import android.webkit.WebChromeClient
import android.widget.FrameLayout
import androidx.activity.ComponentActivity
import androidx.activity.OnBackPressedCallback
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.activity.result.contract.ActivityResultContracts
import androidx.activity.viewModels
import com.lucent.browser.state.BrowserViewModel
import com.lucent.browser.ui.BrowserScreen

class MainActivity : ComponentActivity() {
    private val vm: BrowserViewModel by viewModels()

    private var pendingFileCallback: ValueCallback<Array<Uri>>? = null
    private var fullscreenView: View? = null
    private var fullscreenCallback: WebChromeClient.CustomViewCallback? = null

    private val filePickerLauncher = registerForActivityResult(
        ActivityResultContracts.StartActivityForResult()
    ) { result ->
        val uris = WebChromeClient.FileChooserParams.parseResult(result.resultCode, result.data)
        pendingFileCallback?.onReceiveValue(uris)
        pendingFileCallback = null
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        enableEdgeToEdge()

        vm.fileChooserHandler = { callback, params ->
            pendingFileCallback?.onReceiveValue(null)
            pendingFileCallback = callback
            runCatching {
                filePickerLauncher.launch(params.createIntent())
                true
            }.getOrElse {
                pendingFileCallback?.onReceiveValue(null)
                pendingFileCallback = null
                false
            }
        }

        vm.fullscreenEnterHandler = { view, callback ->
            exitFullscreenIfNeeded()
            fullscreenView = view
            fullscreenCallback = callback
            (window.decorView as? ViewGroup)?.addView(
                view,
                FrameLayout.LayoutParams(
                    ViewGroup.LayoutParams.MATCH_PARENT,
                    ViewGroup.LayoutParams.MATCH_PARENT
                )
            )
        }

        vm.fullscreenExitHandler = {
            exitFullscreenIfNeeded()
        }

        onBackPressedDispatcher.addCallback(this, object : OnBackPressedCallback(true) {
            override fun handleOnBackPressed() {
                if (fullscreenView != null) {
                    exitFullscreenIfNeeded()
                    return
                }
                if (!vm.goBack()) {
                    isEnabled = false
                    onBackPressedDispatcher.onBackPressed()
                    isEnabled = true
                }
            }
        })

        handleIncomingIntent(intent)

        setContent {
            BrowserScreen(vm = vm)
        }
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        handleIncomingIntent(intent)
    }

    override fun onPause() {
        super.onPause()
        vm.persistSessionNow()
    }

    private fun handleIncomingIntent(intent: Intent?) {
        if (intent?.action == Intent.ACTION_VIEW) {
            val url = intent.dataString
            if (!url.isNullOrBlank() && (url.startsWith("http://") || url.startsWith("https://"))) {
                vm.createTab(url, activate = true)
            }
        }
    }

    private fun exitFullscreenIfNeeded() {
        fullscreenView?.let { v ->
            (v.parent as? ViewGroup)?.removeView(v)
        }
        fullscreenView = null
        fullscreenCallback?.onCustomViewHidden()
        fullscreenCallback = null
    }
}
