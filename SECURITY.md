# Security Policy

Canary 4.0.x is a defensive Android phone app (`com.atomictech.canary`). It reads the cells this phone can already see and keeps a local record when a scan does not fit a learned place.

## Supported Versions

| Version | Supported |
| ------- | --------- |
| 4.0.x   | Yes       |
| < 4.0   | No        |

Only 4.0.x receives security updates. Older Canary releases, including 3.0.0, are unsupported.

## What this app does

- Reads NR, LTE, WCDMA, and GSM cell information on the device
- Learns place baselines from those cell reads
- Scores later scans against the learned places
- Keeps the scan timeline, findings, and a local watchlist on the phone
- Optionally reads Shannon baseband notes on Pixel hardware
- Optionally shows a status overlay on the incoming-call screen

Android location permission is requested only because the platform requires it to read the cell list. Place matching uses cells, not phone location.

## What this app does not do

- It does not store IMSI, IMEI, phone numbers, or GPS
- It does not transmit on an SDR or any other radio
- It does not program a SIM
- It does not include attack tooling, jamming, or radio countermeasures
- It does not confirm a device or name a party

A finding is a reason to look closer. Use Canary only on devices and networks you are allowed to observe.

## Reporting a Vulnerability

Report vulnerabilities privately through GitHub private vulnerability reporting and security advisories on this repository:

1. Open the repository on GitHub
2. Open **Security and quality**
3. Use **Report a vulnerability**, or draft a security advisory if you maintain the repository

Do not open a public issue for a suspected vulnerability. Include the affected 4.0.x version, the observed behaviour, and enough detail to reproduce the problem.

This project does not publish a security email address. Use the GitHub advisory path above.
