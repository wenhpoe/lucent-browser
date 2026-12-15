package com.lucent.browser

import com.lucent.browser.data.EncryptedEnvelope
import com.lucent.browser.data.PersistedSession
import com.lucent.browser.data.BrowserSpace
import com.lucent.browser.data.BrowserTab
import com.lucent.browser.data.BrowserTabGroup
import com.lucent.browser.data.TabHandoffPayload
import com.lucent.browser.sync.CryptoEngine
import com.lucent.browser.sync.DeviceTokenPollResult
import com.lucent.browser.sync.GithubSyncEngine
import kotlinx.coroutines.runBlocking
import okhttp3.mockwebserver.MockResponse
import okhttp3.mockwebserver.MockWebServer
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test
import javax.crypto.AEADBadTagException

class CryptoSyncInteropTest {
    @Test
    fun sessionCommitRecoversReceiptBeforeConfigAckAndLogoutClearsCache() {
        val dir = kotlin.io.path.createTempDirectory("lucent-local").toFile()
        try {
            val store = com.lucent.browser.data.LocalStore(dir)
            val session = PersistedSession(receivedIds = listOf("inbox-a"))
            assertTrue(store.saveSession(session))
            val restarted = com.lucent.browser.data.LocalStore(dir)
            assertEquals(listOf("inbox-a"), restarted.loadSession()?.receivedIds)
            assertTrue(store.saveSession(PersistedSession()))
            dir.resolve("session.json").writeText("{")
            assertEquals(session.receivedIds, restarted.loadSession()?.receivedIds)
            val profile = com.lucent.browser.data.LocalStore.LocalProfile(emptyList(), mapOf("a" to 3L), PersistedSession())
            assertTrue(store.saveProfile(123L, profile))
            assertTrue(store.saveSyncedPasswords(emptyList()))
            assertTrue(store.saveSyncedPasswords(emptyList()))
            store.clearAccount()
            assertFalse(dir.resolve("synced-passwords.json.bak").exists())
            assertFalse(dir.resolve("synced-passwords.json").exists())
            assertEquals(null, restarted.loadSession())
            assertEquals(null, restarted.loadProfile(124L))
            assertEquals(profile, restarted.loadProfile(123L))
        } finally {
            dir.deleteRecursively()
        }
    }

    @Test
    fun logoutRejectsPriorGeneration() {
        val account = com.lucent.browser.state.AccountGeneration()
        val login = account.current
        account.invalidate()
        assertFalse(account.accepts(login))
        assertTrue(account.accepts(account.current))
    }

    @Test
    fun conflictsDecryptAndMergeAgain() = runBlocking {
        val gson = CryptoEngine.gson
        val server = MockWebServer()
        server.start()
        try {
            val engine = GithubSyncEngine(apiBaseUrl = server.url("/").toString())
            for ((version, status) in listOf(1 to 409, 2 to 422, 3 to 200)) {
                val data = com.google.gson.JsonParser.parseString("""{"future":$version,"bookmarks":[{"id":"b","url":"https://b","title":"b","createdAt":1,"extra":$version}],"tombstones":{"bookmarks":{"a":3}}}""")
                val envelope = CryptoEngine.encryptEnvelope(data, "example")
                val content = java.util.Base64.getEncoder().encodeToString(gson.toJson(envelope).toByteArray())
                server.enqueue(MockResponse().setBody("""{"sha":"s$version","content":"$content"}"""))
                server.enqueue(MockResponse().setResponseCode(status))
            }
            val local = com.lucent.browser.data.BookmarkEntry("a", "https://a", "a", createdAt = 1)
            val result = engine.syncBookmarksAndPasswords("fixture", "test/repo", "example", "phone", listOf(local))
            assertEquals(listOf("b"), result.first.map { it.id })
            repeat(5) { server.takeRequest() }
            val body = com.google.gson.JsonParser.parseString(server.takeRequest().body.readUtf8()).asJsonObject
            assertEquals("s3", body["sha"].asString)
            val raw = java.util.Base64.getDecoder().decode(body["content"].asString)
            val env = gson.fromJson(String(raw), EncryptedEnvelope::class.java)
            val saved = CryptoEngine.decryptEnvelope(env, "example", com.google.gson.JsonObject::class.java)
            assertEquals(3, saved["future"].asInt)
            assertEquals(3, saved.getAsJsonArray("bookmarks")[0].asJsonObject["extra"].asInt)
        } finally {
            server.shutdown()
        }
    }


