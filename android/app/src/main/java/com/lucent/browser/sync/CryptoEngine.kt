package com.lucent.browser.sync

import com.google.gson.Gson
import com.google.gson.GsonBuilder
import com.lucent.browser.data.EncryptedEnvelope
import com.lucent.browser.data.VaultPasswordEntry
import java.nio.charset.StandardCharsets
import java.security.SecureRandom
import java.util.Base64
import javax.crypto.Cipher
import javax.crypto.SecretKeyFactory
import javax.crypto.spec.GCMParameterSpec
import javax.crypto.spec.PBEKeySpec
import javax.crypto.spec.SecretKeySpec

/**
 * Bit-for-bit compatible with Desktop Lucent Browser v1.2.4 (src/main/sync/cloud-sync.ts):
 * - PBKDF2-HMAC-SHA256, 120,000 iterations, 32-byte key (256-bit)
 * - AES-256-GCM, 16-byte random salt, 12-byte random IV, 16-byte auth tag
 * - Envelope JSON: { v: 1, algo: "aes-256-gcm", salt, iv, tag, ciphertext, updatedAt }
 */
object CryptoEngine {
    private const val PBKDF2_ITERATIONS = 120_000
    private const val KEY_LENGTH_BITS = 256
    private const val SALT_BYTES = 16
    private const val IV_BYTES = 12
    private const val TAG_BYTES = 16
    private const val TAG_BITS = 128

    private val secureRandom = SecureRandom()
    val gson: Gson = GsonBuilder().create()

    private fun deriveKey(passphrase: String, salt: ByteArray): SecretKeySpec {
        val factory = SecretKeyFactory.getInstance("PBKDF2WithHmacSHA256")
        val spec = PBEKeySpec(passphrase.toCharArray(), salt, PBKDF2_ITERATIONS, KEY_LENGTH_BITS)
        val keyBytes = factory.generateSecret(spec).encoded
        return SecretKeySpec(keyBytes, "AES")
    }

    fun <T> encryptEnvelope(payload: T, passphrase: String): EncryptedEnvelope {
        val salt = ByteArray(SALT_BYTES).also { secureRandom.nextBytes(it) }
        val iv = ByteArray(IV_BYTES).also { secureRandom.nextBytes(it) }
        val key = deriveKey(passphrase, salt)

        val cipher = Cipher.getInstance("AES/GCM/NoPadding")
        cipher.init(Cipher.ENCRYPT_MODE, key, GCMParameterSpec(TAG_BITS, iv))

        val plainBytes = gson.toJson(payload).toByteArray(StandardCharsets.UTF_8)
        val combined = cipher.doFinal(plainBytes) // ciphertext || 16-byte GCM tag
        val ctLen = combined.size - TAG_BYTES
        val ciphertext = combined.copyOfRange(0, ctLen)
        val tag = combined.copyOfRange(ctLen, combined.size)

        val enc = Base64.getEncoder()
        return EncryptedEnvelope(
            v = 1,
            algo = "aes-256-gcm",
            salt = enc.encodeToString(salt),
            iv = enc.encodeToString(iv),
            tag = enc.encodeToString(tag),
            ciphertext = enc.encodeToString(ciphertext),
            updatedAt = System.currentTimeMillis()
        )
    }

    fun <T> decryptEnvelope(envelope: EncryptedEnvelope, passphrase: String, clazz: Class<T>): T {
        val dec = Base64.getDecoder()
        val salt = dec.decode(envelope.salt)
        val iv = dec.decode(envelope.iv)
        val tag = dec.decode(envelope.tag)
        val ciphertext = dec.decode(envelope.ciphertext)

        val combined = ByteArray(ciphertext.size + tag.size)
        System.arraycopy(ciphertext, 0, combined, 0, ciphertext.size)
        System.arraycopy(tag, 0, combined, ciphertext.size, tag.size)

        val key = deriveKey(passphrase, salt)
        val cipher = Cipher.getInstance("AES/GCM/NoPadding")
        cipher.init(Cipher.DECRYPT_MODE, key, GCMParameterSpec(TAG_BITS, iv))

        val plainBytes = cipher.doFinal(combined)
        val json = String(plainBytes, StandardCharsets.UTF_8)
        return gson.fromJson(json, clazz)
    }

    /**
     * Parses Desktop Lucent Password Vault CSV export (name,url,username,password).
     */
    fun parseVaultCsv(csv: String?): List<VaultPasswordEntry> {
        if (csv.isNullOrBlank()) return emptyList()
        val lines = csv.replace("\r\n", "\n").split("\n").filter { it.isNotBlank() }
        if (lines.size <= 1) return emptyList()
        val result = mutableListOf<VaultPasswordEntry>()
        for (i in 1 until lines.size) {
            val cols = parseCsvLine(lines[i])
            if (cols.size < 4 || !cols.getOrNull(6).isNullOrBlank()) continue
            val title = cols[0].trim()
            val url = cols[1].trim()
            val username = cols[2].trim()
            val password = cols[3]
            if (url.isBlank() && password.isBlank()) continue
            result.add(
                VaultPasswordEntry(
                    id = "vp-$i-${url.hashCode()}-${username.hashCode()}",
                    origin = url,
                    title = title.ifBlank { url },
                    username = username,
                    password = password
                )
            )
        }
        return result
    }

    private fun parseCsvLine(line: String): List<String> {
        val fields = mutableListOf<String>()
        val cur = StringBuilder()
        var inQuotes = false
        var i = 0
        while (i < line.length) {
            val ch = line[i]
            if (inQuotes) {
                if (ch == '"') {
                    if (i + 1 < line.length && line[i + 1] == '"') {
                        cur.append('"')
                        i++
                    } else {
                        inQuotes = false
                    }
                } else {
                    cur.append(ch)
                }
            } else {
                when (ch) {
                    '"' -> inQuotes = true
                    ',' -> {
                        fields.add(cur.toString())
                        cur.setLength(0)
                    }
                    else -> cur.append(ch)
                }
            }
            i++
        }
        fields.add(cur.toString())
        return fields
    }
}
