package com.lucent.browser.update

import android.content.Context
import android.content.pm.PackageInfo
import android.content.pm.PackageManager
import android.os.Build
import com.lucent.browser.BuildConfig
import java.io.File
import java.io.IOException
import java.security.MessageDigest

internal class RejectedApk(message: String, cause: Throwable? = null) : IOException(message, cause)

internal data class ApkIdentity(
    val packageName: String,
    val versionCode: Long,
    val versionName: String?,
    val signers: Set<String>
) {
    fun requireUpgradeFrom(current: ApkIdentity, release: AndroidRelease) {
        if (current.packageName != "com.lucent.browser" || packageName != current.packageName) {
            throw RejectedApk("Different Android application")
        }
        if (versionCode <= current.versionCode || versionCode != release.code.toLong() || versionName != release.version) {
            throw RejectedApk("Unexpected version")
        }
        if (signers.isEmpty() || signers != current.signers) throw RejectedApk("Unexpected APK signer")
    }
}

/** Uses the platform parser and compares the complete signer set, never a certificate display name. */
internal class AndroidApkInspector(context: Context) {
    private val manager = context.applicationContext.packageManager

    @Suppress("DEPRECATION")
    fun verify(file: File, release: AndroidRelease) {
        if (BuildConfig.DEBUG) throw RejectedApk("Debug installations cannot upgrade to release")
        val flags = if (Build.VERSION.SDK_INT >= 28) PackageManager.GET_SIGNING_CERTIFICATES
            else PackageManager.GET_SIGNATURES
        val installed = manager.getPackageInfo(BuildConfig.APPLICATION_ID, flags).identity()
        val candidate = manager.getPackageArchiveInfo(file.absolutePath, flags)
            ?: throw RejectedApk("Unreadable APK")
        candidate.identity().requireUpgradeFrom(installed, release)
    }

    @Suppress("DEPRECATION")
    private fun PackageInfo.identity(): ApkIdentity {
        val certificates = if (Build.VERSION.SDK_INT >= 28) signingInfo?.apkContentsSigners else signatures
        val code = if (Build.VERSION.SDK_INT >= 28) longVersionCode else versionCode.toLong()
        val hashes = certificates.orEmpty().map { signature ->
            MessageDigest.getInstance("SHA-256").digest(signature.toByteArray()).hex()
        }
        return ApkIdentity(packageName, code, versionName, hashes.toSet())
    }
}

internal fun ByteArray.hex(): String = joinToString("") { byte -> (byte.toInt() and 255).toString(16).padStart(2, '0') }