    @Test
    fun decryptsRealDesktopNodeJsEnvelopeBitForBit() {
        // Real AES-256-GCM + PBKDF2-SHA256 (120k) ciphertext produced by Desktop Node.js crypto
        val desktopJson = """
            {"v":1,"algo":"aes-256-gcm","salt":"tdDTqR9SwJh11mLT+F9rRA==","iv":"2Bji0t3lU6q1syL8","tag":"jy+05IMhkItimMLignpnmw==","ciphertext":"vl6x848VNkXTKi+EB0Fwa5tkXAow2eYaLxmVRWqqW9fW0P2ioHrrce/tClDzmWdjYSE2V703ImA9bYqshQMHYq8yuj/fWf67Gi9fCW4xOO7hz1VbPX2Gjdeh4BifYil02o1UjcPWuAGQ16oTBEUSa3JzNmhxOwoi0Oi9BSlbCF+1Gu/oQuX3Fahwk5oInjgQjuLngZEQxetHCfEr8MaqIRrY+8sbLh1Kje9mq33bjm74Tv1hWLPzixIQnA7G9cZAeOoxO/ImIJf+zoDfTLW/3y1dFek7nGmU4fZyB79TXpeCv7DnwcYVHVOyZz9KcR8+z5RkaHBo+RlphYONJ4R/eI0krqqTWup43tPuGZgmWp4JAPUY1v+6kgLAK5ARjU3c5qVe6YFODb1niAhFlz2j7uu/8wHw1VIYeAXsDuVSUFHioHEYIfz5MsArq/7q4iYm1OhcvaKfp9bFIIO3DCMUK+AGxdrHu1JPhf06h5NF72HKUakCvKF8gIUFePxAF3QsP0L/QnhRld2U0LXE5bqEiDpDDxgo9vcNoAtxgAwXuFwavsZAhix6vXMhcgeG2nLmMNd4pBQiV1J4fXJIPud1O8SAxcE9RgiTpc/RVSUKGtmy03TIj/EGB1U7Wknvz747MxlwPNz7h5za6wSPMhWlhWeq5xXowa3bJvctdVo/ZgjkNF84udncNcR63FCsOIhQMgWj3mvCOjYTSnMRCn/IoNRlr81//pDR4P5k5vSMTMCc8iyVibGEFxeheaSaH9HbSrGd8i4LmrMmK2W60kpGmE4mEBywcPwTqt4vUirgZiupunhTAaAWznfvc7AAy5yPtxtxwW1b4Iz4peUoIXXvaB/Nse+iLRPMzjNiQFXlv9p0pn2M1d5Jycjbw8yHXHnR8BZgwarscFvnrzIDVbEGcdSbQzwmH250QvvHkgdpD8hFCAaQ10FIDUARkfigQJdqjZpdDi4KZ3wIuHr2X3kSj5jB9Z4xWnz+jAkYice0/NE6r5RNYxo1YtTwh8quB1TtQVivRIMdHYqsZEbeF+e0EC4ufs6LSMTBaQno0A7YQ4T+eZMLTFG+aUel+FKPE9RYcZs8s0ffK9jydCvV7FJ0anDGz+9la2i0iXO4jRn8fIFppYf/5I+lrNUG5GzBCbytuz81SZHGPuY+JOGgyj7iYW04/XQ+TelQ7FX2hJvBB0plOjgiOQ16CLm5ekpTJwPB7yVf+uoTQtMl0gmeITrifoY/fPytmk1iHwM8l7Q08rFh/drun37XbTZOR22GShsz4KlgVBjw4RebM9/ghXA=","updatedAt":1796990000000}
        """.trimIndent()

        val env = CryptoEngine.gson.fromJson(desktopJson, EncryptedEnvelope::class.java)
        val handoff = CryptoEngine.decryptEnvelope(env, "LucentCrossPlatform!2026", TabHandoffPayload::class.java)

        assertEquals("ho-desktop-to-android", handoff.id)
        assertEquals("Windows 台式机", handoff.fromDeviceName)
        assertEquals(2, handoff.tabCount)
        assertEquals(1, handoff.session.tabGroups.size)
        assertEquals("前端项目", handoff.session.tabGroups[0].name)
        assertEquals("violet", handoff.session.tabGroups[0].color)
        assertTrue(handoff.session.tabGroups[0].collapsed)
        assertEquals("https://github.com/wenhpoe/lucent-browser", handoff.session.tabs[0].url)
    }

