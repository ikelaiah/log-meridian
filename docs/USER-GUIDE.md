# Log Meridian user guide

[Open Log Meridian](https://ikelaiah.github.io/log-meridian/) · [Open logs offline](../README.md#open-your-own-logs-offline) · [Parser profiles](PARSER-GUIDE.md) · [Security and local data](../SECURITY.md) · [Implementation notes](IMPLEMENTATION.md)

| Task | Sections |
| --- | --- |
| Get started | [Missing payment walkthrough](#the-missing-payment) · [Open files](#open-a-workspace) · [Keyboard shortcuts](#keyboard-shortcuts) |
| Check a format | [Server logs](#read-a-server-log) · [Unfamiliar files](#investigate-an-unfamiliar-file) |
| Search | [Filters](#search-and-analyze) · [UTC ordering](#order-entire-files-by-time) · [Analysis](#read-the-analysis) |
| Follow a transaction | [Reconstruct a transaction](#reconstruct-a-transaction) · [Trace all files](#trace-all-files) |
| Check timestamps | [Source clocks](#compare-source-clocks) · [Clock differences](#detect-clock-differences) |
| Keep and share evidence | [Reports](#prepare-an-investigation-report) · [Workspaces](#save-and-restore-an-investigation) · [Libraries](#browser-libraries) · [Indexes](#reuse-local-indexes) |
| Check compatibility | [Browser and hardware support](#browser-and-hardware-support) · [Known limitations](#known-limitations) |

## The missing payment

Select **Try investigation** above the search bar. With your own files open, the sample button is hidden. Open a separate copy of the app to keep your investigation intact.

1. Compare the recorded times. The gateway appears to start before the request, and the ledger timeout appears after the HTTP 502.
2. Read the clock corrections above the events. Choose **Inspect clock evidence** to see the five shared events that show Gateway is 4.8 seconds slow and Ledger is 12.4 seconds fast relative to Checkout.
3. Choose **Apply corrections** and select **Lock timeout**. The timeout now appears 160 ms before the HTTP 502. Read the original record to confirm the five-second wait and rollback. Switch to **Recorded** to compare.
4. Choose **Inspect in viewer** to jump to the selected record and apply your chosen time basis to Timeline. Your bookmarks and notes stay in place. Use **Timeline → Trace selected** to see how the gateway’s activity ID connects the timeout to checkout.

**Review investigation** remembers your selected event and time basis while the sample is open. Inspecting another event keeps any manual Timeline settings unless you explicitly choose a time basis again. **Reset investigation** returns to the checkout request and recorded times. Choose **Inspect in viewer** to apply the reset to Timeline.

**Trace start** identifies the original request even when you select another event. The walkthrough shows its time basis alongside Timeline’s current settings. The inspector shows recorded UTC and, when a shift is active, corrected UTC above the original record.

**Inspect in viewer** keeps the search text and completed results. If you change files during a **This source** search, or interrupt a running search, press **Find** to refresh the results.

On narrow screens, collapse the sample banner with the up arrow. The book button beside the filename brings it back. **Analyze** beside **Find** opens **Search & analyze**.

## Open a workspace

Before opening private logs, use a [verified offline copy](../README.md#open-your-own-logs-offline) in a dedicated browser profile. See [security and local data](../SECURITY.md).

Try searching the opening examples for `TX-88492`. Press **F3** to follow the ID from JSON Lines to CSV. On narrow screens the grid shows a compact summary. Select a row to read the original record below.

Drop your own logs onto the viewer or press **Ctrl+O**. The first import replaces the examples. Later imports add files, up to 32 in total. Keep the originals accessible and unchanged. Closing a file removes its bookmarks, so [save your workspace](#save-and-restore-an-investigation) first.

## Keyboard shortcuts

| Operation | Control |
| --- | --- |
| Open files | Ctrl+O or drop |
| Browse | Select a line, then use arrows, Page Up/Down, Home/End or the position slider |
| Jump to an indexed row | Ctrl+G, one-based line or record numbers |
| Literal search | Ctrl+F, choose scope, Enter |
| Next or previous hit | F3 or Shift+F3 |
| Stop a search | Esc or Cancel |
| Save or remove a bookmark | B, up to 500 per session |
| Add or edit a bookmark note | N |
| Prepare an investigation report | R |
| Save or restore a workspace | Ctrl+S or Cmd+S |
| Pause and resume indexing | Status bar controls |

## Read a server log

Open a file, choose **Parser** and compare the detection reason with a few raw records. For an interleaved file choose **Mixed lines** if the opening sample shows only one format. Select **Fields** to inspect `logFormat`. Use **Search & analyze** with `logFormat` equals `iis` and `sc-status` >= `500` to find failed IIS requests. Select a result to inspect the original evidence.

The [parser guide](PARSER-GUIDE.md#check-a-dedicated-parser) explains XML paths, changing W3C columns, web access layouts, Syslog fields and mixed timestamps. Existing version 1 profiles still work. Profiles using new format names need this build or later.

## Investigate an unfamiliar file

1. Select **Parser** beside the filename. Check the suggested format against several records. Choose **Raw lines** to see the original physical lines.
2. Pick a format below and choose **Preview settings**. For **Delimited**, set the delimiter (use `\t` for Tab) and check whether the first row is a header.
3. Assign roles to fields that the viewer missed. **Ignore** hides a field and excludes it from timestamp selection. If a field appears later in the file, select that record and reopen **Parser**.
4. Choose **Apply to source**. Compare **Fields** with **Raw**. If grouping changed, wait for indexing and open any bookmark shown as a byte position to find its record again.
5. Choose **Save in tab** for this session or use the [profile library](#browser-libraries). To transfer one profile, use **Export JSON**, then **Import JSON** on the other source. Review the preview before applying it. Only import trusted profiles up to 64 KiB.

| Parser | Behaviour |
| --- | --- |
| Text / key-value | Retains the message and extracts common severity words, leading timestamp text and key=value pairs |
| JSON Lines | One JSON value per line. Use dots and array subscripts for nested fields. |
| Multiline JSON | One document can span lines. A top-level array counts as one document. |
| Delimited | Handles doubled double quotes, LF/CRLF inside quoted cells, TSV, CSV and custom delimiters. A header remains visible and counts as one row |
| Stack traces | Groups common Java, Python and .NET continuations using indentation and exception markers |
| Record prefix | Starts a new record at a literal prefix, retaining any preamble |
| XML | Groups complete elements, including multiline siblings. Extracts attributes, element paths, named Data values and CDATA |
| IIS W3C | Uses the applicable #Fields layout, keeps missing placeholders as null and joins UTC date and time |
| Apache / Nginx access | Common and combined requests share a layout. Use this option when the server is unknown |
| Apache | Access and error logs, including module, process, client and error codes |
| Nginx | Access and error logs, including connection, request and upstream context |
| Syslog | Traditional headers and RFC 5424 v1 structured data. Yearless timestamps stay unplaced |
| Mixed lines | Classifies single-line events individually, includes JSONL, delimited and text records and chooses a timestamp per record |

## Search and analyze

Use **Find** for exact, case-sensitive text, including text beyond a long line’s preview. Use **Copy** to copy only the visible detail or excerpt. Choose the files to search and press **Enter**. Matches can overlap. Results are partial while progress is visible. Cancelling Find leaves indexing running.

After indexing, press **Ctrl+Shift+F** for **Search & analyze**. Choose one file or all sources. Leave filters blank for an overview or combine up to eight with **Match all** or **Match any**.

When a literal search finds no matches, choose **Search & analyze** to reuse the search scope and start a **contains** filter. If you already have filters, choose **Use search text** to add the text without replacing them. Filter values are limited to 1,024 characters. Review the filters before running the analysis.

| Goal | Field | Operator | Value |
| --- | --- | --- | --- |
| Find a transaction in raw records | Leave blank | contains | `TX-88492` |
| Match mapped severity across formats | `@Severity` | regex | `^(ERROR\|FATAL\|CRITICAL)$` |
| Find slow requests | `@Duration` | >= | `1000` |
| Inspect a nested property | `context.requestId` | equals | `R-42` |
| Find records without an identifier | `@Request ID` | missing | Leave blank |

- Choose a role such as `@Severity` to search across formats. Check **Parser** mappings if results look wrong. `@timestamp` is a literal field name.
- **Ignore case** applies to text values. Null counts as missing. **Excludes** requires a value and rejects a record if any value contains the text.
- Enter regex patterns without slashes. Try `(?s)timeout.*rollback` for a grouped record. Keep patterns within 256 characters. Lookahead and backreferences are unsupported.

Each result counts one record. Select it to open the original, or enter a result number and press **Enter**. Editing filters, cancelling or closing the dialog clears results. Bookmarks remain.

**Missing results?** Structured search skips recognized headers, XML wrappers, damaged records and records over 16 KiB. Check warnings and try **Find** on the original text.

Open **Manage queries & indexes** below **Run analysis**. Use **Save in tab** for up to 50 queries until reload. **Export query** and **Import query** transfer one filter set and its UTC range. Check for sensitive values before sharing. Check the source, parser and clock settings before running an imported query.

## Order entire files by time

1. Check the date order and time zone in **Timeline**. After indexing, choose **Order entire files**, or select **UTC across files** in **Search & analyze** for filtered results.
2. For more than 262,144 matches, enable **Allow temporary disk index** before running. This stores timestamps and record positions locally. If space or permission is unavailable, check for a file-order warning.
3. Run the analysis. Results use original UTC times without clock adjustments. Unresolved events appear last unless you set a UTC range, which excludes them.

The viewer requests cleanup when you close results, change filters or cancel. After an unexpected shutdown, reopen the same viewer in the same browser profile and choose **Search & analyze → Manage queries & indexes → Clear temporary indexes**. Close other viewer tabs if removal is blocked. If needed, use the browser’s site storage controls.

## Read the analysis

**Analysis** covers matching records. The time range includes the start and excludes the end. A UTC split puts events before the split in **Before** and later events, including the split itself, in **After**. Without a range, untimed events count toward **All** only.

| Finding | What to check |
| --- | --- |
| Activity spike | Select a bar for its count. Compare nearby intervals. |
| Errors | Check the Severity field. Without it, words like “error” in ordinary messages can cause false positives. |
| Latency | Check Duration units. Unitless numbers usually mean milliseconds. Look for an estimate label on percentiles. |
| Patterns and duplicates | Inspect examples. Similar messages can share a pattern. A partial-coverage warning means counts may be incomplete. |

**Export JSON** starts with aggregate statistics only. Turning off redaction can expose filter values, filenames and examples. See [how the figures are calculated](IMPLEMENTATION.md#analysis-calculations).

## Reconstruct a transaction

Select an event and choose **Timeline → Trace selected**. In the opening examples, start with the HTTP 502 at checkout. Its transaction ID leads to a payment row in the gateway CSV. The sample ledger profile maps `operation` to **Correlation ID** so you can follow the gateway’s activity ID to the timeout.

- **Verified ID** means the same identifier value and role. Check the source records before drawing conclusions about cause.
- **Inferred** can indicate a link through another record. Check the parent row, fields and values. Toggle **Include inferred** to see which events depend on these links.
- **Nearby**, session IDs and **Shared value** provide context. Set **Nearby** to zero to turn off time-based suggestions.

For one identifier, choose it under **Link by** and select **Scan files for key** after indexing. This stops at 10,000 matches and follows no additional IDs.

### Trace all files

1. Wait for all files to finish indexing. Reopen **Timeline** if a file was unavailable. Choose **Trace selected → Trace all files**. Leave **All identifiers** selected or pick one field to narrow the first link.
2. Expand **Coverage by source**. Check skipped records, excluded sources and warnings. Identifiers on more than 100 records are weak evidence and stop further tracing along that path.
3. Select an event to inspect the original row. Check **Unplaced** for events without reliable times. Press **B** to bookmark evidence.
4. Choose **End trace** to return to the timeline. Cancelling an unfinished trace keeps the original view.

A trace can follow up to four links and retain 10,000 candidates. Partial coverage means there may be more matches. A zero skip count does not prove every record was valid. See [trace coverage rules](IMPLEMENTATION.md#identifier-matching-and-trace-coverage).

## Compare source clocks

Open **Timeline** and select a source name to edit its settings. Each lane shows up to 1,000 rows, with a limit of 10,000 across all lanes. Check the row ranges, use the arrows to move through the file or choose **Refresh** as indexing advances. For a complete ordering, [order entire files by time](#order-entire-files-by-time).

1. Confirm the timestamp field. For split timestamps, select both date and time columns.
2. Check **Unplaced**. Choose day-first or month-first only when you know the convention. Confirm whether Unix times are in seconds or milliseconds.
3. For times without a zone, choose UTC, a zone such as `Australia/Sydney` or an offset such as `+05:30`. Explicit zones take precedence. For a repeated hour, choose the earlier or later occurrence. Skipped local times stay unplaced.
4. Compare a known shared event. Enter a signed adjustment in whole milliseconds and toggle **Apply clock adjustments**. Compare the adjusted and original UTC times. A constant adjustment cannot correct changing drift.

Select an event to open its original record. **Selected row** returns to the current selection. Save a workspace to keep clock settings across reloads. Applying a parser resets that source’s clock choices.

## Detect clock differences

Open **Timeline → Compare clocks**. Pick a reference source, a comparison source and an identifier role. Select either side of a match to check the original event. The comparison uses the loaded source windows and ignores manual adjustments.

A positive difference means the comparison clock reads later. Drift estimates require at least five distinct reference times spanning at least a minute. A shared ID can refer to different stages of a transaction. Check several events and another interval before applying a correction.

## Prepare an investigation report

1. Bookmark records with **B** and add notes with **N**. Finish indexing each file. Open any bookmark shown as a byte position to locate its record.
2. Press **R** or choose **Report**. Select bookmarks or the current record, then **Build preview**. Add a title and summary. Distinguish your interpretation from the recorded events.
3. Review **Original UTC**, **Adjusted UTC** and **Unresolved** times. Enable **Recorded times and clock details** to include the original values and clock settings.
4. Filenames, notes, clock details and excerpts start off. Check what you include, especially truncated excerpts. A note can repeat information you excluded elsewhere.
5. Under **Mask exact text**, enter up to 20 case-sensitive values, one per line, each up to 128 characters. Check the redacted preview, including the title and summary.
6. Choose **HTML** for an offline, printable report or **Markdown** for text. Download before closing the dialog, which discards the draft. Rebuild the preview after changing the selection.

## Save and restore an investigation

1. Open your logs and set up parsers and clocks. Press **N** to add a note and bookmark the record. **Remove note** keeps the bookmark.
2. After indexing, choose **Workspace → Save current** and enter a name. Notes are included by default and filenames are optional. Review both, then choose **Download JSON** or **Save in browser**. Save again after edits. There is no autosave.
3. To resume, select **Workspace → Restore**. Choose **Open workspace JSON** or **Show browser saves → Review**. You can leave notes out when restoring.
4. Choose **Link all logs** and select the unchanged original files in any order. If matches are ambiguous, use **Link** for each file. Choose **Restore workspace**. If verification fails or you cancel, your current session stays open.

**Keep the original logs.** The snapshot saves settings, positions, bookmarks and optional notes. It excludes log bodies and search results. You can save up to 500 bookmarks and 2,000 characters per note. Linking can miss changes between samples. Snapshots are unencrypted and may reveal sensitive information. Only open trusted files.

Browser saves may disappear if you move the viewer, clear site data or end private browsing. Keep a JSON copy for portability. Use **Show browser saves → Delete** or **Delete all browser saves** to remove browser copies. Downloaded files remain.

## Browser libraries

Use **Save in tab** for temporary settings. For reuse after a reload, save queries and profiles separately from workspaces.

1. Open **Search & analyze → Manage queries & indexes → Query library** or **Parser & field mapping → Profile library**.
2. Enter a name and choose **Save in browser**. Each browser library holds up to 50 queries or 32 profiles.
3. Choose **Load** and check the source and filters before running a query. For a profile, check the preview before **Apply to source**.
4. Use **Export library** to back up a collection and **Import library** to merge it. Each import can be up to 4 MiB. Review matching names before confirming. If another tab changed the library, reopen it and retry.
5. Use **Delete** or **Clear library** under **Workspace → Restore → Browser libraries**. This leaves workspaces, tab saves and downloaded files intact.

Browser libraries and exports are unencrypted. Review filter values, prefixes and mappings before sharing. If browser storage is blocked, use tab saves or individual JSON downloads.

## Reuse local indexes

1. After indexing, choose **Workspace → Save current**, name the investigation and check **Save reusable indexes in this browser**. Choose **Save in browser**. Select the option each time you save. Replacing a workspace with it unchecked removes the previous indexes after confirmation. Full verification reads each file in full.
2. On reopening, select **Workspace → Restore → Show browser saves**. Choose **Review** for a workspace marked **Saved with indexes**. Link the originals and check **Verify and reuse saved indexes**.
3. Restore and check how many indexes were reused. Missing or incompatible indexes are rebuilt. If file contents differ, find the original file. To rebuild deliberately, uncheck reuse before restoring.

**Fast checks for immutable logs only** can miss edits between samples and return incorrect results. Use full verification if files could change. Fast saves default to rebuilding on restore. A changed modification time blocks fast reuse. To switch to full verification, restore without reuse and save again.

Downloaded workspaces exclude indexes. Stored indexes can reveal information about the logs. If space is low, choose **Show browser saves → Clear indexes** for one workspace or **Clear all saved indexes**. This keeps the snapshots. Deleting a browser workspace also removes its indexes. Temporary time-ordering indexes have [separate cleanup controls](#order-entire-files-by-time).

## Browser and hardware support

The offline workflow was tested in Chrome and Edge on Windows. Other browsers, operating systems and mobile devices remain unverified. Large time-ordered searches may need extra browser storage. See [test environments](IMPLEMENTATION.md#browser-requirements).

## Known limitations

- The 10 GiB tests cover specific synthetic fixtures. Actual storage speed, record length, browser quotas, timestamp formats and query selectivity affect performance. Exhaustive analysis can take minutes.
- Use UTF-8 with LF or CRLF. Mixed lines classifies one physical line at a time. Choose the dedicated parser for a multiline source. Custom web templates, unknown XML containers and ambiguous text may require manual selection.
- Structured analysis skips damaged framing and records over 16 KiB. The viewer retains raw previews. Literal search can locate text beyond the preview.
- Timeline comparisons cover the displayed rows. Check [trace coverage](#trace-all-files) and analysis warnings before treating results as complete.
- Use a workspace to reopen an investigation, a report to share selected evidence and the analysis JSON export to share statistics.
