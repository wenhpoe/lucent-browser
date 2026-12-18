package com.lucent.browser.data

import com.google.gson.Gson
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.channels.Channel
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import java.io.File
import java.nio.file.Files
import java.nio.file.StandardCopyOption.ATOMIC_MOVE
import java.nio.file.StandardCopyOption.REPLACE_EXISTING

/** Owned by the single history writer. A failed rename must never be reported as a successful clear. */
internal class VisitFile(directory: File, owner: Long) {
    private val gson = Gson()
    private val file = File(directory, "visits-$owner.json")

    fun read(): List<Visit> {
        if (!file.exists()) return emptyList()
        return file.bufferedReader().use { gson.fromJson(it, Array<Visit>::class.java).toList() }
    }

    fun save(rows: List<Visit>): List<Visit> {
        val next = File(file.path + ".new")
        try {
            next.outputStream().use {
                it.write(gson.toJson(rows).toByteArray())
                it.fd.sync()
            }
            Files.move(next.toPath(), file.toPath(), ATOMIC_MOVE, REPLACE_EXISTING)
        } finally {
            Files.deleteIfExists(next.toPath())
        }
        return rows
    }
}

/** Serializes local history mutations. Files live outside Android Auto Backup and sync. */
class VisitStore(
    directory: File,
    scope: CoroutineScope,
    private val publish: (Long, List<Visit>) -> Unit,
    private val onFailure: (String) -> Unit
) {
    private data class Change(val owner: Long, val apply: (VisitFile) -> List<Visit>)
    private val changes = Channel<Change>(Channel.UNLIMITED)

    init {
        scope.launch(Dispatchers.IO) {
            for (change in changes) {
                try {
                    val rows = change.apply(VisitFile(directory, change.owner))
                    withContext(Dispatchers.Main) { publish(change.owner, rows) }
                } catch (failure: Exception) {
                    if (failure is CancellationException) throw failure
                    withContext(Dispatchers.Main) { onFailure("无法读写本机历史 · " + failure.javaClass.simpleName) }
                }
            }
        }
    }

    fun load(owner: Long) = enqueue(Change(owner, VisitFile::read))

    fun visit(owner: Long, row: Visit) = enqueue(Change(owner) { file ->
        val old = file.read()
        val next = old.addVisit(row)
        if (next == old) old else file.save(next)
    })

    fun remove(owner: Long, url: String?) = enqueue(Change(owner) { file ->
        file.save(if (url == null) emptyList() else file.read().filterNot { it.url == url })
    })

    private fun enqueue(change: Change) {
        if (!changes.trySend(change).isSuccess) onFailure("无法更新本机历史")
    }
}
