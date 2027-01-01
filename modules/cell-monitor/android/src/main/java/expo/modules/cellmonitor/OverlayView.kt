package expo.modules.cellmonitor

import android.content.Context
import android.graphics.Color
import android.graphics.Typeface
import android.graphics.drawable.GradientDrawable
import android.os.Handler
import android.os.Looper
import android.view.Gravity
import android.widget.LinearLayout
import android.widget.TextView

/**
 * OverlayView — status only, drawn over the incoming-call screen.
 * No countermeasure actions.
 */
class OverlayView(
    context: Context,
    private val onDismiss: () -> Unit
) : LinearLayout(context) {

    private val handler = Handler(Looper.getMainLooper())
    private var autoDismissRunnable: Runnable? = null
    private val mono = Typeface.MONOSPACE

    init {
        orientation = VERTICAL
        setPadding(dp(16), dp(14), dp(16), dp(14))
        elevation = dp(8).toFloat()
    }

    fun showClear() {
        showStatus("Clear", "The current scan matches the learned place.", "#00D68F", "#0D1A0D")
    }

    fun showStatus(label: String, summary: String) {
        val clear = label.equals("Clear", ignoreCase = true)
        showStatus(
            label,
            summary,
            if (clear) "#00D68F" else "#FFD166",
            if (clear) "#0D1A0D" else "#1A1405",
        )
    }

    private fun showStatus(label: String, summary: String, stroke: String, fill: String) {
        removeAllViews()
        cancelAutoDismiss()

        background = roundedBg(
            fill = Color.parseColor(fill),
            stroke = Color.parseColor(stroke),
            strokeW = 2
        )

        addView(TextView(context).apply {
            text = "CANARY  $label"
            setTextColor(Color.parseColor(stroke))
            textSize = 13f
            gravity = Gravity.CENTER
            typeface = mono
        })
        addView(TextView(context).apply {
            text = summary
            setTextColor(Color.parseColor("#AAAAAA"))
            textSize = 11f
            gravity = Gravity.CENTER
            typeface = mono
            setPadding(0, dp(6), 0, 0)
        })

        autoDismissRunnable = Runnable { onDismiss() }
        handler.postDelayed(autoDismissRunnable!!, 6_000)
    }

    private fun roundedBg(fill: Int, stroke: Int, strokeW: Int): GradientDrawable =
        GradientDrawable().apply {
            setColor(fill)
            cornerRadius = dp(10).toFloat()
            setStroke(dp(strokeW), stroke)
        }

    private fun dp(value: Int): Int =
        (value * context.resources.displayMetrics.density).toInt()

    fun cleanup() {
        cancelAutoDismiss()
    }

    private fun cancelAutoDismiss() {
        autoDismissRunnable?.let { handler.removeCallbacks(it) }
        autoDismissRunnable = null
    }
}
