# Canary

Canary watches the cellular neighbourhood a phone can see, learns which cells belong in each place, and keeps a reviewable record when a scan does not fit.

It reports indicators. It does not confirm a device, and it does not name a party.

## What this console does

- Learns a separate baseline for each place, starting with the home lab, from sample or imported scans
- Offers a travel mode that starts a new place when a scan matches none of the learned places
- Scores each new scan against the active place
- Explains every finding in plain language
- Saves the full scan timeline in the browser, including clear scans
- Lets a finding be marked as travel, a new local tower, expected, or unexplained
- Shows how long a new cell stayed, whether it returned, and whether the same change repeated
- Exports a case file with the scans around a finding
- Accepts pasted JSON or a JSON import file
- Plays sample radio traces, because a browser cannot read a phone baseband
- Shows the live neighbourhood the way a cell monitor does: band, signal quality, a short signal history, and handover marks

A phone collector would feed the same snapshot format. The judgment stays in this console. Place matching uses the cells in the scan. It does not use phone location.

The home place is Julian’s home lab. Until real cell scans from that lab are imported, the console learns from sample traces. Those sample cell identities are demonstration data, not towers measured at the lab.

## Related work

These public repositories cover the rest of the same problem:

- [Canary for GrapheneOS](https://github.com/JulianBurns85/canary) reads the phone’s cell list, and Shannon logs on Pixel hardware.
- [CASTNET](https://github.com/JulianBurns85/CASTNET) collects reports from several nodes on a Raspberry Pi and shows them on a map.
- [CASTNET registry](https://github.com/JulianBurns85/castnet-registry) is a public list of cell identities. The watchlist can add those identities. A match is the registry’s claim, not a new confirmation. Each watchlist entry shows whether it was added by hand or from the registry.
- [Rayhunter threat analyzer](https://github.com/JulianBurns85/rayhunter-threat-analyzer) reviews Rayhunter captures after the fact.
- [Rayhunter](https://github.com/JulianBurns85/rayhunter) is a fork of the EFF hotspot detector that records those captures.

## Sample scenarios

1. **Home lab** — sample cells used to learn the home-lab baseline. The identities are demonstration data, not lab measurements
2. **Short walk** — a normal handover onto a known neighbour
3. **New strong cell** — an unfamiliar cell takes over, neighbours disappear, and a sample baseband note reports an identity request
4. **Sudden 2G downgrade** — the serving radio falls from LTE to an unfamiliar GSM cell
5. **Another neighbourhood** — sample cells from a different neighbourhood. Turn travel mode on to learn this as a second place

Learn the home lab from the sample trace before judging the other scenarios. With travel mode off, another neighbourhood is scored against the home lab.

## Import format

Paste JSON, or choose a `.json` file and then score the import.

```json
{
  "snapshots": [
    {
      "capturedAt": "2026-12-21T12:00:00+11:00",
      "cells": [
        {
          "rat": "LTE",
          "mcc": "505",
          "mnc": "01",
          "area": 4102,
          "cellId": 12034001,
          "pci": 101,
          "channel": 1300,
          "rsrp": -93,
          "rsrq": -10,
          "serving": true
        }
      ],
      "baseband": [
        {
          "kind": "identity-request",
          "detail": "Identity request while a serving cell was present."
        }
      ]
    }
  ]
}
```

`rat` is `NR`, `LTE`, `WCDMA`, or `GSM`. Baseband `kind` is `identity-request`, `cipher-downgrade`, `null-cipher`, or `note`.

## Run locally

```bash
npm install
npm run dev
```

```bash
npm test
npm run build
```

## Cell-monitor view

The live view follows the useful parts of a phone cell monitor such as NetMonster: the serving cell first, neighbours beside it, band and channel, signal quality, a short history of the serving signal, and a log of handovers. Tower maps and band locking need a phone and a location source, so this console leaves those out.

## Limits

Canary does not transmit, jam, or change a radio. A strong signal, a new cell, or an identity request can also happen for ordinary reasons. Treat a finding as a reason to look closer.

Use it only on devices and networks you are allowed to observe.