    @Test
    fun roundTripEncryptAndRejectWrongPassphrase() {
        val session = PersistedSession(
            activeSpaceId = "space-1",
            activeTabId = "tab-1",
            spaces = listOf(BrowserSpace("space-1", "手机空间", customName = true, activeTabId = "tab-1")),
            tabGroups = listOf(BrowserTabGroup("group-1", "资讯", "cyan", false)),
            tabs = listOf(BrowserTab("tab-1", "space-1", "https://example.com", "Example", groupId = "group-1"))
        )
        val env = CryptoEngine.encryptEnvelope(session, "ModeASecret99")
        assertEquals("aes-256-gcm", env.algo)
        assertFalse(env.ciphertext.contains("example.com"))

        val dec = CryptoEngine.decryptEnvelope(env, "ModeASecret99", PersistedSession::class.java)
        assertEquals("资讯", dec.tabGroups[0].name)
        assertEquals("https://example.com", dec.tabs[0].url)

        var threw = false
        try {
            CryptoEngine.decryptEnvelope(env, "WrongPassphrase", PersistedSession::class.java)
        } catch (_: AEADBadTagException) {
            threw = true
        }
        assertTrue("Wrong passphrase must throw AEADBadTagException", threw)
    }

    @Test
    fun parsesDesktopVaultCsvWithQuotedFields() {
        val csv = """
            name,url,username,password
            "GitHub, Inc.",https://github.com,wenhpoe,"p@ss""word,123"
            OpenAI,https://platform.openai.com,dev@test.com,sk-abc
        """.trimIndent()
        val entries = CryptoEngine.parseVaultCsv(csv)
        assertEquals(2, entries.size)
        assertEquals("GitHub, Inc.", entries[0].title)
        assertEquals("""p@ss"word,123""", entries[0].password)
        assertEquals("dev@test.com", entries[1].username)
    }

    @Test
    fun githubDeviceFlowAndZeroQuotaEtagPollingWork() = runBlocking {
        val server = MockWebServer()
        server.enqueue(
            MockResponse().setResponseCode(200).setBody(
                """{"device_code":"dc1","user_code":"ABCD-9999","verification_uri":"https://github.com/login/device","expires_in":600,"interval":5}"""
            )
        )
        server.enqueue(MockResponse().setResponseCode(200).setBody("""{"error":"authorization_pending"}"""))
        server.enqueue(MockResponse().setResponseCode(200).setBody("""{"access_token":"gho_ok"}"""))
        server.enqueue(MockResponse().setResponseCode(304))
        server.start()
        try {
            val base = server.url("/").toString().trimEnd('/')
            val engine = GithubSyncEngine(apiBaseUrl = base, oauthBaseUrl = base)

            val dc = engine.requestDeviceCode("Ov23liTest")
            assertEquals("ABCD-9999", dc.userCode)

            val p1 = engine.pollDeviceAccessToken("Ov23liTest", dc.deviceCode, 5)
            assertTrue(p1 is DeviceTokenPollResult.Pending)

            val p2 = engine.pollDeviceAccessToken("Ov23liTest", dc.deviceCode, 5)
            assertTrue(p2 is DeviceTokenPollResult.Authorized && p2.accessToken == "gho_ok")

            val (notMod, _, items) = engine.pollIncomingHandoffs(
                token = "gho_ok",
                repo = "wenhpoe/lucent-browser-sync",
                passphrase = "pass",
                myDeviceId = "dev-and-1",
                lastEtag = "\"etag-v1\"",
                consumedIds = emptySet()
            )
            assertTrue(notMod)
            assertTrue(items.isEmpty())
        } finally {
            server.shutdown()
        }
    }
}
