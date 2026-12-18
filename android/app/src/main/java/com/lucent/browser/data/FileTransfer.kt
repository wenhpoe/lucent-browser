package com.lucent.browser.data

import android.app.DownloadManager
import android.content.ContentValues
import android.content.Context
import android.net.Uri
import android.os.Build
import android.provider.MediaStore
import androidx.annotation.RequiresApi
import androidx.work.*
import com.google.gson.Gson
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import java.io.File
import java.io.IOException
import java.util.UUID

enum class TransferStatus(val label: String) {
    RUNNING("正在下载"), PAUSED("已暂停"), PENDING("等待下载"), FAILED("下载失败"), COMPLETE("已完成")
}

data class DownloadRow(
    val key: String, val title: String, val mime: String, val time: Long, val bytes: Long, val total: Long,
    val status: TransferStatus, val uri: Uri? = null, val managed: Boolean = false
)

private data class Transfer(val name: String, val mime: String, val source: String, val agent: String)

/** Public files use a resumable transfer. Authenticated downloads stay with Android's DownloadManager. */
@RequiresApi(29)
class FileTransfer(context: Context, params: WorkerParameters) : CoroutineWorker(context, params) {
    private val key = requireNotNull(inputData.getString("key"))
    private val files = File(context.noBackupFilesDir, "downloads/$key")
    private val partial = File(files, "content")
    private val paused = File(files, "paused")
    private val validator = File(files, "validator")
    private val pending = File(files, "pending")
    private val resolver = context.contentResolver

    companion object {
        fun enqueue(context: Context, url: String, agent: String, name: String, mime: String): Boolean {
            if (!url.isWebPage()) return false
            val key = UUID.randomUUID().toString()
            val dir = File(context.noBackupFilesDir, "downloads/$key")
            if (!dir.mkdirs()) return false
            val transfer = Transfer(name, mime.ifBlank { "application/octet-stream" }, url, agent)
            File(dir, "info").writeText(Gson().toJson(transfer))
            schedule(context, key)
            return true
        }

        private fun schedule(context: Context, key: String) {
            val request = OneTimeWorkRequestBuilder<FileTransfer>()
                .setInputData(workDataOf("key" to key))
                .setConstraints(Constraints.Builder().setRequiredNetworkType(NetworkType.CONNECTED).build())
                .build()
            WorkManager.getInstance(context).enqueueUniqueWork(key, ExistingWorkPolicy.APPEND_OR_REPLACE, request)
        }

        fun toggle(context: Context, row: DownloadRow) {
            require(row.managed && row.status != TransferStatus.COMPLETE)
            val dir = File(context.noBackupFilesDir, "downloads/${row.key}")
            val flag = File(dir, "paused")
            if (row.status == TransferStatus.PAUSED || row.status == TransferStatus.FAILED) {
                for (f in listOf(flag, File(dir, "failed"))) if (f.exists()) check(f.delete())
                schedule(context, row.key)
            } else {
                flag.createNewFile()
            }
        }
    }

    override suspend fun doWork(): Result = withContext(Dispatchers.IO) {
        val info = File(files, "info")
        if (paused.exists() || !info.exists() || File(files, "complete").exists()) return@withContext Result.success()
        try {
            val transfer = Gson().fromJson(info.readText(), Transfer::class.java)
            if (ResumableDownload(files).fetch(transfer.source, transfer.agent) && !paused.exists()) publish(transfer)
            Result.success()
        } catch (error: IOException) {
            if (runAttemptCount < 3) Result.retry() else failed()
        } catch (error: RuntimeException) {
            if (error is kotlinx.coroutines.CancellationException) throw error
            failed()
        }
    }

    private fun failed(): Result {
        File(files, "failed").createNewFile()
        return Result.failure()
    }

    private fun publish(item: Transfer) {
        val values = ContentValues().apply {
            put(MediaStore.Downloads.DISPLAY_NAME, item.name)
            put(MediaStore.Downloads.MIME_TYPE, item.mime)
            put(MediaStore.Downloads.IS_PENDING, 1)
        }
        val uri = if (pending.exists()) Uri.parse(pending.readText()) else {
            resolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, values) ?: throw IOException("无法创建文件")
        }
        try {
            pending.writeText(uri.toString())
            val stream = resolver.openOutputStream(uri, "wt") ?: throw IOException("无法打开下载目录")
            stream.use { out -> partial.inputStream().use { it.copyTo(out) } }
            values.clear()
            values.put(MediaStore.Downloads.IS_PENDING, 0)
            check(resolver.update(uri, values, null, null) == 1)
        } catch (failure: Exception) {
            resolver.delete(uri, null, null)
            pending.delete()
            throw failure
        }
        File(files, "size").writeText(partial.length().toString())
        File(files, "complete").writeText(uri.toString())
        File(files, "info").writeText(Gson().toJson(item.copy(source = "", agent = "")))
        partial.delete()
        pending.delete()
        validator.delete()
    }
}

private fun managedRow(dir: File): DownloadRow? {
    val file = File(dir, "info")
    if (!file.exists()) return null
    val item = Gson().fromJson(file.readText(), Transfer::class.java) ?: return null
    val complete = File(dir, "complete")
    val uri = complete.takeIf { it.exists() }?.readText()?.let(Uri::parse)
    val size = File(dir, "size").takeIf { it.exists() }?.readText()?.toLongOrNull() ?: -1L
    val partial = File(dir, "content")
    val state = when {
        uri != null -> TransferStatus.COMPLETE
        File(dir, "paused").exists() -> TransferStatus.PAUSED
        File(dir, "failed").exists() -> TransferStatus.FAILED
        partial.exists() -> TransferStatus.RUNNING
        else -> TransferStatus.PENDING
    }
    return DownloadRow(dir.name, item.name, item.mime, file.lastModified(),
        if (uri == null) partial.length() else size, size, state, uri, managed = true)
}

suspend fun downloads(context: Context): List<DownloadRow> = withContext(Dispatchers.IO) {
    val rows = File(context.noBackupFilesDir, "downloads").listFiles().orEmpty().mapNotNull(::managedRow).toMutableList()
    val dm = context.getSystemService(DownloadManager::class.java)
    dm.query(DownloadManager.Query())?.use { cursor ->
        fun num(name: String) = cursor.getLong(cursor.getColumnIndexOrThrow(name))
        fun text(name: String) = cursor.getString(cursor.getColumnIndexOrThrow(name)).orEmpty()
        while (cursor.moveToNext()) {
            val id = num(DownloadManager.COLUMN_ID)
            val status = when (num(DownloadManager.COLUMN_STATUS).toInt()) {
                DownloadManager.STATUS_RUNNING -> TransferStatus.RUNNING
                DownloadManager.STATUS_SUCCESSFUL -> TransferStatus.COMPLETE
                DownloadManager.STATUS_PAUSED -> TransferStatus.PAUSED
                DownloadManager.STATUS_FAILED -> TransferStatus.FAILED
                else -> TransferStatus.PENDING
            }
            rows.add(DownloadRow("system-$id", text(DownloadManager.COLUMN_TITLE), text(DownloadManager.COLUMN_MEDIA_TYPE),
                num(DownloadManager.COLUMN_LAST_MODIFIED_TIMESTAMP), num(DownloadManager.COLUMN_BYTES_DOWNLOADED_SO_FAR),
                num(DownloadManager.COLUMN_TOTAL_SIZE_BYTES), status,
                if (status == TransferStatus.COMPLETE) dm.getUriForDownloadedFile(id) else null))
        }
    }
    rows.sortedByDescending { it.time }
}
