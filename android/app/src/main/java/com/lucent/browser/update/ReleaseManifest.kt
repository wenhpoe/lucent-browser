package com.lucent.browser.update

import com.google.gson.GsonBuilder
import com.google.gson.JsonObject
import com.google.gson.JsonParseException
import com.google.gson.Strictness
import java.io.IOException

internal const val UPDATE_REPOSITORY = "wenhpoe/lucent-browser"

internal class InvalidRelease(message: String, cause: Throwable? = null) : IOException(message, cause)
internal class DigestUnavailable : IOException("Missing APK checksum")

internal sealed interface ReleaseResult {
    data class Current(val latest: String) : ReleaseResult
    data class Newer(val release: AndroidRelease) : ReleaseResult
}

/** Only the stable version scheme produced by android/app/build.gradle.kts has a unique ordering. */
internal fun stableCode(tag: String): Int {
    if (!Regex("v?(0|[1-9][0-9]{0,5})([.](0|[1-9][0-9]?)){2}").matches(tag)) {
        throw InvalidRelease("Invalid stable tag")
    }
    val (major, minor, patch) = tag.removePrefix("v").split('.').map { it.toLong() }
    val code = major * 10_000 + minor * 100 + patch
    if (code !in 1..2_100_000_000L) throw InvalidRelease("Invalid Android version code")
    return code.toInt()
}

internal data class AndroidRelease(
    val tag: String,
    val size: Long,
    val sha256: String,
    val notes: String
) {
    val version = tag.removePrefix("v")
    val code = stableCode(tag)
    val url = "https://github.com/$UPDATE_REPOSITORY/releases/download/$tag/Lucent-Browser-$version-android.apk"

    init {
        if (size !in 1..Int.MAX_VALUE.toLong()) throw InvalidRelease("Invalid APK size")
        if (!Regex("[0-9a-f]{64}").matches(sha256)) throw InvalidRelease("Invalid APK checksum")
    }
}

internal object ReleaseManifest {
    private val gson = GsonBuilder().setStrictness(Strictness.STRICT).create()

    fun parse(json: String, installedCode: Int): ReleaseResult {
        val root = try {
            gson.fromJson(json, JsonObject::class.java) ?: throw InvalidRelease("Empty release")
        } catch (badJson: JsonParseException) {
            throw InvalidRelease("Malformed release", badJson)
        }
        val tag = root.string("tag_name") ?: throw InvalidRelease("Missing tag")
        for (flag in listOf("draft", "prerelease")) {
            if (root.has(flag) && root.get(flag).toString() != "false") throw InvalidRelease("Unpublished version")
        }
        val code = stableCode(tag)
        val version = tag.removePrefix("v")
        // Old manifests did not carry checksums. They can still prove there is no newer release.
        if (code <= installedCode) return ReleaseResult.Current(version)
        val assets = root.get("assets")?.takeIf { it.isJsonArray }?.asJsonArray
            ?: throw InvalidRelease("Missing assets")
        val expected = "Lucent-Browser-$version-android.apk"
        val asset = assets.singleOrNull { it.isJsonObject && it.asJsonObject.string("name") == expected }
            ?.asJsonObject ?: throw InvalidRelease("Expected exactly one Android asset")
        val size = asset.get("size")?.toString()?.toLongOrNull() ?: throw InvalidRelease("Invalid size")
        val notes = root.string("body").orEmpty().trim().take(16_384)
        val release = AndroidRelease(tag, size, checksum(asset), notes)
        if (asset.string("browser_download_url") != release.url) throw InvalidRelease("Unexpected APK URL")
        return ReleaseResult.Newer(release)
    }

    private fun JsonObject.string(key: String): String? = get(key)?.takeIf {
        it.isJsonPrimitive && it.asJsonPrimitive.isString
    }?.asString

    private fun checksum(asset: JsonObject): String {
        if (asset.has("sha256")) return asset.string("sha256")?.lowercase()
            ?: throw InvalidRelease("Malformed checksum")
        val digest = asset.string("digest") ?: throw DigestUnavailable()
        if (!digest.startsWith("sha256:")) throw InvalidRelease("Unexpected digest algorithm")
        return digest.substringAfter(':').lowercase()
    }
}
