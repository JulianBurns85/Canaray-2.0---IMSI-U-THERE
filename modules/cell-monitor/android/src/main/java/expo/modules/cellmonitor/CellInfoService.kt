package expo.modules.cellmonitor

import android.Manifest
import android.content.Context
import android.content.pm.PackageManager
import android.location.LocationManager
import android.os.Build
import android.os.Bundle
import android.telephony.CellInfo
import androidx.core.content.ContextCompat
import android.telephony.CellInfoGsm
import android.telephony.CellInfoLte
import android.telephony.CellInfoNr
import android.telephony.CellInfoWcdma
import android.telephony.CellIdentityNr
import android.telephony.TelephonyManager
import kotlinx.coroutines.*
import java.util.Timer
import java.util.TimerTask

private const val POLL_INTERVAL_MS = 30_000L
private const val UNAVAILABLE = Int.MAX_VALUE

/**
 * CellInfoService — Tier 1 background cell monitoring.
 *
 * Reads NR, LTE, WCDMA, and GSM identities the phone already sees.
 * Does not transmit, change the radio, or read subscriber identifiers.
 */
class CellInfoService(
    private val context: Context,
    private val onEvent: (String, Bundle) -> Unit
) {
    private var timer: Timer? = null
    private var scope = CoroutineScope(Dispatchers.IO + SupervisorJob())

    fun start() {
        stop()
        scope = CoroutineScope(Dispatchers.IO + SupervisorJob())
        timer = Timer("CellInfoPoller", true)
        timer?.schedule(object : TimerTask() {
            override fun run() {
                scope.launch { emitCells() }
            }
        }, 0L, POLL_INTERVAL_MS)
    }

    fun stop() {
        timer?.cancel()
        timer = null
        scope.cancel()
    }

    fun readOnce() {
        CoroutineScope(Dispatchers.IO).launch {
            try {
                onEvent("onCellInfoUpdate", readSnapshot())
            } catch (error: Exception) {
                onEvent(
                    "onCellInfoUpdate",
                    Bundle().apply {
                        putInt("cell_count", 0)
                        putString("error", error.message ?: "The phone scan could not be read.")
                    },
                )
            }
        }
    }

    fun readSnapshot(): Bundle {
        val result = readCellInfo()
        return Bundle().apply {
            putInt("cell_count", result.cells.size)
            result.cells.forEachIndexed { i, cell ->
                putBundle("cell_$i", cell)
            }
            if (result.error != null) putString("error", result.error)
        }
    }

    private suspend fun emitCells() {
        onEvent("onCellInfoUpdate", readSnapshot())
    }

    private data class ReadResult(val cells: List<Bundle>, val error: String?)

    private fun readCellInfo(): ReadResult {
        val tm = context.getSystemService(Context.TELEPHONY_SERVICE) as? TelephonyManager
            ?: return ReadResult(emptyList(), "The phone radio is not available.")

        val fineLocation = ContextCompat.checkSelfPermission(
            context,
            Manifest.permission.ACCESS_FINE_LOCATION,
        ) == PackageManager.PERMISSION_GRANTED
        if (!fineLocation) {
            return ReadResult(emptyList(), "Cell reads need precise location permission. GPS is not stored.")
        }

        val locationManager = context.getSystemService(Context.LOCATION_SERVICE) as? LocationManager
        val locationOn = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
            locationManager?.isLocationEnabled == true
        } else {
            locationManager?.isProviderEnabled(LocationManager.GPS_PROVIDER) == true ||
                locationManager?.isProviderEnabled(LocationManager.NETWORK_PROVIDER) == true
        }
        if (!locationOn) {
            return ReadResult(emptyList(), "Turn on Location so Android will share the cell list. Canary does not store GPS.")
        }

        val raw = try {
            tm.allCellInfo ?: emptyList()
        } catch (_: SecurityException) {
            return ReadResult(emptyList(), "Cell reads need location and phone permission.")
        }

        val results = mutableListOf<Bundle>()
        for (cell in raw) {
            val parsed = parseCell(cell) ?: continue
            results.add(parsed)
        }
        return ReadResult(results, if (results.isEmpty()) "The phone returned no readable cells." else null)
    }

    private fun parseCell(cell: CellInfo): Bundle? {
        return when (cell) {
            is CellInfoLte -> parseLte(cell)
            is CellInfoWcdma -> parseWcdma(cell)
            is CellInfoGsm -> parseGsm(cell)
            else -> if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q && cell is CellInfoNr) {
                parseNr(cell)
            } else {
                null
            }
        }
    }

    private fun parseLte(cell: CellInfoLte): Bundle? {
        val identity = cell.cellIdentity
        val signal = cell.cellSignalStrength
        val cid = identity.ci
        if (cid == UNAVAILABLE || cid < 0) return null
        val mcc = mccOf(
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) identity.mccString else null,
            identity.mcc,
        ) ?: return null
        val mnc = mncOf(
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) identity.mncString else null,
            identity.mnc,
        ) ?: return null
        val tac = identity.tac
        if (tac == UNAVAILABLE || tac < 0) return null
        return cellBundle(
            type = "LTE",
            cid = cid.toLong(),
            pci = usable(identity.pci),
            tac = tac,
            mcc = mcc,
            mnc = mnc,
            channel = usable(identity.earfcn),
            rsrp = usable(signal.rsrp),
            rsrq = usable(signal.rsrq),
            registered = cell.isRegistered,
        )
    }

    private fun parseWcdma(cell: CellInfoWcdma): Bundle? {
        val identity = cell.cellIdentity
        val signal = cell.cellSignalStrength
        val cid = identity.cid
        if (cid == UNAVAILABLE || cid < 0) return null
        val mcc = mccOf(
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) identity.mccString else null,
            identity.mcc,
        ) ?: return null
        val mnc = mncOf(
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) identity.mncString else null,
            identity.mnc,
        ) ?: return null
        val lac = identity.lac
        if (lac == UNAVAILABLE || lac < 0) return null
        return cellBundle(
            type = "WCDMA",
            cid = cid.toLong(),
            pci = usable(identity.psc),
            tac = lac,
            mcc = mcc,
            mnc = mnc,
            channel = usable(identity.uarfcn),
            rsrp = usable(signal.dbm),
            rsrq = null,
            registered = cell.isRegistered,
        )
    }

    private fun parseGsm(cell: CellInfoGsm): Bundle? {
        val identity = cell.cellIdentity
        val signal = cell.cellSignalStrength
        val cid = identity.cid
        if (cid == UNAVAILABLE || cid < 0) return null
        val mcc = mccOf(
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) identity.mccString else null,
            identity.mcc,
        ) ?: return null
        val mnc = mncOf(
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) identity.mncString else null,
            identity.mnc,
        ) ?: return null
        val lac = identity.lac
        if (lac == UNAVAILABLE || lac < 0) return null
        return cellBundle(
            type = "GSM",
            cid = cid.toLong(),
            pci = null,
            tac = lac,
            mcc = mcc,
            mnc = mnc,
            channel = usable(identity.arfcn),
            rsrp = usable(signal.dbm),
            rsrq = null,
            registered = cell.isRegistered,
        )
    }

    private fun parseNr(cell: CellInfoNr): Bundle? {
        val identity = cell.cellIdentity as? CellIdentityNr ?: return null
        val signal = cell.cellSignalStrength
        val nci = identity.nci
        if (nci == Long.MAX_VALUE || nci < 0) return null
        val mcc = identity.mccString ?: return null
        val mnc = identity.mncString ?: return null
        val tac = identity.tac
        if (tac == UNAVAILABLE || tac < 0) return null
        val rsrp = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            usable((signal as android.telephony.CellSignalStrengthNr).ssRsrp)
        } else null
        val rsrq = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            usable((signal as android.telephony.CellSignalStrengthNr).ssRsrq)
        } else null
        return cellBundle(
            type = "NR",
            cid = nci,
            pci = usable(identity.pci),
            tac = tac,
            mcc = mcc,
            mnc = mnc,
            channel = usable(identity.nrarfcn),
            rsrp = rsrp,
            rsrq = rsrq,
            registered = cell.isRegistered,
        )
    }

    private fun cellBundle(
        type: String,
        cid: Long,
        pci: Int?,
        tac: Int,
        mcc: String,
        mnc: String,
        channel: Int?,
        rsrp: Int?,
        rsrq: Int?,
        registered: Boolean,
    ): Bundle = Bundle().apply {
        putString("type", type)
        putDouble("cid", cid.toDouble())
        if (pci != null) putInt("pci", pci)
        putInt("tac", tac)
        putString("mcc", mcc)
        putString("mnc", mnc)
        if (channel != null) putInt("earfcn", channel)
        if (rsrp != null) putInt("rsrp", rsrp)
        if (rsrq != null) putInt("rsrq", rsrq)
        putBoolean("registered", registered)
        putLong("timestamp", System.currentTimeMillis())
    }

    private fun mccOf(text: String?, legacy: Int): String? {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
            val value = text ?: return null
            return if (value.matches(Regex("\\d{3}"))) value else null
        }
        if (legacy == UNAVAILABLE || legacy < 0) return null
        return legacy.toString().padStart(3, '0')
    }

    private fun mncOf(text: String?, legacy: Int): String? {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
            val value = text ?: return null
            return if (value.matches(Regex("\\d{2,3}"))) value else null
        }
        if (legacy == UNAVAILABLE || legacy < 0) return null
        return if (legacy < 10) legacy.toString().padStart(2, '0') else legacy.toString()
    }

    private fun usable(value: Int): Int? =
        if (value == UNAVAILABLE || value == Int.MIN_VALUE) null else value
}
