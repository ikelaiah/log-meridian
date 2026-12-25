# 🧭 Log Meridian

[![Latest release including prereleases](https://img.shields.io/github/v/release/ikelaiah/log-meridian?include_prereleases&sort=semver)](https://github.com/ikelaiah/log-meridian/releases)
[![MIT license](https://img.shields.io/badge/license-MIT-66ddd0)](LICENSE)
![TypeScript](https://img.shields.io/badge/TypeScript-3178c6?logo=typescript&logoColor=white)
[![Works offline](https://img.shields.io/badge/works-offline-66ddd0)](#open-your-own-logs-offline)

![Log Meridian — Many formats. Many clocks. One timeline.](docs/assets/log-meridian-banner.svg)

Log Meridian lets you search large log files in your browser, trace a transaction across systems and compare timestamps against the original records.

**[Open Log Meridian](https://ikelaiah.github.io/log-meridian/)** · [Download for offline use](https://github.com/ikelaiah/log-meridian/releases/tag/v1.0.0-rc.2) · [User guide](docs/USER-GUIDE.md)

The online viewer and the offline download have the same features. Both run in your browser without installation. For sensitive logs, use a [verified offline copy](#open-your-own-logs-offline).

## 🔎 Explore a sample investigation

Checkout returned HTTP 502. The ledger timestamp puts the lock timeout *after* that error. Which happened first?

1. Open [Log Meridian](https://ikelaiah.github.io/log-meridian/) and select **Try investigation**. It includes three fictional logs.
2. Choose **Inspect clock evidence**, then **Apply corrections**. The ledger clock was 12.4 seconds fast. The timeout now appears 160 ms before the HTTP 502.
3. Select **Lock timeout** to read the original record. Choose **Inspect in viewer** to follow the transaction across all three logs.

[![Six events in the corrected payment timeline alongside the original ledger record](docs/missing-payment.png)](https://ikelaiah.github.io/log-meridian/)

<a name="open-your-own-logs-offline"></a>

## 📂 Open your own logs offline

For sensitive logs, use a verified offline copy in a dedicated browser profile. GitHub Pages serves the online viewer. Use fictional data there. Review [how Log Meridian handles local data](SECURITY.md) before opening private files.

1. Download the standalone HTML or offline ZIP from the [release page](https://github.com/ikelaiah/log-meridian/releases/tag/v1.0.0-rc.2). Compare its SHA-256 with the matching entry in `log-meridian-1.0.0-rc.2-SHA256SUMS.txt`. On Windows, use `Get-FileHash .\Log-Meridian.html` for the standalone file.
2. Extract the ZIP if needed. Open [Log-Meridian.html](Log-Meridian.html) in Chrome or Edge. Check that **Local only** shows **Local file**.
3. Drop UTF-8 logs onto the viewer or press **Ctrl+O**. The first import replaces the examples. You can open up to 32 files.

## 🕵️ Investigate a failure

| Goal | What to do |
| --- | --- |
| Check a log’s format | Open **Parser** and compare **Fields** with **Raw**. Choose **Mixed lines** for interleaved single-line formats. |
| Find a request | Press **Ctrl+F** and enter an exact, case-sensitive ID. Use **F3** or **Shift+F3** to move between hits. |
| Filter records | After indexing, open **Search & analyze**. Choose `@Duration`, select `>=` and enter `1000` to find requests lasting at least one second. |
| Trace a transaction | Select a record and choose **Timeline → Trace selected**. After indexing, choose **Trace all files** to search beyond the visible windows. Check the matching fields and coverage before inferring a cause. |
| Compare timestamps | Check the time zone and date order for each source in **Timeline**. Use **Compare clocks** to inspect events that share an identifier. |

## 💾 Save your work or share evidence

Press **B** to bookmark a record and **N** to add a note.

- **Resume later.** After indexing, choose **Workspace → Save current**, name the investigation and select **Download JSON** or **Save in browser**. Keep the original logs unchanged. Use **Workspace → Restore** to link them again. Snapshots are unencrypted and can include notes and settings.
- **Share findings.** Press **R**, select the evidence and choose **Build preview**. Review the excerpts, notes and redactions before downloading HTML or Markdown.

## 📚 Learn more

- The [user guide](docs/USER-GUIDE.md) covers [search filters](docs/USER-GUIDE.md#search-and-analyze), [tracing limits](docs/USER-GUIDE.md#trace-all-files), [saved indexes](docs/USER-GUIDE.md#reuse-local-indexes) and [keyboard shortcuts](docs/USER-GUIDE.md#keyboard-shortcuts).
- The [parser guide](docs/PARSER-GUIDE.md) explains how to map fields and reuse profiles.
- See [how to run benchmarks](docs/BENCHMARKS.md), the [latest 10 GiB results](docs/BENCHMARKS.md#latest-results) and [earlier measurements](docs/BENCHMARK-HISTORY.md).
- [Contributing](CONTRIBUTING.md) explains how to build, test and package the viewer.
