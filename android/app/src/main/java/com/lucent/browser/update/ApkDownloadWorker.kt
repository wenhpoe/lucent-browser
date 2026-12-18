package com.lucent.browser.update

import android.content.Context
import android.content.pm.PackageManager
import androidx.work.BackoffPolicy
import androidx.work.Constraints
import androidx.work.CoroutineWorker
import androidx.work.Data
import androidx.work.ExistingWorkPolicy
import androidx.work.ListenableWorker.Result
import androidx.work.NetworkType
import androidx.work.OneTimeWorkRequestBuilder
import androidx.work.WorkInfo
import androidx.work.WorkManager
import androidx.work.WorkerParameters
import androidx.work.await
import androidx.work.workDataOf
import com.lucent.browser.BuildConfig
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.distinctUntilChanged
import kotlinx.coroutines.flow.flowOn
import kotlinx.coroutines.flow.transformLatest
import kotlinx.coroutines.flow.transformWhile
import kotlinx.coroutines.withContext
import java.io.File
import java.io.IOException
import java.util.concurrent.TimeUnit

/** The queue persists the release identity only. No redirect URLs, credentials or web downloads. */
internal class UpdateDownload(context: Context, private val release: AndroidRelease) : UpdateTransfer {
    private val app = context.applicationContext
    val name = "lucent-update-" + release.sha256
    private val manager get() = WorkManager.getInstance(app)
    val files = UpdatePackage(File(app.cacheDir, "updates"), release, AndroidApkInspector(app)::verify)

    override suspend fun start() = withContext(Dispatchers.IO) {
        val resume = files.isPaused
        if (resume) files.resume()
        val data = workDataOf("tag" to release.tag, "size" to release.size, "sha256" to release.sha256)
        val job = OneTimeWorkRequestBuilder<ApkDownloadWorker>()
            .setInputData(data)
            .setConstraints(Constraints.Builder().setRequiredNetworkType(NetworkType.CONNECTED).build())
            .setBackoffCriteria(BackoffPolicy.EXPONENTIAL, 15, TimeUnit.SECONDS)
            .build()
        // When a paused writer is still finishing, its successor must wait rather than be lost.
        val policy = if (resume) ExistingWorkPolicy.APPEND_OR_REPLACE else ExistingWorkPolicy.KEEP
        manager.enqueueUniqueWork(name, policy, job).await()
        Unit
    }

    override suspend fun pause() = withContext(Dispatchers.IO) { files.pause() }

    override suspend fun verified() = withContext(Dispatchers.IO) { files.verifiedFile() }

    @OptIn(ExperimentalCoroutinesApi::class)
    override fun observe(): Flow<Offer> = manager.getWorkInfosForUniqueWorkFlow(name)
        .transformLatest { jobs ->
            val running = jobs.firstOrNull { it.state == WorkInfo.State.RUNNING }
            val active = running ?: jobs.firstOrNull { !it.state.isFinished }
            val step = when {
                active == null -> completed(jobs)
                running?.progress?.getBoolean("verifying", false) == true -> Step.VERIFYING
                files.isPaused -> Step.PAUSED
                running == null -> Step.WAITING
                else -> Step.DOWNLOADING
            }
            // WorkManager reports status changes. Read the file length only while a writer is active.
            do {
                emit(Offer(release, step, files.received.coerceIn(0L, release.size)))
                if (step != Step.DOWNLOADING) break
                delay(400)
            } while (true)
        }
        .distinctUntilChanged()
        .transformWhile { offer ->
            emit(offer)
            offer.step == Step.DOWNLOADING || offer.step == Step.WAITING || offer.step == Step.VERIFYING
        }
        .flowOn(Dispatchers.IO)

    private suspend fun completed(jobs: List<WorkInfo>): Step = when {
        files.hasCandidate -> {
            files.verifiedFile()
            Step.READY
        }
        files.isPaused -> Step.PAUSED
        jobs.any { it.outputData.getBoolean("rejected", false) } -> Step.REJECTED
        else -> Step.FAILED
    }
}

internal fun Data.targetRelease(): AndroidRelease {
    val tag = getString("tag") ?: throw InvalidRelease("Missing release tag")
    return AndroidRelease(tag, getLong("size", 0L), getString("sha256").orEmpty(), "")
}

internal suspend fun runTransfer(
    files: UpdatePackage,
    attempt: Int,
    publish: suspend (Data) -> Unit
): Result = try {
    val apk = files.fetch { publish(workDataOf("verifying" to true)) }
    Result.success(workDataOf("paused" to (apk == null)))
} catch (invalid: RejectedApk) {
    Result.failure(workDataOf("rejected" to true))
} catch (io: IOException) {
    if (attempt < 3 && !files.isPaused) Result.retry() else Result.failure()
}

class ApkDownloadWorker(context: Context, params: WorkerParameters) : CoroutineWorker(context, params) {
    override suspend fun doWork(): Result = withContext(Dispatchers.IO) {
        if (BuildConfig.DEBUG) return@withContext Result.failure()
        try {
            val target = inputData.targetRelease()
            if (target.code <= BuildConfig.VERSION_CODE) return@withContext Result.failure()
            val download = UpdateDownload(applicationContext, target)
            runTransfer(download.files, runAttemptCount) { setProgress(it) }
        } catch (cancelled: CancellationException) {
            throw cancelled
        } catch (error: InvalidRelease) {
            Result.failure(workDataOf("rejected" to true))
        } catch (error: PackageManager.NameNotFoundException) {
            Result.failure(workDataOf("rejected" to true))
        } catch (error: RuntimeException) {
            Result.failure(workDataOf("failure" to error.javaClass.simpleName))
        }
    }
}
