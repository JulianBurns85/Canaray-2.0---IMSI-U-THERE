package expo.modules.cellmonitor

import android.Manifest
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.os.Build
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.provider.Settings
import androidx.core.content.ContextCompat
import expo.modules.kotlin.exception.Exceptions
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

class CellMonitorModule : Module() {
    private var cellInfoService: CellInfoService? = null
    private var shannonLogcatService: ShannonLogcatService? = null
    private var callStateService: CallStateService? = null
    private var overlayService: OverlayService? = null

    private val reactContext
        get() = appContext.reactContext ?: throw Exceptions.ReactContextLost()

    private val mainHandler = Handler(Looper.getMainLooper())

    override fun definition() = ModuleDefinition {
        Name("CellMonitor")

        Events("onCellInfoUpdate", "onShannonEvent", "onCallStateChange")

        OnDestroy {
            stopAll()
        }

        AsyncFunction("startMonitoring") {
            val context = reactContext
            val serviceIntent = Intent(context, CellMonitorForegroundService::class.java)
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                context.startForegroundService(serviceIntent)
            } else {
                context.startService(serviceIntent)
            }
            cellInfoService?.stop()
            cellInfoService = CellInfoService(context) { name, data -> emit(name, data) }
            cellInfoService?.start()
            true
        }

        AsyncFunction("stopMonitoring") {
            cellInfoService?.stop()
            cellInfoService = null
            reactContext.stopService(Intent(reactContext, CellMonitorForegroundService::class.java))
        }

        AsyncFunction("triggerImmediateScan") {
            bundleToMap(CellInfoService(reactContext) { name, data -> emit(name, data) }.readSnapshot())
        }

        AsyncFunction("startShannonStream") {
            shannonLogcatService?.stop()
            shannonLogcatService = ShannonLogcatService { name, data -> emit(name, data) }
            shannonLogcatService?.start()
        }

        AsyncFunction("stopShannonStream") {
            shannonLogcatService?.stop()
            shannonLogcatService = null
        }

        AsyncFunction("startCallMonitoring") {
            val context = reactContext
            callStateService?.stop()
            callStateService = CallStateService(
                context = context,
                onEvent = { name, data -> emit(name, data) },
                onImmediateScan = {
                    CellInfoService(context) { name, data -> emit(name, data) }.readOnce()
                },
            )
            callStateService?.start()
        }

        AsyncFunction("stopCallMonitoring") {
            callStateService?.stop()
            callStateService = null
        }

        AsyncFunction("getCurrentCallState") {
            callStateService?.getCurrentCallState() ?: 0
        }

        AsyncFunction("showClearOverlay") {
            overlay().showClearOverlay()
        }

        AsyncFunction("showStatusOverlay") { label: String, summary: String ->
            overlay().showStatusOverlay(label, summary)
        }

        AsyncFunction("showThreatOverlay") { _: Double, detectors: String ->
            overlay().showStatusOverlay("Review", detectors.ifBlank { "A scan needs a closer look." })
        }

        AsyncFunction("dismissOverlay") {
            overlayService?.dismiss()
        }

        AsyncFunction("isOverlayPermissionGranted") {
            Settings.canDrawOverlays(reactContext)
        }

        AsyncFunction("isReadLogsGranted") {
            ContextCompat.checkSelfPermission(
                reactContext,
                Manifest.permission.READ_LOGS,
            ) == PackageManager.PERMISSION_GRANTED
        }

        AsyncFunction("requestTier1Permissions") {
            val context = reactContext
            val locationGranted = ContextCompat.checkSelfPermission(
                context,
                Manifest.permission.ACCESS_FINE_LOCATION,
            ) == PackageManager.PERMISSION_GRANTED
            val phoneGranted = ContextCompat.checkSelfPermission(
                context,
                Manifest.permission.READ_PHONE_STATE,
            ) == PackageManager.PERMISSION_GRANTED
            if (locationGranted && phoneGranted) {
                return@AsyncFunction true
            }
            appContext.currentActivity?.requestPermissions(
                arrayOf(
                    Manifest.permission.ACCESS_FINE_LOCATION,
                    Manifest.permission.ACCESS_COARSE_LOCATION,
                    Manifest.permission.READ_PHONE_STATE,
                ),
                7311,
            )
            false
        }

        AsyncFunction("addListener") { _: String -> }
        AsyncFunction("removeListeners") { _: Int -> }
    }

    private fun overlay(): OverlayService {
        return overlayService ?: OverlayService(reactContext).also { overlayService = it }
    }

    private fun emit(name: String, data: Bundle) {
        val payload = bundleToMap(data)
        if (Looper.myLooper() == Looper.getMainLooper()) {
            sendEvent(name, payload)
        } else {
            mainHandler.post { sendEvent(name, payload) }
        }
    }

    private fun stopAll() {
        cellInfoService?.stop()
        cellInfoService = null
        shannonLogcatService?.stop()
        shannonLogcatService = null
        callStateService?.stop()
        callStateService = null
        overlayService?.dismiss()
        overlayService = null
        runCatching {
            reactContext.stopService(Intent(reactContext, CellMonitorForegroundService::class.java))
        }
    }

    companion object {
        private fun bundleToMap(bundle: Bundle): Map<String, Any?> {
            val map = mutableMapOf<String, Any?>()
            for (key in bundle.keySet()) {
                map[key] = valueToJs(bundle.get(key))
            }
            return map
        }

        private fun valueToJs(value: Any?): Any? {
            return when (value) {
                is Bundle -> bundleToMap(value)
                is ArrayList<*> -> value.map { valueToJs(it) }
                else -> value
            }
        }
    }
}
