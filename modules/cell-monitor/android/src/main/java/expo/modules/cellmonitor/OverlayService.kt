package expo.modules.cellmonitor

import android.content.Context
import android.graphics.PixelFormat
import android.os.Handler
import android.os.Looper
import android.provider.Settings
import android.view.Gravity
import android.view.WindowManager

/**
 * OverlayService — draws a status indicator over the incoming-call screen.
 * Silent fail if permission is not granted.
 */
class OverlayService(
    private val context: Context,
) {
    private var windowManager: WindowManager? = null
    private var overlayView: OverlayView? = null
    private var isShowing = false
    private val mainHandler = Handler(Looper.getMainLooper())

    companion object {
        private const val OVERLAY_WIDTH_DP = 320
    }

    fun showClearOverlay() {
        showStatusOverlay("Clear", "The current scan matches the learned place.")
    }

    fun showStatusOverlay(label: String, summary: String) {
        mainHandler.post {
            if (!Settings.canDrawOverlays(context)) return@post
            runCatching {
                removeCurrentView()
                val view = OverlayView(context) { dismiss() }
                if (label.equals("Clear", ignoreCase = true)) view.showClear()
                else view.showStatus(label, summary)
                addViewToWindow(view)
            }
        }
    }

    fun dismiss() {
        mainHandler.post {
            runCatching { removeCurrentView() }
        }
    }

    private fun addViewToWindow(view: OverlayView) {
        overlayView = view
        val params = WindowManager.LayoutParams(
            dpToPx(OVERLAY_WIDTH_DP),
            WindowManager.LayoutParams.WRAP_CONTENT,
            WindowManager.LayoutParams.TYPE_APPLICATION_OVERLAY,
            WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE or
                WindowManager.LayoutParams.FLAG_NOT_TOUCH_MODAL or
                WindowManager.LayoutParams.FLAG_NOT_TOUCHABLE,
            PixelFormat.TRANSLUCENT
        ).apply {
            gravity = Gravity.TOP or Gravity.CENTER_HORIZONTAL
            y = dpToPx(90)
        }

        val wm = context.getSystemService(Context.WINDOW_SERVICE) as WindowManager
        wm.addView(view, params)
        windowManager = wm
        isShowing = true
    }

    private fun removeCurrentView() {
        overlayView?.cleanup()
        try {
            if (isShowing && overlayView != null) {
                windowManager?.removeView(overlayView)
            }
        } catch (_: Exception) {
        } finally {
            overlayView = null
            windowManager = null
            isShowing = false
        }
    }

    private fun dpToPx(dp: Int): Int =
        (dp * context.resources.displayMetrics.density).toInt()
}
