# Canary

Canary is an Android phone app. It reads the cells the phone can see, learns which cells belong at the home lab, and keeps a reviewable record when a scan does not fit.

It reports indicators. It does not confirm a device, and it does not name a party.

## What this app does

- Reads NR, LTE, WCDMA, and GSM cells on the phone every 30 seconds
- Learns a home-lab baseline from the first real phone scans
- Leaves later scans unscored until that baseline is loaded
- Scores each new scan with the same Hold, New, Clear, Watch, Drift, Spoof, Elevated, and Alert rules as the release console
- Saves the full scan timeline on the phone, including clear scans
- Lets a finding be marked as travel, a new local tower, expected, or unexplained
- Exports a case file with the scans around a finding
- Optionally reads Shannon baseband notes on Pixel hardware
- Optionally shows a status overlay on the incoming-call screen

Place matching uses the cells in the scan. It does not use phone location. Location permission is requested only because Android requires it to read the cell list.

Canary does not store IMSI, IMEI, phone numbers, or GPS. It does not transmit, change the radio, or program a SIM.

## Run

```bash
npm install
npx expo start
```

A development build needs Android Studio or a local Android SDK:

```bash
npx expo run:android
```

```bash
npm test
npm run typecheck
```

## Shannon notes

Tier 1 works after the cell-read permission. Shannon notes need a one-time grant:

```bash
adb shell pm grant com.atomictech.canary android.permission.READ_LOGS
```

Then open Settings and activate Shannon notes. Raw log lines are not stored.

## Limits

A strong signal, a new cell, or an identity request can also happen for ordinary reasons. Treat a finding as a reason to look closer.

Use it only on devices and networks you are allowed to observe.
