package com.lucent.browser.update

import android.content.Context
import android.content.Intent
import android.net.Uri
import android.provider.Settings
import androidx.core.content.FileProvider
import java.io.File

/** The installer is only invoked from a foreground user action, never by a worker. */
internal object UpdateInstaller {
    fun allowed(context: Context): Boolean = context.packageManager.canRequestPackageInstalls()

    fun settings(context: Context) = Intent(
        Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,
        Uri.fromParts("package", context.packageName, null)
    )

    fun install(context: Context, verified: File): Intent {
        val uri = FileProvider.getUriForFile(context, context.packageName + ".updates", verified)
        return Intent(Intent.ACTION_VIEW)
            .setDataAndType(uri, "application/vnd.android.package-archive")
            .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
    }
}
