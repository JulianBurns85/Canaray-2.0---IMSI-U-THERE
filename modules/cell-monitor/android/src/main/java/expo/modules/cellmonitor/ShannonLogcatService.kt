package expo.modules.cellmonitor

import android.os.Bundle
import kotlinx.coroutines.*
import java.io.BufferedReader
import java.io.InputStreamReader
import java.io.File

/**
 * ShannonLogcatService — optional read-only baseband notes.
 *
 * Emits event kinds only. Raw log lines stay off the JS bridge.
 */
class ShannonLogcatService(
    private val onEvent: (String, Bundle) -> Unit
) {
    private var process: Process? = null
    private var job: Job? = null
    private val scope = CoroutineScope(Dispatchers.IO + SupervisorJob())

    companion object {
        private val SHANNON_FILTERS = arrayOf(
            "com.shannon.imsservice:V",
            "ShannonImsService:V",
            "shannonIMS:V",
            "*:S"
        )
        private val THREADTIME_PID = Regex(
            """^\d{2}-\d{2}\s+\d{2}:\d{2}:\d{2}[.]\d+\s+(\d+)"""
        )

        private fun trustedShannonSource(line: String): Boolean {
            val pidMatch = THREADTIME_PID.find(line) ?: return false
            val pid = pidMatch.groupValues[1]
            val cmdline = try {
                File("/proc/$pid/cmdline").readBytes()
                    .toString(Charsets.UTF_8).replace('\u0000', ' ').lowercase()
            } catch (_: Exception) {
                return false
            }
            val status = try {
                File("/proc/$pid/status").readText()
            } catch (_: Exception) {
                ""
            }
            val isShannonProcess = cmdline.contains("shannon") ||
                cmdline.contains("imsservice")
            val uid = Regex("""(?m)^Uid:\s+(\d+)""").find(status)?.groupValues?.get(1)?.toIntOrNull()
            val privilegedUid = uid != null && (uid == 1000 || uid == 0 || uid in 1001..9999)
            return isShannonProcess && privilegedUid
        }

        fun kindFor(line: String): String? {
            val lower = line.lowercase()
            if (lower.contains("identity_request") || lower.contains("identity request") ||
                lower.replace(Regex("[^a-z]"), "").contains("identityrequest")
            ) {
                return "identity-request"
            }
            if (lower.contains("null cipher") || lower.contains("eea0") || lower.contains("ciphering algorithm: 0")) {
                return "null-cipher"
            }
            if (lower.contains("cipher") && (lower.contains("downgrade") || lower.contains("a5/1") || lower.contains("gea1"))) {
                return "cipher-downgrade"
            }
            if (line.contains("RILC_UNSOL_IMS_SUPPORT_SERVICE") || line.contains("IMS_SUPPORT_SERVICE")) {
                return "note"
            }
            return null
        }
    }

    fun start() {
        stop()
        job = scope.launch {
            try {
                val command = arrayOf("logcat", "-v", "threadtime", *SHANNON_FILTERS)
                process = Runtime.getRuntime().exec(command)
                val reader = BufferedReader(InputStreamReader(process!!.inputStream))
                while (isActive) {
                    val line = reader.readLine() ?: break
                    parseLine(line)
                }
            } catch (_: SecurityException) {
            } catch (_: Exception) {
            }
        }
    }

    fun stop() {
        job?.cancel()
        try { process?.destroy() } catch (_: Exception) { }
        process = null
    }

    private fun parseLine(line: String) {
        if (!trustedShannonSource(line)) return
        val kind = kindFor(line) ?: return
        onEvent("onShannonEvent", Bundle().apply {
            putString("kind", kind)
            putString("detail", detailFor(kind))
            putLong("timestamp", System.currentTimeMillis())
            putInt("tier", 2)
        })
    }

    private fun detailFor(kind: String): String = when (kind) {
        "identity-request" -> "The baseband reported an identity request."
        "null-cipher" -> "The baseband reported a null cipher."
        "cipher-downgrade" -> "The baseband reported a weaker cipher."
        else -> "The baseband reported an IMS note."
    }
}
