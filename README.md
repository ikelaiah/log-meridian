# Log Meridian

Many formats. Many clocks. One timeline.

**[Open the live demo preview](https://ikelaiah.github.io/log-meridian/)** · [Download v1.0.0-rc.2](https://github.com/ikelaiah/log-meridian/releases/tag/v1.0.0-rc.2) · [10 GiB benchmarks](#phase-15-measurements)

Log Meridian helps you investigate large logs in your browser. Follow a transaction across JSON, CSV and plain text, compare system clocks and inspect the original records behind each finding.

**Try the missing payment.** Checkout returned HTTP 502, but the ledger says the timeout happened later. [Open the demo](https://ikelaiah.github.io/log-meridian/) and select **Try investigation**. Choose **Inspect clock evidence**, then **Apply corrections**. Which event happened first? The demo includes three fictional logs, so you can explore it without installing anything or supplying a file.

**Before opening private logs**, select **Local only** in the header or **Review data handling** in the sidebar. Both the demo and the offline viewer explain processing, optional browser storage, exports and cleanup. The demo runs on GitHub Pages. For sensitive work, use a verified offline copy in a dedicated browser profile.

[![Try the missing payment investigation with six adjusted events and the original ledger record](docs/missing-payment.png)](https://ikelaiah.github.io/log-meridian/)

[Sample walkthrough](#the-missing-payment) · [Trace all files](#trace-all-files) · [Browser libraries](#browser-libraries) · [Reuse indexes](#reuse-local-indexes) · [Prepare a report](#prepare-an-investigation-report) · [Write a profile](docs/PARSER-GUIDE.md) · [Security](SECURITY.md) · [Contribute](CONTRIBUTING.md)

## Start an offline investigation

Download the standalone HTML or extract the offline ZIP from the [v1.0.0-rc.2 release](https://github.com/ikelaiah/log-meridian/releases/tag/v1.0.0-rc.2). Compare the SHA-256 of the downloaded file with the corresponding entry in `log-meridian-1.0.0-rc.2-SHA256SUMS.txt`. On Windows, run `Get-FileHash .\Log-Meridian.html` to check the viewer.

Open [Log-Meridian.html](Log-Meridian.html) in Chrome or Edge. Confirm the tab title shows **v1.0.0-rc.2** and **Local only** identifies a **Local file**. The standalone file includes its workers, libraries and license notices. No installation, local web server or internet connection is required. Open or drop files onto the viewer to replace the examples.

For static hosting, serve `Log-Meridian.html` as the site's index. The root `index.html` opens the LM-001 engineering lab.

Start with one record and use **Timeline → Trace selected → Trace all files** to follow identifiers into other systems. Review the field-by-field explanation and coverage before drawing conclusions.

Keep common searches and parser settings in **Query library** or **Profile library**. Choose what to save in this browser, export a collection as JSON or keep using temporary tab saves.

For investigations you revisit, choose **Workspace → Save reusable indexes in this browser → Save in browser**. Reopening still requires selecting the original logs. Full verification is the default. For immutable originals, **Fast checks** can skip most disk reads, with a risk of missing changes between samples.

Press **B** to bookmark evidence, **N** to add a note and **R** to prepare an offline HTML or Markdown report. Use **Workspace** to [save an investigation](#save-and-restore-an-investigation) as a JSON file or in this browser. Keep the original logs. Reopening a workspace requires selecting those files again.

### Read a server log

Open a file, choose **Parser** and compare the detection reason with a few raw records. For an interleaved file choose **Mixed lines** if the opening sample shows only one format. Select **Fields** to inspect `logFormat`. Use **Search & analyze** with `logFormat` equals `iis` and `sc-status` >= `500` to find failed IIS requests. Select a result to inspect the original evidence.

The [parser guide](docs/PARSER-GUIDE.md#check-a-dedicated-parser) explains XML paths, changing W3C columns, web access layouts, Syslog fields and mixed timestamps. Existing version 1 profiles still work. Profiles using new format names need this build or later.

### The missing payment

Select **Try investigation** above the search bar. With your own files open, the sample button is hidden. Open a separate copy of the app to keep your investigation intact.

1. Read the recorded UTC order. The gateway appears to start before the request, and the ledger timeout appears after the HTTP 502.
2. Open **Inspect clock evidence**. The fixture defines five simultaneous observations on each system, independent of the failed transaction. Checkout is the reference. Gateway is 4.800 seconds slow and Ledger is 12.400 seconds fast. A shared identifier in real logs does not guarantee simultaneity.
3. Choose **Apply corrections**, then select **Lock timeout**. The 5,000 ms wait and rollback come directly from the multiline record. The relationship to the checkout request is inferred through the gateway's activity ID. Switch to **Recorded** to see how clock alignment changes the sequence.
4. Choose **Inspect in viewer** to replace the opening examples and their bookmarks with these three files. The selected record, mappings and chosen corrections carry over. Try **Timeline → Trace selected**. The unrelated successful payment stays outside the six-event trace.

### Browser and hardware support

| Environment | Verification |
| --- | --- |
| Windows 10.0.26300, Chrome 159.0.8154.113 | Offline workflow, guided case, profile import, search, scratch cleanup and 10 GiB benchmark |
| Same Windows host, Edge 159.0.4402.78 | Offline workflow, guided case, profile import, search and scratch cleanup |
| Other browsers, operating systems and mobile devices | Unverified. Narrow layouts were exercised in desktop browsers |

The test machine used an Intel Core i7-11800H and 15.75 GiB RAM. Minimum requirements have yet to be established. The browser must allow local files, Blob workers and modern JavaScript including BigInt. Large UTC indexes also need sufficient IndexedDB quota. Keep the source files accessible and unchanged during an investigation. The single-file viewer uses session memory by default. See [security and local data](SECURITY.md) before handling confidential records.

### Known limitations

- The 10 GiB tests cover specific synthetic fixtures. Actual storage speed, record length, browser quotas, timestamp formats and query selectivity affect performance. Exhaustive analysis can take minutes.
- Use UTF-8 with LF or CRLF. Mixed lines classifies one physical line at a time. Choose the dedicated parser for a multiline source. Custom web templates, unknown XML containers and ambiguous text may require manual selection.
- Structured analysis skips damaged framing and records over 16 KiB. The viewer retains raw previews. Literal search can locate text beyond the preview.
- Interactive tracing and clock comparisons start with bounded windows. Whole-file tracing follows at most four identifier links and retains up to 10,000 candidates. Duplicate and pattern counts can be partial. Check the warnings before drawing conclusions.
- Workspace snapshots include the profiles applied to sources. Query and profile libraries have separate storage and exports. Aggregate analysis exports JSON. Selected evidence exports HTML or Markdown. The optional temporary index uses IndexedDB. OPFS acceleration is unavailable.

### Open a workspace

The initial workspace contains three fictional example files. Try searching for `TX-88492` and pressing F3 to follow it from plain text to CSV. Open files or drop them onto the window to replace the examples. Subsequent imports append sources up to a session maximum of 32. Closing a source removes its bookmarks. Closing all sources terminates the worker. Tab saves remain until forgotten or reloaded. Browser storage is opt-in for workspaces, libraries and temporary UTC indexes. Copy sends the visible detail or excerpt to the system clipboard.

### Prepare an investigation report

1. Bookmark records across logs with **B**. Use **N** to attach notes. To try it with the example files, open the viewer and press **R**.
2. Choose **Report** beside **Bookmarks** or press **R**. Check the records to include, then choose **Build preview**. Bookmarks are selected initially. You can also include the current record without bookmarking it. Finish indexing each source first. If a bookmark appears as a byte link after regrouping, open it to locate its record.
3. Add an optional title and investigator summary. The report lists evidence in source and record order. Describe your interpretation separately from observed events. Record numbers start at one. Byte positions start at zero. Grouped records include their physical line range.
4. Review the time evidence. **Original UTC** comes from the timeline parser. **Adjusted UTC** appears only when a configured correction is enabled and the timestamp resolves. For ambiguous or missing timestamps the report shows **Unresolved**. Enable **Recorded times and clock details** for the original value, field selection, clock settings and parser explanation.
5. Choose which values to disclose. Filenames, notes, clock details and log excerpts start off. UTC times, corrections and positions start on. Each excerpt starts at the beginning of the record and is limited to 2,048 UTF-16 code units. Longer previews are marked as truncated.
6. In **Mask exact text**, enter up to 20 case-sensitive literal values, one per line, each up to 128 characters. Check the redaction preview, including the title and summary. Review the actual fields you intend to share. Text in an included excerpt or note can repeat data you excluded elsewhere.
7. Switch between **HTML** and **Markdown** and download the displayed format. The HTML file opens independently offline and can be printed. Markdown displays imported data as indented code. Changing which records are selected clears the old preview and requires a rebuild. Closing the dialog discards the report draft.

A report is a readable extract. To reopen an investigation with its original files and settings, use a workspace. For aggregate statistics, use the JSON export in **Search & analyze**.

### Save and restore an investigation

1. Open your own logs. Adjust parsers, mappings and source clocks as needed. Press **B** to bookmark a record or **N** to add a note. Saving a note also adds a bookmark. **Remove note** keeps the bookmark. Removing an annotated bookmark asks for confirmation.
2. Once indexing finishes, choose **Workspace → Save current** and name the investigation. Filenames are off by default. Notes are on by default. Review both before choosing **Download JSON** or **Save in browser**. Save again to capture later changes. There is no autosave.
3. To resume, use **Workspace → Restore → Open workspace JSON** or **Show browser saves → Review**. Review the source list. Choose **Link all logs** in any order, or **Link** each source separately if samples are ambiguous. You can leave the notes out when restoring.
4. Choose **Restore workspace**. The viewer verifies and reuses any selected local indexes or rebuilds them, checks record counts and resolves bookmark byte offsets before replacing the open session. Cancelling or failing verification leaves the original session in place. During this step the previous index can coexist with the new one. Close unneeded sources first if memory is tight.

The snapshot keeps the active source, each source's selection and scroll position, applied parser profile, field mappings, clock choices and corrections, the clock adjustment toggle, and up to 500 bookmark positions across 32 sources. Each note can contain up to 2,000 characters. The version 1 JSON limit is 8 MiB. Viewport size can affect the restored scroll position. After a grouping change, a bookmark may appear as a byte position until opened or restored.

Snapshots are **unencrypted**. They exclude log bodies, handles, indexes, results and search history. Names, notes, profile settings, sizes, positions and sample digests may still reveal sensitive details. Ordinary linking samples selected ranges, so changes elsewhere can go undetected. The default index verification also checks every byte. Keep original files unchanged and use trusted snapshots. See [security and local data](SECURITY.md).

Browser saves depend on browser profile, storage policy and origin. Moving the HTML file, clearing site data or ending private browsing can make them unavailable. Keep a JSON download for portability. Use **Show browser saves → Delete** or **Delete all browser saves** to remove local snapshots. This leaves downloaded files and open logs alone.

### Browser libraries

**Save in tab** is temporary. Use a browser library to reuse settings after a reload. Opening a library accesses IndexedDB. Only an explicit save or confirmed import stores settings. The two libraries are independent of workspaces and temporary indexes.

1. In **Search & analyze**, configure the filters and UTC range and choose **Query library**. For parser settings, open **Parser & field mapping**, set the format and mappings and choose **Profile library**.
2. Enter a name and choose **Save in browser**. Confirm before replacing a matching name. Each browser library holds up to 50 queries or 32 profiles. Tab entries are separate. To persist an existing tab entry, select it in its editor first.
3. After reopening, choose **Load** in the corresponding library. Check filters and the selected source before running a query. Check the parser preview before choosing **Apply to source**. Loading alone never starts a scan or reindexes a file.
4. Use **Export library** for one collection and **Import library** to merge a backup of that kind. Review the counts and matching names before confirming. A cancelled or invalid import leaves all entries intact. If another tab changes a library, reopen it before retrying. Existing single-item JSON files still use **Import query** or the parser's **Import JSON** control.
5. Use **Delete** for one entry or **Clear library** for the whole collection. You can also manage either library under **Workspace → Restore → Browser libraries** without opening the original logs. Removal leaves the current editor, tab saves, workspaces, other library and downloads intact.

Version 1 library JSON contains `version`, `kind` (`queries` or `profiles`) and an `entries` array of name/value pairs. Each import is limited to 4 MiB. Unknown versions, invalid settings, duplicate names within a file and batches exceeding the combined limit are rejected. Profile entries retain their own version check. Regex and numeric predicates are checked at execution by the query worker.

**Privacy.** Browser saves and exported JSON are unencrypted. Queries retain filter values, match options and UTC boundaries. Profiles retain parser settings, literal prefixes and explicit mappings. Neither library copies source files, results, notes, file handles or indexes. Settings themselves can contain sensitive data. Use a trusted device, check exports before sharing and keep backups if browser data may be cleared. If IndexedDB is unavailable, use tab saves and individual JSON files.

### Reuse local indexes

1. Finish indexing your own logs. Choose **Workspace → Save current**, enter a name and check **Save reusable indexes in this browser**. This checkbox starts off each time the dialog opens. Choose **Save in browser**. By default an additional read of each source records a fingerprint of the entire file. You can cancel while it runs. The final storage transaction replaces the snapshot and indexes together.
2. After reloading the viewer, choose **Workspace → Restore → Show browser saves**. Choose **Review** for a workspace marked **Saved with indexes**. Review the stored size, link the original files and leave **Verify and reuse saved indexes** checked. Restore verifies the original bytes in bounded chunks. It recreates sampled field information and any changing IIS column layouts from the files.
3. Check how many indexes were reused. Missing, incompatible or corrupt cache entries trigger ordinary indexing for those sources. If a valid cache shows different file content, the viewer stops before replacing the open session. Use the original file. To deliberately rebuild all sources with the usual sample, row-count and bookmark checks, uncheck reuse.

**Fast checks for immutable logs only** is a separate opt-in at save time. It checks modification time and up to 64 evenly spaced 64 KiB windows, including both ends. Files up to 4 MiB are sampled in full. The viewer also checks bookmark samples and reads saved IIS header locations to reconstruct column names. When reviewing a fast save, explicitly check **Verify and reuse saved indexes** to use it. The default for this kind of save is to rebuild. A different modification time blocks fast reuse even if a copy is identical.

Fast checks can miss edits between samples with a preserved timestamp. Stale positions or search filters could then produce incorrect results. Choose full verification for evidence that could change. To switch a fast session to full verification, restore without reuse before saving again.

**Storage and cleanup.** Reusable indexes live in IndexedDB with the browser save. Downloaded JSON is still version 1 and contains no indexes. Block summaries can disclose information about the original content. Check [security and local data](SECURITY.md) before enabling storage. On a quota error, clear unneeded indexes or save without them. Local saves may be evicted by the browser.

Use **Show browser saves → Clear indexes** on one save, or **Clear all saved indexes**. Both leave the workspace snapshots, open logs and downloaded files intact. Deleting a browser workspace also removes its indexes. Replacing a workspace with the option off removes its old indexes after confirmation. Temporary UTC sorting indexes have separate controls.

### Search and analyze

Use **Find** for immediate case-sensitive literal search, including long lines. After indexing, choose **Search & analyze** or press Ctrl+Shift+F to work with logical records. Leave the filters blank for an overview. Select one file or all sources and combine up to eight conditions with **Match all** or **Match any**.

| Goal | Field | Operator | Value |
| --- | --- | --- | --- |
| Find a transaction in raw records | Leave blank | contains | `TX-88492` |
| Match mapped severity across formats | `@Severity` | regex | `^(ERROR\|FATAL\|CRITICAL)$` |
| Find slow requests | `@Duration` | >= | `1000` |
| Inspect a nested property | `context.requestId` | equals | `R-42` |
| Find records without an identifier | `@Request ID` | missing | Leave blank |

- Type an exact field name or use a role suggestion beginning with @. Role filters honor explicit **Parser** mappings first, followed by discovery and aliases. `@timestamp` remains a literal field name. Ignore case applies to text values. Contains, equals and regex accept any matching non-null value. Excludes requires at least one value and rejects the row if any contains the supplied text. Null counts as absent. Numeric comparisons require finite numbers. Use **@Duration** for numeric comparisons in milliseconds across unit formats.
- Regex uses bundled RE2JS 2.13.0 with no surrounding slashes. For instance `(?s)timeout.*rollback` can span a grouped record. Backreferences and lookahead are unsupported. Patterns are capped at 256 characters, 24 capture groups and 1,024 compiled instructions. Invalid patterns fail before scanning. No user pattern runs through the native JavaScript RegExp engine.
- The separate query worker streams up to 4 MiB per read. A case-sensitive literal in Match all can skip impossible rows before parsing. Escaped JSON and numeric representations receive additional checks. With dedicated server, XML and mixed parsers, only raw text literals can skip parsing. Decoded and derived fields may have different spellings on disk. The scan excludes recognized headers and XML wrappers, framing errors and records over 16 KiB. Parsing warnings suppress structured values. Original record text remains searchable for successfully framed rows within the limit. Counts represent records, regardless of the number of occurrences.
- During scanning the first match appears in file order. After the scan, navigate in pages of 40 or type a one-based result number and press Enter. In file order the worker retains up to 32,768 sparse result checkpoints and replays a bounded number of matches from the nearest checkpoint for later pages. The physical bytes between sparse hits may be large. Select any result or group example to return to the original source. Cancelling, editing a filter or closing the dialog terminates the query worker and releases results. Indexes and bookmarks stay available.
- **Save in tab** retains up to 50 named filter sets until forgotten or reloaded. Saving under the same name replaces it. **Export query** stores the filter values and UTC boundaries in a version 1 JSON file. Review sensitive values before sharing. **Import query** accepts up to 64 KiB, validates the fields and waits for you to run it. Source selection, parser mappings and clock settings are separate.

### Order entire files by time

After indexing, choose **Timeline → Order entire files** to start with all sources and empty filters. Alternatively select **UTC across files** in **Search & analyze** to order a filtered result. Run the analysis. The final list uses original UTC down to nanoseconds with ties broken by source order and original row. Unresolved records follow the timed records in source order. A UTC range excludes them. Review date and zone choices in Timeline first. Clock corrections, inferred ranges, drift detection and transitive tracing stay in the interactive windows.

Up to 262,144 matches can be ordered in memory. For more, check **Allow temporary disk index** before running. The estimate assumes every row matches. Larger queries write 32 bytes per match plus browser overhead to a temporary IndexedDB database associated with this origin. This includes timestamps, source numbers, row numbers, byte offsets and lengths. These positions can be sensitive. No original messages, file names or filter values are stored. File order never requires this index. If permission is off, storage creation or writing fails, or more than 1,024 runs are needed, the scan retains its analysis and shows a file-order warning.

The worker sorts runs of 262,144 positions, waits for writes between chunks and keeps one lower bound for each block of 512 positions. A jump loads the blocks that can intersect the requested ranks and reads short previews from the source files. The directory grows with the number of blocks, up to 524,288 blocks. There is no second full-size merge file. Keep the original files available while browsing.

Closing results, changing filters or cancelling requests deletion. If the tab or browser stops unexpectedly, reopen the same app in the same browser profile and use **Clear temporary indexes**. This requests removal of Log Meridian time indexes on that origin. Open indexes can block deletion until other tabs close. Browser storage restrictions can prevent cleanup. In that case use the browser's site storage controls.

### Read the analysis

**Analysis** summarizes only matching records. Start times are inclusive and end times exclusive. Times use the original normalized UTC values to millisecond precision, using the Timeline date order, timezone and repeated-hour choices. Clock adjustments are excluded. An optional UTC split assigns earlier events to Before and all remaining timed records to After. Without a range, unplaced events count toward All only.

- Frequency bars start at one second and double in width as needed to fit at most 96 UTC buckets. Select a bar for its count. A spike is at least three times the median occupied bucket, with five or more occupied buckets.
- Error counts use the first Severity value, recognizing error, err, fatal, critical, severe and panic. If severity is unavailable, a text heuristic looks for whole words such as error or fatal and can give false positives.
- Latency uses the first Duration value. Values can carry ns, us, µs, ms or s. Unitless numbers normally mean milliseconds. Field suffixes `_ns`, `_us` and `_seconds` override that default. Nearest-rank percentiles use exact frequencies while a period contains at most 16,384 distinct durations. Beyond that the report marks the estimate and uses a deterministic reservoir of 16,384 observations maintained from the first value.
- Error clusters and singleton patterns use the first 512 characters of Message or record text. They normalize common leading dates, numbers, long hexadecimal identifiers and whitespace, then group by the first 180 characters. Treat unusual patterns as leads. Different events can share a signature.
- Duplicates require identical decoded record text across the selected sources, excluding the final line ending. Each group table tracks up to 2,048 distinct keys. Duplicate keys also share a budget of 1,048,576 UTF-16 code units. Existing groups continue counting after a limit, with a partial-coverage warning. The report lists up to 20 examples per section.
- **Export JSON** defaults to aggregate-only reporting. It omits filter values, source names, message samples and example locations. Counts, UTC buckets, numeric source identifiers and timing statistics remain. Turning off redaction adds filters, file names and grouped examples, which may contain private data.

### Reconstruct a transaction

Select a record in the viewer, then open **Timeline → Trace selected**. Try the initial checkout timeout. Its transaction ID matches the payment reference in the CSV. The payment also carries an activity ID that leads to the JSON ledger. Map the ledger's `operation` to **Correlation ID** in Parser to include its timeout. Choose **Unplaced** for events without confirmed UTC times. Select any result to inspect the original and press B to bookmark it.

- **Verified ID** means the same case-sensitive parsed value under the same transaction, request or correlation role. An alias or explicit mapping assigns each role. Equality alone cannot establish causation or guarantee that IDs are unique across systems.
- **Inferred** includes paths through intermediate identifiers. The explanation shows the parent source and row, field names, mapping origins and value. The first breadth-first path wins. Exploration stops after four ID edges. Keys occurring over 100 times in a window are treated as weak evidence and stop expansion. Conflicting transaction IDs on the seed or adjacent records block links.
- Session IDs and manually mapped **Shared value** fields supply context only. Use this role on both sides of a vendor-specific join. **Nearby ± ms** adds candidates from other sources around the selected instant. Zero disables proximity. The clock adjustment switch affects proximity. Neither context nor proximity expands a trace further.
- **Include inferred** controls the window view. The span runs from the earliest to latest visible timed event in the trace before filtering by source. It need not equal transaction latency. Review the individual observations before drawing conclusions.

For a single-key lookup after indexing, select one key under **Link by** and choose **Scan files for key** to search beyond the displayed windows. This separate pass checks field equality across parsed files. It does not follow additional IDs, apply proximity or suppress conflicts with other keys. It stops at 10,000 matching records. Cancel between reads or choose **End trace** to return to the windows. Select a distant result to start another investigation there.

The worker reads up to 4 MiB at a time with a bounded overlap and reuses logical record framing. A byte prefilter skips impossible candidates when safe. Matching requires parsed evidence, so message substrings alone cannot join records. Raw mode, clipped or flagged records, empty and placeholder values and conflicting repeated text fields cannot supply keys. Each row retains at most eight eligible fields of up to 160 UTF-16 code units each. Values compare as text, so numeric 42 can match the string 42. The scan skip count covers encountered oversize records and rejected candidates, not all malformed records.

#### Trace all files

1. Select an event with a mapped identifier and open **Timeline → Trace selected**. The first view uses the loaded windows. Once all sources finish indexing, choose **Trace all files**. Leave **Link by** at **All identifiers**, or select one field to constrain the first link. A source that was unavailable when the timeline opened requires reopening the timeline.
2. Follow the progress for each pass. The worker searches all parsed sources for the current identifiers together. It revisits earlier files when a later event supplies another identifier. An exact first match can lead to an inferred second link, such as a transaction ID in checkout connecting to a request ID in payments and then to the same request in a ledger. The worker can make up to four passes. Cancel to discard the in-progress trace and keep the window view.
3. Read the evidence under each event. It includes the matching role, value, field names, alias or manual mapping, parent file and original row. A transaction ID established on a path remains a constraint through records lacking that field. **Include inferred** changes visibility. Clock adjustments change ordering. **Nearby** applies only to windows. Session and shared values on the starting record can supply context but cannot extend a path.
4. Expand **Coverage by source** to check pass counts, exclusions, skipped visits and linked rows before display filters. Select an event to open its original row, including an **Unplaced** event. **End trace** restores the timeline windows.

**Coverage limits.** An identifier on more than 100 distinct records is weak evidence. Its matches are inferred and stop there. Headers are excluded. The coverage summary identifies raw or unavailable sources. The trace retains at most 10,000 distinct candidates including the starting row and conflicting candidates. If another candidate is found, the scan stops and reports partial coverage. A match from the interrupted pass is inferred and cannot recruit further records. A four-link warning means another identifier was present at that boundary. A skip counts an encountered oversized, framing-damaged or flagged candidate visit, so a record can count more than once. A zero skip count does not certify every source record.

**How the viewer skips work.** On line-based sources of at least 8 MiB, the existing block summaries can rule out regions that cannot contain any requested identifier. Both exact key scans and whole-file traces check the parsed field role and complete value on surviving candidates. A message containing the same characters does not establish a link. Progress includes regions ruled out by the summaries.

On **Mixed lines**, the shortcut applies to at most eight distinct simple ASCII IDs per pass using built-in mappings. The viewer keeps blocks where JSON Unicode escapes, XML numeric references, comments, processing instructions, CDATA or nested markup could hide the value. Short, numeric or non-ASCII IDs, custom mixed mappings and grouped records can require a full read. An older saved mixed index still opens. Rebuild it once to enable skipping on mixed logs.

The filter budget stays at 16 MiB per source plus bounded metadata. A fresh mixed index adds one flag per eligible block, up to 4,096 blocks. Oversized rows and any tail beyond the directory stay in the scan. The viewer stores no list of transaction values in the index.

### Detect clock differences

Open **Timeline → Compare clocks**, select a reference and comparison source, then choose an identifier role. The comparison uses the source windows independently of the trace and ignores manual clock adjustments. Only distinct one-to-one key matches with usable UTC timestamps and no conflicting transaction IDs qualify. Click either side of an observation to check the original event.

The median difference is comparison time minus reference time. Positive values indicate a later reading. At least five distinct reference times over at least 60 seconds are needed for a drift estimate. The Theil–Sen estimate uses pairwise slopes from up to 96 evenly spaced observations in chronological order. Residuals are measured against a median intercept using all pairs. A possible drift requires at least 1 ms of fitted change and at least six times the median absolute residual. A rising offset produces positive parts per million (ppm).

Treat this as an investigation aid. Reused IDs outside the window, clock steps, coarse timestamps, changing queue delays and different stages of a transaction can mislead the estimate. Check shared events and repeat on another interval. No clocks or source data are changed.

### Compare source clocks

Open **Timeline**. Each lane shows a source, its covered row range, and counts of events without a reliable instant. Select a source name to edit settings. **Selected row** jumps to the current record in either list. Select an event to return to its original row, then press B to bookmark it.

1. Review the timestamp field. Auto uses one explicit Timestamp mapping or a unique suggestion scoring at least 50. Multiple candidates require a choice. Choose both date and time columns for split records. Use Parser to map fields outside the opening sample.
2. Check **Unplaced**. Ambiguous day/month dates show both interpretations. Select day first or month first only when the convention is known. Year-first dates remain year-first. A date without a time stays unplaced. Ten and thirteen digit Unix values suggest seconds and milliseconds respectively. Override the units for other lengths.
3. Supply an IANA name such as `Australia/Sydney`, UTC or a numeric offset such as `+05:30` for zone-less times. Explicit offsets and named zones in a timestamp take precedence. Repeated hours require an earlier or later choice unless the record includes a resolving offset. Skipped local times stay unplaced. Zone rules come from the browser through the bundled Temporal polyfill. Calendar timestamps support up to nine fractional digits.
4. Compare a shared event in two sources. Enter a signed whole-millisecond adjustment for one source, then toggle **Apply clock adjustments** to compare order. The adjusted entry also shows its original UTC and recorded value. A constant correction cannot model changing drift. Source settings last until a parser is applied, the source is closed or the tab is reloaded. They are separate from version 1 parser exports.
5. Try the examples with UTC for checkout and day-first UTC for payments. Compare `AC-991` across payments and ledger. A two-millisecond difference alone cannot distinguish clock skew from processing delay.

Bars show 24 equal time intervals on a common UTC axis, scaled to the busiest interval in each lane. Select a bar to browse that source starting at the interval. Equal instants retain source and record order. Missing times between two nondecreasing observed neighbors can show a conditional inferred range. They stay outside the sorted list. Raw mode, clipped records and parser warnings keep their evidence without assigning an instant.

The worker reads windows on demand from the existing sparse index. The timeline starts in the window containing each source's selected row, up to 1,000 rows per source and 10,000 total. Source arrows move by a window. Enter an exact start row in source settings or use **Refresh** after indexing advances. Sorting and missing-time ranges cover only these windows. Unseen rows can precede, follow or fall between displayed events. Recognized headers and XML wrappers are excluded.

### Investigate an unfamiliar file

1. Open a source and select **Parser** beside its filename. Review the suggested format and sample evidence. Use **Raw lines** at any time to recover the original physical view.
2. For vendor exports choose **Delimited**, specify one ASCII delimiter (use `\t` for Tab), and confirm whether the first row is a header. For application-specific multiline entries, **Record prefix** starts records at a literal, case-sensitive prefix. **Preview settings** reruns discovery on the opening sample.
3. Choose a role next to a field to override discovery. **Ignore** hides the value in Fields and excludes it from timestamp selection. **Apply to source** updates the mapping or rebuilds that source when framing changes. Bookmarks in regrouped files become byte links. Select one after indexing to relocate it.
4. Switch between **Fields** and **Raw** to compare the interpretation with the original text. Grouped rows show physical line ranges and zero-based byte offsets. A search inside a continuation selects its parent record. Field names first encountered beyond the sample can be mapped by selecting the record and reopening Parser.
5. **Save in tab** stores a named configuration for this session. **Profile library** can retain it in the browser. **Export JSON** downloads a version 1 profile. On a different source choose **Import JSON**, inspect the preview, then apply. Profiles contain the name, format, delimiter, header switch, prefix and explicit field mappings. They exclude sampled values and automatically inferred mappings. Review the literal prefix, name and field names before sharing. Imported profiles must be declarative, at most 64 KiB and contain only supported properties.

| Parser | Behaviour |
| --- | --- |
| Text / key-value | Retains the message and extracts common severity words, leading timestamp text and key=value pairs |
| JSON Lines | Uses the original newline index. Parses visible records on demand. Nested paths use dots and array subscripts |
| Multiline JSON | Balances brackets outside strings across lines. A top-level array is one document |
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

Discovery considers up to 128 opening records within 64 KiB, including a header. It reports populated counts, observed types, distinct values and compatible patterns. An alias contributes 35 points or a pattern-only suggestion starts at 12. The remaining score uses up to 40 for compatible values (18 for name-only roles), 10 for coverage, 5 for consistent types and 10 for sample size. Fewer than three populated examples cap the score at 64. Contradictory patterns cap it at 39. Numeric timestamp suggestions without a supporting name cap at 49. These are heuristics, not probabilities. A field discovered late can still be shown without an inferred role.

The parser handles UTF-8 with LF and CRLF. Replacement characters may appear for invalid bytes. A source uses one framing policy. Check ambiguous formats manually. Parsed previews are limited to 16 KiB per record, 64 fields and 12 nesting levels. Oversized records retain a raw preview and a diagnostic. For runaway groups the scanner recovers at a physical line boundary after 1 MiB or 4,096 lines. Diagnostics on viewed records and warnings in the opening sample are not a full-file validation count. Timestamps remain original strings or numbers. Timeline interpretations are separate from the parser output.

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

The list is virtualised. It shows a short prefix of each line and the detail pane shows up to 16 KiB. A hit beyond that limit opens an excerpt starting at the matching byte. Very long lines may slow neighbouring seeks. Search is case-sensitive, includes overlaps and never crosses sources. Find visits the selected files in order and skips indexed blocks that cannot contain the literal. Results are partial while the percentage is visible. Search resumes indexing and extends it as needed. The worker stores counters for matching blocks, up to 131,072 blocks, and reads the relevant block again for navigation. Changing the query or source set clears the result list. Cancelling a search leaves background indexing available.

### Build and verify

Use Node 22+ and npm. Run `npm ci`, then `npm run build` to check both TypeScript targets and bundle the offline HTML. esbuild is used only at build time. To serve on a static host, publish the standalone HTML as the site's index. The host must allow the bundled inline script and Blob workers.

Published measurements live in `benchmarks/results/`. New benchmark runs write to `benchmarks/local/` by default and replace the previous local report of the same name. Set `LM_REPORT` for benchmarks or `LM_REPLAY` for replay scripts to choose a different output file.

- `npm test` builds and runs engine, paging, parser, time, correlation, scan, query, ordering, workspace, index reuse, report and analysis tests.
- `npm run bench:performance` measures JSONL at 100 MiB, 1 GiB, 5 GiB and 10 GiB. Add `-- --mixed` for mixed records or `-- --quick` for 100 MiB only. Allow 13 GiB free for a full run. Choose a fresh `LM_REPORT` path for each run. See [Contributing](CONTRIBUTING.md#verification-and-packaging) to compare builds on the same files.
- `npm run bench:mixed` checks mixed log parsing, row and byte navigation, format filters, durations and result navigation at 100 MiB and 10 GiB. Set `LM_REPORT` to a fresh filename. Use `-- --quick` for 100 MiB only or `-- --intermediate` for 1 GiB and 5 GiB.
- `npm run bench:release` checks 100 MiB and 10 GiB JSONL indexing, lookup and selective search, plus 100 MiB regex and unfiltered analysis. Set `LM_REPORT` to a new path before running. Allow at least 13 GiB free or use `-- --quick` for 100 MiB only.
- `npm run bench:whole-trace` runs a two-link investigation across three files at each size. Add `-- --mixed` for mixed logs. Large mixed files can take several minutes per pass. Use a fresh `LM_REPORT` path and allow at least 13 GiB free.
- `npm run bench:indexes` saves indexes, reloads, verifies the source, restores an annotated bookmark and repeats both searches at all four sizes. Add `-- --mixed` for interleaved logs or `-- --quick` for 100 MiB. Add `--sampled` after the argument separator to measure fast checks. Use a fresh `LM_REPORT` path. Allow at least 13 GiB free and enable IndexedDB for this test.
- `npm run bench:report` measures three-record previews and verifies both downloads at all four sizes. Use `-- --mixed` for interleaved logs or `-- --quick` for 100 MiB. Use a fresh `LM_REPORT` path and allow 13 GiB free for the full run.
- `npm run bench:workspace` repeats the JSONL performance ladder and saves, links and restores at 100 MiB and 10 GiB. Use `npm run build` then `node benchmarks/structured-bench.mjs --mixed --io --ladder --workspace` for mixed logs. Set `LM_REPORT` separately for each run. Allow 13 GiB free. Append `--quick` to the Node command for the 100 MiB check.
- `npm run bench:scale` checks broad regex, unfiltered analysis, three filters and source jumps at 100 MiB and 10 GiB. Allow 13 GiB free. `npm run bench:order` indexes 100 MiB, 1 GiB, 5 GiB and 10 GiB, orders the largest file, checks result positions and verifies index removal. Allow at least 15 GiB free and a browser profile that allows IndexedDB. Both commands accept `-- --quick` for 100 MiB. Leave `LM_FIXTURES` unset for automatic fixture creation and cleanup.
- After building, run `node benchmarks/timestamp-bench.mjs` to compare query evaluation and full timeline interpretation on distinct synthetic UTC timestamps. Add `--browser` to run three offline browser passes. Set `LM_BASELINE` to an earlier standalone HTML file to compare builds and `LM_REPORT` to a new output path.
- `npm run bench:analysis` measures the offline analysis workflow with 100 MiB and 10 GiB JSONL files. Use `-- --quick` for just 100 MiB. Allow 13 GiB free for the full run.
- `npm run bench:trace` adds partner files, transaction reconstruction and exact scans to the 100 MiB and 10 GiB timeline benchmark. Use `-- --quick` for the smaller run. After building, `node benchmarks/correlation-bench.mjs` measures labelled synthetic chains and noisy drift cases.
- `npm run bench:time` measures JSONL indexing, seeks and timeline windows using 100 MiB and 10 GiB synthetic files. Use `-- --quick` for only the small file. Allow at least 13 GiB of free space for the full run.
- `npm run test:viewer` exercises the standalone file in installed Chrome, including reload, relinking, cancellation, annotations, privacy controls and browser storage failures. Set `LM_BROWSER=msedge` for Edge.
- `npm run bench:structured` generates 100 MiB and 10 GiB JSONL files and a 1 GiB multiline CSV. Allow at least 14 GiB free. Use `-- --quick` for a smaller run or `-- --csv-only` for three 1 GiB CSV passes. Leave `LM_FIXTURES` unset to generate and remove temporary data.
- `npm run bench:viewer -- --quick` measures a 100 MiB fixture and repeated close/reopen cycles. Omit `--quick` for a further 10 GiB run.
- To reuse fixtures for the independent replay, run `node --input-type=module -e "import {generate} from './benchmarks/fixture.mjs'; import {writeFile,mkdir} from 'node:fs/promises'; await mkdir('fixtures'); for(const n of [100,10240]){const f=await generate('fixtures',n);await writeFile(f.path+'.json',JSON.stringify(f))}"`. Set `LM_FIXTURES` to that directory for the viewer benchmark. Run `node benchmarks/viewer-replay.mjs fixtures/10240.log` to repeat the chunk experiment and viewer ladder. These explicitly retained fixtures consume over 10 GiB until removed.

### Phase 15 measurements

The [archived Phase 14 viewer](benchmarks/results/phase15-baseline.json) and [current viewer](benchmarks/results/phase15-mixed.json) opened the same 10 GiB mixed file in separate offline Chrome sessions on Windows. A [second run](benchmarks/results/phase15-repeat.json) repeated the full 10 GiB mixed test, then a [second Phase 14 run](benchmarks/results/phase15-control.json) repeated indexing, jumps and searches on the same file. The file contains 41,943,040 lines interleaving XML, IIS, access logs, Nginx errors, Syslog, JSONL and text. The [JSONL run](benchmarks/results/phase15-jsonl.json) used the same deterministic generator as [Phase 14](benchmarks/results/phase14-jsonl.json). Each 1 and 5 GiB input was a file-backed prefix of its 10 GiB source.

#### Transaction tracing after indexing

Each investigation started in a checkout log. A CSV record linked its transaction ID to a request ID near the end of the large file. The harness verified two passes, three linked rows in three sources, one inferred link, its parent and key, and navigation to the original destination row. Trace time runs from **Trace all files** until results appeared. Requested bytes count source slices across both passes and all files. They exclude reads of in-memory summaries and can differ from physical disk traffic.

| Input | Trace | Requested | Trace peak | Destination row |
| --- | ---: | ---: | ---: | ---: |
| Phase 14 mixed 10 GiB | 523.03 s | 20,480.00 MiB | 677 MiB | 41,943,037 |
| Mixed 100 MiB | 127.8 ms | 3.94 MiB | 433 MiB | 409,597 |
| Mixed 1 GiB | 153.4 ms | 3.94 MiB | 392 MiB | 4,194,301 |
| Mixed 5 GiB | 146.9 ms | 3.94 MiB | 389 MiB | 20,971,517 |
| Mixed 10 GiB | 1.56 s | 83.94 MiB | 519 MiB | 41,943,037 |
| Mixed repeat 10 GiB | 1.60 s | 83.94 MiB | 471 MiB | 41,943,037 |
| JSONL 100 MiB | 102.0 ms | 3.94 MiB | — | 409,597 |
| JSONL 1 GiB | 142.5 ms | 7.94 MiB | 359 MiB | 4,194,301 |
| JSONL 5 GiB | 213.6 ms | 19.94 MiB | 381 MiB | 20,971,517 |
| JSONL 10 GiB | 1.32 s | 183.94 MiB | 427 MiB | 41,943,037 |

On the same 10 GiB mixed file, trace time fell from 523.03 s to 1.56 s and 1.60 s. Source requests fell from 20 GiB plus 386 bytes to 83.94 MiB in each run, a 99.59% reduction. All three runs reached row 41,943,037. The earlier [Phase 14 mixed benchmark](benchmarks/results/phase14-mixed.json) took 380.88 s. The difference between those two Phase 14 timings illustrates why requested bytes matter alongside wall time.

#### Viewing, indexing and search

Search returned 1,536 mixed rows or 83 JSONL rows. Find located the last ID. Jump tests checked byte offsets, parsed fields and identifiers at random positions and boundaries. Peaks are sampled private memory for the Chrome process group. Brief peaks can fall between samples. A dash means no sample was captured during that operation.

| Input | First view | Index | MiB/s | Index peak | Jump p95 | Search | Find |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Phase 14 mixed 10 GiB | 108.8 ms | 104.64 s | 97.9 | 346 MiB | 31.5 ms | 3.24 s | 416.9 ms |
| Mixed 100 MiB | 109.2 ms | 1.34 s | 74.4 | 327 MiB | 31.3 ms | 0.24 s | 92.9 ms |
| Mixed 1 GiB | 99.7 ms | 15.77 s | 64.9 | 465 MiB | 31.3 ms | 0.22 s | 87.0 ms |
| Mixed 5 GiB | 73.2 ms | 62.59 s | 81.8 | 409 MiB | 64.4 ms | 0.41 s | 84.6 ms |
| Mixed 10 GiB | 99.8 ms | 133.09 s | 76.9 | 621 MiB | 47.6 ms | 3.43 s | 496.3 ms |
| Mixed repeat 10 GiB | 123.8 ms | 136.94 s | 74.8 | 446 MiB | 47.9 ms | 4.32 s | 531.5 ms |
| JSONL 100 MiB | 739.9 ms | 1.93 s | 51.7 | 481 MiB | 31.1 ms | 0.24 s | 100.3 ms |
| JSONL 1 GiB | 82.1 ms | 10.71 s | 95.6 | 433 MiB | 31.3 ms | 0.55 s | 119.6 ms |
| JSONL 5 GiB | 96.0 ms | 51.41 s | 99.6 | 411 MiB | 31.5 ms | 0.91 s | 170.3 ms |
| JSONL 10 GiB | 85.4 ms | 102.04 s | 100.4 | 407 MiB | 31.3 ms | 10.48 s | 1060.1 ms |

The faster trace has an indexing cost. Indexing the 10 GiB mixed file took 133.09 and 136.94 s. Phase 14 took 104.64 s before them and 123.30 s on the subsequent control run (83.0 MiB/s, 466 MiB peak, 31.5 ms jump p95, 3.32 s search). The repeat at 74.8 MiB/s fell just below the 75 MiB/s target. For this case, adding initial indexing and the trace gives 134.65 and 138.54 s, compared with 627.67 s on the Phase 14 replay. These sums exclude the time spent navigating and setting up the investigation.

The 10 GiB JSONL trace took 1.32 s, compared with 0.93 and 1.28 s in Phase 14. The selective search was slower at 10.48 s versus 6.33 and 8.23 s. All JSONL trace and search source byte counts matched Phase 14. The first view of the 100 MiB JSONL file also took longer than the larger inputs. Neither timing comparison isolates a cause.

The two size series checked 568 jumps in total. Across all eight cases, the trace summaries, coverage, destination rows, search counts and aggregate statistics matched the Phase 14 reports. Tests compare indexed and unindexed matching, including escaped and split IDs, custom mappings, saturated filters, damaged records and older indexes.

These synthetic transactions use selective identifiers. Common values, dense filters, unusual encodings and manual mappings can still require up to four full reads. The runs did not control disk caching, background load or browser scheduling. To repeat the comparison, see [verification and packaging](CONTRIBUTING.md#verification-and-packaging).

### Phase 14 measurements

The [first JSONL run](benchmarks/results/phase14-jsonl.json), [JSONL repeat](benchmarks/results/phase14-repeat.json) and [mixed run](benchmarks/results/phase14-mixed.json) used offline Chrome on Windows. Each run checked 284 random and boundary jumps with parsed field, ID and byte offset assertions. The 1 and 5 GiB inputs were file-backed prefixes. Each 10 GiB source contained 41,943,040 lines. The mixed file interleaved XML, IIS, web access, Nginx errors, Syslog, JSONL and text.

#### Initial viewing and search

Peak is the sampled private memory of the Chrome process group during indexing. The selective search returned 83 matches on JSONL and 1,536 on mixed records. Find located the last ID.

| Input | First view | Index | MiB/s | Index peak | Jump p95 | Search | Find |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| JSONL 100 MiB | 86.8 ms | 0.66 s | 151.9 | 312 MiB | 31.5 ms | 0.20 s | 92.8 ms |
| JSONL 1 GiB | 70.8 ms | 42.71 s | 24.0 | 444 MiB | 46.0 ms | 1.52 s | 94.1 ms |
| JSONL 5 GiB | 104.0 ms | 78.04 s | 65.6 | 500 MiB | 31.5 ms | 0.93 s | 173.1 ms |
| JSONL 10 GiB | 71.8 ms | 90.38 s | 113.3 | 618 MiB | 31.6 ms | 6.33 s | 810.4 ms |
| Repeat 100 MiB | 111.2 ms | 1.32 s | 75.9 | 332 MiB | 31.4 ms | 0.26 s | 83.7 ms |
| Repeat 1 GiB | 73.2 ms | 14.40 s | 71.1 | 458 MiB | 31.4 ms | 0.53 s | 122.2 ms |
| Repeat 5 GiB | 84.0 ms | 43.50 s | 117.7 | 448 MiB | 31.6 ms | 0.70 s | 164.8 ms |
| Repeat 10 GiB | 74.3 ms | 119.47 s | 85.7 | 577 MiB | 41.7 ms | 8.23 s | 1084.0 ms |
| Mixed 100 MiB | 154.6 ms | 1.33 s | 75.1 | 328 MiB | 31.0 ms | 0.27 s | 104.8 ms |
| Mixed 1 GiB | 149.4 ms | 15.99 s | 64.0 | 417 MiB | 31.4 ms | 0.30 s | 94.6 ms |
| Mixed 5 GiB | 100.2 ms | 60.06 s | 85.2 | 503 MiB | 31.6 ms | 0.42 s | 109.3 ms |
| Mixed 10 GiB | 108.6 ms | 110.58 s | 92.6 | 423 MiB | 47.7 ms | 2.90 s | 404.8 ms |

#### Two-link trace across three sources

The harness returned the large source to its first row, opened a small checkout log and a CSV bridge, then started the trace from the checkout transaction. The initial windows contained only the first two linked events. The first pass located the CSV transaction and the second followed its request ID back to the large source. The harness required exactly three linked rows across three sources with one inferred link, checked the parent and key in its explanation and navigated to the original record with three rows remaining after the target.

Trace time starts at **Trace all files** after indexing and opening the timeline. It ends when the worker results are displayed, before navigating to the distant source row. Requested bytes count worker File slices across all sources and both passes. Block summaries in memory are excluded. Actual disk traffic depends on caching. Peak sampling can miss brief operations. A dash means no sample was captured for that phase.

| Input | Trace | Requested | Trace peak | Destination row |
| --- | ---: | ---: | ---: | ---: |
| JSONL 100 MiB | 85.2 ms | 3.94 MiB | 424 MiB | 409,597 |
| JSONL 1 GiB | 116.9 ms | 7.94 MiB | 368 MiB | 4,194,301 |
| JSONL 5 GiB | 193.0 ms | 19.94 MiB | 393 MiB | 20,971,517 |
| JSONL 10 GiB | 932.6 ms | 183.94 MiB | 448 MiB | 41,943,037 |
| Repeat 100 MiB | 86.2 ms | 3.94 MiB | — | 409,597 |
| Repeat 1 GiB | 143.6 ms | 7.94 MiB | 410 MiB | 4,194,301 |
| Repeat 5 GiB | 184.6 ms | 19.94 MiB | 376 MiB | 20,971,517 |
| Repeat 10 GiB | 1.28 s | 183.94 MiB | 424 MiB | 41,943,037 |
| Mixed 100 MiB | 3.59 s | 200.00 MiB | 543 MiB | 409,597 |
| Mixed 1 GiB | 34.02 s | 2048.00 MiB | 538 MiB | 4,194,301 |
| Mixed 5 GiB | 196.75 s | 10240.00 MiB | 706 MiB | 20,971,517 |
| Mixed 10 GiB | 380.88 s | 20480.00 MiB | 539 MiB | 41,943,037 |

The [Phase 13 replay](benchmarks/results/phase14-baseline.json) ran first on identical JSONL files. At 10 GiB, it indexed in 94.27 s with a 489 MiB sampled peak, 41.2 ms jump p95 and a 6.66 s selective search. The two Phase 14 runs indexed in 90.38 and 119.47 s with 618 and 577 MiB peaks. Jump p95 was 31.6 and 41.7 ms. The initial 1 and 5 GiB index times of 42.71 and 78.04 s dropped to 14.40 and 43.50 s on repeat, compared with 11.52 and 43.87 s in the replay. The 1 GiB case remained below the 75 MiB/s target. The source byte counts for both JSONL searches were identical across the three runs.

The 10 GiB JSONL traces took 0.93 and 1.28 s after indexing. The block directory ruled out most file regions and the worker requested 183.94 MiB in each run. The mixed parser can decode or derive values that block summaries do not capture. Both passes read the entire mixed source. The 10 GiB mixed trace took 380.88 s (6 min 21 s) with 20 GiB of source reads plus 386 bytes from the two smaller files. Its sampled peak was 539 MiB. The 5 GiB mixed trace had the highest sampled peak at 706 MiB. The 10 GiB mixed file indexed in 110.58 s at 92.6 MiB/s, with 47.7 ms jump p95. The mixed benchmark used independently generated files and has no same-file Phase 13 replay.

These synthetic IDs were selective. More common values, different mappings and multiple identifiers per pass can require substantially more work. A trace may need up to four full reads of the parsed sources. File caching, disk contention and browser load were uncontrolled.

### Phase 13 measurements

The [JSONL run](benchmarks/results/phase13-jsonl.json) and [mixed-format run](benchmarks/results/phase13-mixed.json) used the offline viewer in Chrome on Windows. Each used a 100 MiB file and a 10 GiB file. Each 10 GiB file contained 41,943,040 lines. The intermediate sizes used file-backed prefixes. The mixed file interleaves XML, IIS, web access, Nginx errors, Syslog, JSONL and text. The harness verified 284 random and boundary jumps per format, checking IDs, parsed fields and byte offsets. It also checked a literal Find for the last ID.

#### Viewing and running saved queries

After opening and indexing a file, the harness saved three filters to the browser library, reset the editor, loaded the saved query and ran it. Each JSONL query returned 83 matches and each mixed query returned 1,536. The benchmark checked the aggregate statistics and opened a result on the second page. The search timer starts at **Run analysis**. Peak is sampled Chrome process group private memory during indexing.

| Input | First view | Index | MiB/s | Index peak | Jump p95 | Search | Find |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| JSONL 100 MiB | 109.2 ms | 1.78 s | 56.0 | 333 MiB | 31.5 ms | 0.19 s | 83.0 ms |
| JSONL 1 GiB | 72.2 ms | 15.73 s | 65.1 | 454 MiB | 31.5 ms | 0.43 s | 89.4 ms |
| JSONL 5 GiB | 71.8 ms | 50.92 s | 100.6 | 415 MiB | 31.5 ms | 0.88 s | 154.2 ms |
| JSONL 10 GiB | 75.8 ms | 95.41 s | 107.3 | 601 MiB | 31.7 ms | 6.71 s | 768.9 ms |
| Mixed 100 MiB | 151.7 ms | 1.31 s | 76.4 | 323 MiB | 31.1 ms | 0.24 s | 84.5 ms |
| Mixed 1 GiB | 104.1 ms | 12.91 s | 79.3 | 385 MiB | 31.3 ms | 0.29 s | 148.0 ms |
| Mixed 5 GiB | 88.3 ms | 56.84 s | 90.1 | 386 MiB | 45.5 ms | 0.49 s | 119.9 ms |
| Mixed 10 GiB | 89.0 ms | 195.79 s | 52.3 | 413 MiB | 47.4 ms | 4.05 s | 546.0 ms |

#### Library operations

The harness saved the active parser profile, changed the draft to raw lines and restored its original format from the library. The parser preview was already open. No profile was applied to the source. Saving and loading include opening the library and browser automation. Each library accumulated one entry per size. The **Bytes** column counts source slices requested by the viewer worker during the four library operations. Opening a parser editor separately reads up to 64 KiB. **Timer p95** is the excess delay of a 20 ms main-thread timer during the selective query.

| Input | Query save | Query load | Profile save | Profile load | Bytes | Timer p95 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| JSONL 100 MiB | 136.0 ms | 117.3 ms | 159.7 ms | 123.6 ms | 0 | 0.8 ms |
| JSONL 1 GiB | 187.8 ms | 114.3 ms | 160.7 ms | 118.7 ms | 0 | 1.6 ms |
| JSONL 5 GiB | 148.6 ms | 119.4 ms | 161.3 ms | 117.7 ms | 0 | 1.2 ms |
| JSONL 10 GiB | 127.0 ms | 101.5 ms | 160.8 ms | 118.9 ms | 0 | 1.1 ms |
| Mixed 100 MiB | 175.6 ms | 118.3 ms | 176.6 ms | 151.4 ms | 0 | 1.9 ms |
| Mixed 1 GiB | 146.2 ms | 117.2 ms | 143.7 ms | 138.8 ms | 0 | 1.1 ms |
| Mixed 5 GiB | 140.0 ms | 110.5 ms | 175.0 ms | 126.8 ms | 0 | 1.0 ms |
| Mixed 10 GiB | 148.5 ms | 119.5 ms | 177.1 ms | 155.2 ms | 0 | 1.2 ms |

The checksum-verified [Phase 12 replay](benchmarks/results/phase13-baseline.json) ran first on the same JSONL files. At 10 GiB the replay indexed in 133.55 s, with 570 MiB peak, 42.7 ms jump p95 and 7.40 s selective search. Phase 13 indexed in 95.41 s, with 601 MiB peak, 31.7 ms jump p95 and 6.71 s search. Other sizes varied in the opposite direction. At 1 GiB, indexing took 15.73 s versus 11.23 s in the replay. At 5 GiB it took 50.92 s versus 43.99 s. Both viewers requested the same source byte counts for the searches at all four sizes. The indexing and search workers are unchanged. These comparisons do not establish a general speed improvement.

The first mixed 10 GiB run took 195.79 s, below the 75 MiB/s target at 52.3 MiB/s. A separate [Phase 12 replay](benchmarks/results/phase13-mixed-baseline.json) and [Phase 13 repeat](benchmarks/results/phase13-mixed-repeat.json) ran sequentially on one newly generated mixed file. Indexing took 139.91 s and 129.89 s respectively (73.2 and 78.8 MiB/s), with 452 and 461 MiB sampled peaks. Jump p95 was 47.4 and 45.1 ms. The selective query took 5.43 and 3.87 s, each requesting 373,227,520 source bytes. Find requested 92,209,162 bytes in each run. The repeat cleared the target, but throughput varied substantially. The embedded viewer and query worker scripts were byte-identical across builds. Running second may have benefited Phase 13.

Browser load, file caching and disk contention were uncontrolled. Memory sampling at 250 ms intervals can miss brief peaks. Treat individual timings as observations on synthetic files. The library tests also checked persistence across a page reload, import conflicts, invalid versions and cleanup in offline Chrome and Edge.

### Phase 12 measurements

The [JSONL fast-check benchmark](benchmarks/results/phase12-fast.json) and [mixed benchmark](benchmarks/results/phase12-mixed.json) ran in offline Chrome on Windows. Each used a 100 MiB file and a 10 GiB file. Each 10 GiB file had 41,943,040 lines. The 1 and 5 GiB cases used file-backed prefixes. The harness verified 284 random and boundary jumps per format, including row IDs, parsed fields and byte offsets. It also verified the selective query and a literal Find for the last ID.

#### Initial viewing and search

Index peak is sampled Chrome process group private memory during indexing. Search is the selective compound query. JSONL returned 83 matches and the mixed query returned 1,536. They use different predicates.

| Input | First view | Index | MiB/s | Index peak | Jump p95 | Search | Find |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| JSONL 100 MiB | 179.8 ms | 1.34 s | 74.6 | 329 MiB | 45.8 ms | 0.31 s | 121.3 ms |
| JSONL 1 GiB | 120.0 ms | 12.78 s | 80.1 | 433 MiB | 46.1 ms | 0.54 s | 149.8 ms |
| JSONL 5 GiB | 105.2 ms | 59.23 s | 86.4 | 434 MiB | 47.1 ms | 0.96 s | 191.6 ms |
| JSONL 10 GiB | 153.1 ms | 102.06 s | 100.3 | 595 MiB | 31.5 ms | 6.90 s | 807.9 ms |
| Mixed 100 MiB | 222.0 ms | 2.89 s | 34.6 | 578 MiB | 42.9 ms | 0.20 s | 84.6 ms |
| Mixed 1 GiB | 86.7 ms | 15.02 s | 68.2 | 460 MiB | 31.3 ms | 0.22 s | 85.4 ms |
| Mixed 5 GiB | 72.7 ms | 65.88 s | 77.7 | 433 MiB | 31.5 ms | 0.44 s | 97.2 ms |
| Mixed 10 GiB | 84.3 ms | 157.83 s | 64.9 | 430 MiB | 47.2 ms | 4.42 s | 422.1 ms |

#### Fast checks for immutable logs

The harness annotated the last record and saved a named browser workspace with fast indexes. It then reloaded the HTML to discard the live worker, enabled reuse, selected the same logs and checked the restored ID, annotation and reuse status. Both search operations ran again. The harness checked the expected results and identical source slice byte counts for each search before and after reuse, then deleted the test save.

| Input | Cache | Save | Link | Reopen | Reopen peak | Search | Find |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| JSONL 100 MiB | 0.13 MiB | 0.22 s | 36.7 ms | 0.27 s | 405 MiB | 0.32 s | 136.3 ms |
| JSONL 1 GiB | 1.27 MiB | 0.19 s | 43.9 ms | 0.24 s | 383 MiB | 0.71 s | 143.2 ms |
| JSONL 5 GiB | 6.34 MiB | 0.19 s | 26.1 ms | 0.24 s | 403 MiB | 0.67 s | 283.2 ms |
| JSONL 10 GiB | 11.42 MiB | 0.18 s | 27.5 ms | 0.20 s | 419 MiB | 3.94 s | 769.2 ms |
| Mixed 100 MiB | 0.13 MiB | 0.13 s | 27.4 ms | 0.19 s | 426 MiB | 0.18 s | 72.6 ms |
| Mixed 1 GiB | 1.27 MiB | 0.13 s | 27.7 ms | 0.18 s | — | 0.22 s | 74.8 ms |
| Mixed 5 GiB | 6.34 MiB | 0.18 s | 27.5 ms | 0.21 s | 386 MiB | 0.28 s | 81.8 ms |
| Mixed 10 GiB | 11.42 MiB | 0.18 s | 27.0 ms | 0.22 s | 411 MiB | 1.82 s | 467.2 ms |

Cache is the serialized index payload, excluding the workspace JSON and browser storage overhead. Save includes fingerprinting and the browser transaction. Link includes automated file selection and sample checks. Reopen measures from clicking **Restore workspace** through verification, bookmark checks and display of the selected record. It excludes the manual time to find files. The viewer reads up to 4 MiB of source samples per file, plus field detection, IIS headers, bookmarks and display data. Edits outside samples with unchanged timestamps can invalidate results.

#### Full verification

The [full verification run](benchmarks/results/phase12-jsonl.json) used the same JSONL files before fast checks were added. Full verification fingerprints every byte on both save and reopen. Both modes retain the same search filters. IndexedDB write timing was added after this run.

| JSONL | Initial index | Save | Reopen | Search after reuse | Find after reuse |
| --- | ---: | ---: | ---: | ---: | ---: |
| 100 MiB | 0.67 s | 0.48 s | 0.50 s | 0.19 s | 72.8 ms |
| 1 GiB | 11.36 s | 4.17 s | 4.43 s | 0.42 s | 87.4 ms |
| 5 GiB | 50.32 s | 130.12 s | 59.60 s | 1.04 s | 167.5 ms |
| 10 GiB | 114.70 s | 108.68 s | 137.35 s | 8.04 s | 968.9 ms |

The [Phase 11 viewer replay](benchmarks/results/phase12-baseline.json) rebuilt the same 10 GiB JSONL investigation in 108.78 s after linking. The full check took 137.35 s on its first run. Saving a full index added 108.68 s, so this run had no break-even point. The [5 GiB repeat](benchmarks/results/phase12-repeat.json) indexed in 91.76 s, saved in 60.00 s and reopened in 55.00 s. In that repeat, only 21.7 ms of the save elapsed from the browser write status to confirmation. The first 5 GiB save was much slower. The measurements do not isolate the cause.

For a trusted immutable 10 GiB JSONL file, fast checks saved and reopened in 0.38 s combined after indexing, excluding file selection. In this workload the first reopen covered the extra cost of saving. The worker requested 4,390,656 source bytes through restoring the selected row, versus 10,737,614,592 with full verification. These counts measure requested slices. Physical disk traffic can differ. Fresh indexing took 102.06 s, compared with 108.46 s in the Phase 11 replay. Jump p95 was 31.5 ms versus 46.8 ms and initial selective search was 6.90 s versus 8.10 s. Search timing is sensitive to which pages are already in memory.

The first 10 GiB mixed pass took 157.83 s to index, below the 75 MiB/s target at 64.9 MiB/s. Phase 11 had previously taken 100.63 s on a separately generated file. To investigate, the [Phase 11 replay](benchmarks/results/phase12-mixed-baseline.json) and [Phase 12 repeat](benchmarks/results/phase12-mixed-repeat.json) ran sequentially on the same new 10 GiB mixed file. They indexed in 136.73 s and 104.65 s respectively, with jump p95 of 34.6 ms and 31.7 ms. The selective query took 2.79 s and 2.80 s. Both requested 373,227,520 source bytes. The repeat reopened with fast checks in 0.21 s. The initial slowdown did not recur in this comparison. Running second may have benefited the new build.

The workload uses synthetic 256-byte records. Cache sizes depend on line lengths, record grouping and source count. File caching, browser load and storage contention were uncontrolled. Memory sampling can miss short peaks. A dash in the peak column means no sample fell within that operation. The 100 MiB JSONL run overlapped a separate short browser test. Repeated measurements can vary substantially.

### Phase 11 measurements

The offline Chrome benchmark selected three records near the beginning, middle and end of each synthetic file. It checked that the default preview excluded message IDs and the note. It then enabled notes and excerpts, masked a literal and verified all three IDs, exact byte offsets, the masked note and absence of the original sensitive value in both downloads. Changing those settings and exporting required no further source reads. All runs used the existing sparse index.

The 1 GiB and 5 GiB inputs were file-backed prefixes. Each 10 GiB file contained 41,943,040 physical lines. Timing includes browser automation. **Preview** is the initial viewer display. **Report** runs from clicking Build preview until export is enabled, after choosing the records. **Read** counts source slice bytes requested by the worker during preview. Index throughput is in MiB/s. Peak is sampled Chrome process group private memory during indexing. The benchmark validates 284 jumps per workload including the requested ID, byte offset and parsed field.

#### JSON Lines

[Full JSONL measurements](benchmarks/results/report-jsonl.json)

| Size | Preview | Index | MiB/s | Peak | Jump p95 | Search | Find | Report | Read |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 100 MiB | 82.6 ms | 0.67 s | 148.8 | 334 MiB | 31.4 ms | 0.28 s | 102 ms | 77.1 ms | 96 KiB |
| 1 GiB | 81.3 ms | 11.23 s | 91.2 | 447 MiB | 31.2 ms | 0.57 s | 124 ms | 67.3 ms | 96 KiB |
| 5 GiB | 81.4 ms | 52.54 s | 97.4 | 427 MiB | 31.1 ms | 0.80 s | 176 ms | 68.5 ms | 96 KiB |
| 10 GiB | 83.8 ms | 102.91 s | 99.5 | 585 MiB | 31.4 ms | 6.38 s | 834 ms | 72.0 ms | 192 KiB |

The [Phase 10 replay](benchmarks/results/report-baseline.json) ran first on the same two disk files using the archived viewer checked against its SHA-256 manifest. At 10 GiB the original build indexed in 101.08 s and peaked at 577 MiB, compared with 102.91 s and 585 MiB for Phase 11. Jump p95 was 31.4 ms in both. The selective query returned 83 matches in 8.32 s and 6.38 s respectively. At 5 GiB, Phase 11 took 52.54 s to index compared with 44.68 s in the replay. These individual timings show variability across runs. They do not establish a general speed change.

#### Interleaved formats

[Full mixed-format measurements](benchmarks/results/report-mixed.json)

| Size | Preview | Index | MiB/s | Peak | Jump p95 | Search | Find | Report | Read |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 100 MiB | 110.0 ms | 1.05 s | 95.7 | 346 MiB | 31.7 ms | 0.18 s | 74 ms | 60.2 ms | 96 KiB |
| 1 GiB | 88.8 ms | 10.42 s | 98.3 | 452 MiB | 31.7 ms | 0.22 s | 69 ms | 71.8 ms | 96 KiB |
| 5 GiB | 72.5 ms | 47.22 s | 108.4 | 410 MiB | 31.7 ms | 0.34 s | 75 ms | 71.2 ms | 96 KiB |
| 10 GiB | 76.3 ms | 100.63 s | 101.8 | 416 MiB | 31.6 ms | 2.83 s | 400 ms | 71.0 ms | 192 KiB |

The mixed fixture interleaves XML, IIS, Apache/Nginx access, Nginx errors, Syslog, JSONL and text. Its selective query returned 1,536 matches. The [historical Phase 10 repeat](benchmarks/results/workspace-mixed-repeat.json) indexed 10 GiB in 111.65 s with 34.6 ms jump p95 and a 2.87 s search. That run used separately generated files. In Phase 11 the slowest 10 GiB jumps were 37.3 ms for mixed and 47.2 ms for JSONL. One 1 GiB mixed jump took 347.3 ms. At 10 GiB, main-thread timer delay p95 during the selective query was 1.1 ms for both formats.

#### Export cost and limitations

| 10 GiB workload | Preview | HTML export | HTML bytes | Markdown export | Markdown bytes |
| --- | ---: | ---: | ---: | ---: | ---: |
| JSONL | 72.0 ms | 293.3 ms | 2,687 | 168.5 ms | 1,543 |
| Mixed | 71.0 ms | 252.8 ms | 2,736 | 155.0 ms | 1,546 |

Each 10 GiB report requested 192 KiB from the source. The sparse index used a wider checkpoint interval than at the smaller sizes. Download timings include browser handling through completion. The 100 MiB JSONL Markdown download took 1,041.7 ms, the slowest export observed. Full timings are in the linked JSON files.

The benchmark uses padded 256-byte records and three selected positions. Read volume depends on source size, checkpoint spacing, grouping, record length and the selected records. Grouped formats may replay a larger window. Browser download overhead, file caching and machine load vary. Sampling can miss memory spikes. Full-record analysis and the cost of initial indexing are separate from producing the report.

### Phase 10 measurements

The [JSONL run](benchmarks/results/workspace-jsonl.json) and the [mixed run](benchmarks/results/workspace-mixed.json) used the Phase 9 synthetic workloads in offline Chrome on Windows. The 1 and 5 GiB inputs were file-backed prefixes of each 10 GiB file. Each full file held 41,943,040 physical lines. The harness verified the byte offset, identifier and parsed field for 284 jumps per workload, including positions around 2 and 4 GiB. Jump times include a rendering frame. Search uses the selective compound query for each format. Find looks for the last ID. These are separate from broad scans. The workloads use different predicates.

#### JSON Lines

| Size | Preview | Index | Jump p95 | Slowest jump | Search | Find | Index peak |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 100 MiB | 115.4 ms | 0.84 s | 34.0 ms | 507.7 ms | 0.23 s | 86 ms | 308 MiB |
| 1 GiB | 76.6 ms | 10.38 s | 34.5 ms | 481.8 ms | 0.56 s | 119 ms | 434 MiB |
| 5 GiB | 72.6 ms | 50.40 s | 35.0 ms | 510.5 ms | 0.68 s | 174 ms | 395 MiB |
| 10 GiB | 73.4 ms | 104.73 s | 34.6 ms | 485.0 ms | 7.67 s | 950 ms | 597 MiB |

The [Phase 9 replay](benchmarks/results/workspace-baseline.json) used the archived viewer verified against its checksum and the same JSONL files after the Phase 10 run. At 10 GiB it indexed in 108.67 s, recorded a jump p95 of 34.6 ms and took 6.51 s for the same 83 matches. Phase 10 indexed 3.94 s sooner with the same jump p95. The selective search took 1.16 s longer. Both builds requested 771.94 MiB for this search, ran the same bundled query worker and peaked near 600 MiB during indexing. The replay’s slowest jump at 10 GiB was 50.7 ms, versus 485 ms in Phase 10. Both showed occasional delays near half a second at smaller sizes. The cause of these differences remains unresolved. The historical Phase 9 timings below were measured in a separate session.

#### Mixed formats

| Size | Preview | Index | Jump p95 | Slowest jump | Search | Find | Index peak |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 100 MiB | 140.6 ms | 1.31 s | 41.8 ms | 522.8 ms | 0.23 s | 103 ms | 330 MiB |
| 1 GiB | 92.3 ms | 19.23 s | 34.3 ms | 44.3 ms | 0.27 s | 92 ms | 549 MiB |
| 5 GiB | 97.2 ms | 60.10 s | 34.4 ms | 496.5 ms | 0.38 s | 93 ms | 411 MiB |
| 10 GiB | 96.0 ms | 134.64 s | 50.6 ms | 494.4 ms | 3.82 s | 473 ms | 413 MiB |

The 10 GiB mixed search returned 1,536 matches and requested 355.94 MiB in all three runs. Two of the first run’s 74 jumps took over 400 ms. Four exceeded 50 ms. The median was 33.3 ms. For comparison, the [Phase 9 replay](benchmarks/results/workspace-baseline-mixed.json) and [Phase 10 repeat](benchmarks/results/workspace-mixed-repeat.json) used the same files and sequence without the workspace round trip at 100 MiB.

| 10 GiB mixed, in run order | Index | Jump p95 | Slowest jump | Search | Index peak |
| --- | ---: | ---: | ---: | ---: | ---: |
| Phase 10 with workspace checks | 134.64 s | 50.6 ms | 494.4 ms | 3.82 s | 413 MiB |
| Phase 9 replay | 111.84 s | 34.6 ms | 491.5 ms | 2.89 s | 581 MiB |
| Phase 10 repeat | 111.65 s | 34.6 ms | 490.4 ms | 2.87 s | 584 MiB |

The repeat was close to the Phase 9 replay, with similar occasional stalls. The first run was slower. These runs do not isolate an effect of saving a workspace, file caching or system load.

#### Saving and restoring one annotated bookmark

| Workload | JSON bytes | Save | Relink | Rebuild through selection | Restore peak |
| --- | ---: | ---: | ---: | ---: | ---: |
| JSONL 100 MiB | 599 | 255.2 ms | 21.8 ms | 0.88 s | 429 MiB |
| JSONL 10 GiB | 611 | 303.8 ms | 27.5 ms | 130.39 s | 419 MiB |
| Mixed 100 MiB | 600 | 386.3 ms | 434.8 ms | 1.12 s | 460 MiB |
| Mixed 10 GiB | 612 | 301.3 ms | 37.1 ms | 113.43 s | 448 MiB |

The JSONL run preceded a singular/plural correction to workspace labels. The mixed run used the packaged viewer. The harness annotated the last record, downloaded JSON, closed the open file, imported the snapshot, selected the original log again and checked the restored ID and annotation. Save includes download initiation and completion. Relink includes file selection by automation and the sample checks. Rebuild runs from clicking **Restore workspace** through rendering the selected row. It excludes manual file selection and the time to open the snapshot. More sources or bookmarks can increase these costs. Memory is sampled Chrome process group private bytes, so short peaks can be missed. The restore runs released the previous index first. OS cache state, disk activity and machine load were uncontrolled. Single runs cannot establish a guaranteed speed or isolate the cause of timing differences.

### Phase 9 measurements

Phase 9 targets the cost of random jumps and repeated selective searches. It keeps the TypeScript worker architecture and existing parser, correlation and profile formats.

#### What changed

- For physical lines, the viewer now starts with one checkpoint every 128 rows, doubling the stride when the table fills. Offsets take up to 512 KiB per smaller file and 2 MiB per file of 1 GiB or more. The reader stops at the checkpoint covering the requested page. Byte bookmarks use binary search. Grouped records retain the separate framing index.
- For line-based sources of at least 8 MiB, the indexing worker builds a 4 KiB bitset per block of complete lines. Each set records hashes of consecutive four-byte windows. Missing bits rule out a block. Every candidate is checked against the original data. Carry bytes preserve windows across reads. Indexing can overlap computation with one bounded read ahead.
- The search index covers up to 4,096 blocks, using at most 16 MiB of bitsets per file plus boundary offsets. The worker scans any remaining data and reads one file’s bitsets at a time. The index stays with the open file and is excluded from profile exports.
- Find uses these blocks after indexing. Search & analyze and exact key scans can use them when a literal is required and safe. For mixed and server formats, use a raw text condition in Match all to enable pruning. The progress percentage includes blocks ruled out. Single-line JSON blocks with backslashes stay eligible for field matches. Oversized rows retain full skip accounting.
- Short literals, common strings, high-entropy data, regex-only queries and multiline framing can still require a full pass. For example, the 100 MiB regex-only query read all 100 MiB.

#### Replay and comparison

Each benchmark used a separate headless Chrome session on the Windows host described above. The [Phase 8 replay](benchmarks/results/perf-phase8.json) ran first, then [Phase 7](benchmarks/results/perf-phase7.json), [Phase 9](benchmarks/results/perf-phase9.json) and the [final build](benchmarks/results/perf-final.json). All used the same two disk files. Cache state, competing disk activity and machine load were uncontrolled. Each browser sample used synthetic multilingual JSONL with padded 256-byte rows and a deterministic jump sequence. Every jump verified the absolute byte position, identifier and parsed field. Jump time includes a rendering frame. The optional I/O counter adds up the sizes of the source file slices requested by workers. It excludes the in-memory summaries. OS cache hits and physical disk traffic are unmeasured.

| JSONL build and size | Preview | Index | Jump p95 | Selective search | Bytes requested by query | Last-row Find |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Phase 7, 10 GiB | 90.8 ms | 87.45 s | 47.9 ms | 80.29 s | 10,240 MiB | — |
| Phase 8, 10 GiB | 106.7 ms | 86.41 s | 47.9 ms | 77.49 s | Uninstrumented | — |
| Phase 9 first, 10 GiB | 75.4 ms | 94.85 s | 31.4 ms | 6.16 s | 772 MiB | — |
| Final, 100 MiB | 99.0 ms | 0.97 s | 31.3 ms | 0.20 s | 24 MiB | 60 ms |
| Final, 1 GiB | 88.6 ms | 9.47 s | 31.3 ms | 0.42 s | 72 MiB | 84 ms |
| Final, 5 GiB | 73.7 ms | 42.69 s | 31.4 ms | 0.57 s | 84 MiB | 154 ms |
| Final, 10 GiB | 75.0 ms | 93.34 s | 31.6 ms | 6.01 s | 772 MiB | 788 ms |

The selective query required a WARN severity regex, a request ID prefix present only in the last MiB and duration at least 100 ms. Every JSONL size returned 83 matches and an exact 3,888 ms p95 duration. The benchmark verified page-two navigation back to the right row. The separate Find test looked up the last row by its full identifier, including navigation.

The archived builds ran faster than in the slowest earlier measurements. The reason for those delays remains unclear. Both used identical physical page readers and row indexes. The Phase 7 selective query requested the entire file. At 10 GiB the final build requested 5.75 MiB across 74 jumps, down from 73.06 MiB on Phase 7. Compared with the Phase 8 replay, indexing took 6.93 s longer and the selective query finished 71.48 s sooner. The final 10 GiB index rate was 109.7 MiB/s. First result arrived at 5.97 s, with 1.2 ms excess delay p95 on a 20 ms timer. Last-row Find requested about 188 MiB including navigation.

At 100 MiB the regex-only and unfiltered queries still requested 100 MiB each and took 3.11 s and 3.44 s respectively. Broad searches, distinct timestamps and less repetitive data can behave very differently. Hit rate alone cannot predict the number of candidate blocks.

Chrome process group private bytes were sampled about every 250 ms. At 10 GiB the final JSONL run peaked at 466 MiB during indexing and 652 MiB during the selective query. The first Phase 9 pass peaked at 466 and 418 MiB, versus 532 and 635 MiB on Phase 8. Sampling can miss short peaks. The first Phase 9 build preceded a bookmark lookup refinement and status text changes.

#### Mixed records

The [mixed benchmark](benchmarks/results/perf-mixed.json) interleaved XML, IIS, shared Apache/Nginx access records, Nginx errors, two Syslog formats, JSONL and text. A W3C header replaced the first event. The query combined a format regex, a raw ID prefix unique to the last MiB and a required request ID field. Every size returned 1,536 matches and 512 duration values with a 123 ms p95. The JSONL and mixed queries have different predicates.

| Mixed size | Preview | Index | Jump p95 | Selective search | Bytes requested by query | Last-row Find |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| 100 MiB | 146.3 ms | 2.68 s | 31.3 ms | 0.23 s | 12 MiB | 99 ms |
| 1 GiB | 94.6 ms | 11.68 s | 31.1 ms | 0.27 s | 20 MiB | 91 ms |
| 5 GiB | 83.8 ms | 55.75 s | 31.6 ms | 0.40 s | 32 MiB | 87 ms |
| 10 GiB | 88.3 ms | 114.32 s | 31.6 ms | 2.96 s | 356 MiB | 469 ms |

At 10 GiB the mixed index ran at 89.6 MiB/s. The first query result appeared after 2.87 s. Sampled browser private memory peaked at 413 MiB during indexing and 406 MiB during the query.

The final runs used file-backed prefixes of the respective 10 GiB file for the intermediate sizes. The 100 MiB and 1 GiB runs checked 68 jumps each, and the 5 and 10 GiB runs checked 74 each. All 568 jumps passed across the two final runs, including positions on both sides of 2 and 4 GiB where applicable. The mixed checks also verified the parser chosen for each record.

### Phase 8 measurements

The standalone viewer ran in the Windows Chrome environment above. The synthetic files on disk have multilingual, padded 256-byte rows. The mixed workload cycles through XML, IIS, shared Apache/Nginx access, Nginx error, RFC 5424, JSONL, plain text and traditional Syslog. A W3C header replaces the first XML row. At 10 GiB the viewer indexed 41,943,040 physical lines. The fixture exercises single-line classification. Separate tests cover multiline XML and Apache errors. Timing for a 10 GiB file of each separate dialect remains unmeasured.

| File and run | Preview | Index | MiB/s | Jump p95 | Index peak | Selective query | Query peak |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| [100 MiB mixed](benchmarks/results/mixed-final.json) | 107.1 ms | 0.85 s | 117.8 | 31.5 ms | 316 MiB | 0.60 s | 420 MiB |
| [100 MiB mixed repeat](benchmarks/results/mixed-repeat.json) | 97.0 ms | 0.90 s | 111.2 | 31.3 ms | 323 MiB | 0.46 s | 427 MiB |
| [1 GiB mixed](benchmarks/results/mixed-intermediate.json) | 127.8 ms | 10.19 s | 100.5 | 31.4 ms | 344 MiB | 3.55 s | 410 MiB |
| [5 GiB mixed](benchmarks/results/mixed-intermediate.json) | 71.0 ms | 55.39 s | 92.4 | 54.5 ms | 547 MiB | 40.45 s | 381 MiB |
| [10 GiB mixed, early build](benchmarks/results/mixed-results.json) | 96.5 ms | 114.01 s | 89.8 | 48.3 ms | 468 MiB | 134.75 s | 597 MiB |
| [10 GiB mixed](benchmarks/results/mixed-final.json) | 89.1 ms | 124.56 s | 82.2 | 579.5 ms | 452 MiB | 138.25 s | 579 MiB |
| [10 GiB mixed repeat](benchmarks/results/mixed-repeat.json) | 73.7 ms | 103.45 s | 99.0 | 47.8 ms | 447 MiB | 94.25 s | 593 MiB |
| [100 MiB JSONL](benchmarks/results/formats-jsonl.json) | 415.2 ms | 2.17 s | 46.1 | 31.2 ms | 490 MiB | 0.56 s | 427 MiB |
| [10 GiB JSONL](benchmarks/results/formats-jsonl.json) | 70.5 ms | 99.00 s | 103.4 | 114.6 ms | 431 MiB | 126.95 s | 387 MiB |

Each mixed file passed 68 jumps at 100 MiB or 1 GiB and 74 at 5 or 10 GiB, including checks around 2 and 4 GiB. Every jump verified the identifier, absolute byte offset and format. The early build preceded changes to signature detection and W3C header scanning. On the final build one jump series was much slower. Other local commands slowed down at the same time. An isolated repeat on the same files restored the previous range. The cause is unresolved. Memory is sampled Chrome process group private bytes about every 250 ms. Short spikes can be missed. Cache state and machine load were uncontrolled.

The mixed query required `logFormat` matching `^(xml|iis|syslog)$`, a raw ID prefix unique to the last MiB, and a present `@Request ID`. Every run returned 1,536 events, 512 durations and an exact 123 ms duration p95. Page two linked back to the expected source row. The two final 10 GiB runs first displayed a result at 138.17 s and 94.13 s. Excess delay p95 on a 20 ms UI timer was 1.1 ms and 13.0 ms. At 100 MiB the format regex alone matched 204,799 records in 5.09–5.11 s and full analysis counted all 409,599 data records in 6.13–6.85 s. Field-only scans can be substantially slower than the selective workload. Neither broad analysis nor UTC ordering was repeated at 10 GiB.

The [JSONL comparison](benchmarks/results/formats-jsonl.json) reused the version 1.0.0 generator and query below. All 142 jumps passed and both sizes returned 83 matches. At 10 GiB the index time fell within the previous 98.47–111.08 s range. Jump p95 exceeded the previous 47.9–80.4 ms range, and the selective query exceeded the previous 83.54–97.33 s range. The cause of these slower results is unresolved. The comparison used a newly generated file and a separate session. The [Phase 9 comparison](#phase-9-measurements) replays both archived builds on the same files. The mixed query uses different predicates.

### Version 1.0.0 measurements

Both runs used the same offline 1.0.0 HTML, Windows and Chrome versions shown above, and the same two real files on disk. Each 256-byte multilingual JSONL record contains a nested request ID. Timestamps alternate between a repeated UTC value and an unresolved date. Other build and browser checks overlapped the [first run](benchmarks/results/release-results.json). The [repeat](benchmarks/results/release-repeat.json) ran without other browser tests. OS cache state and machine load were uncontrolled.

| Input and pass | Preview | Index | Throughput | Jump p95 | Index peak | Three filters | Query peak |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 100 MiB first | 292.5 ms | 1.18 s | 84.8 MiB/s | 31.3 ms | 325 MiB | 524 ms | 450 MiB |
| 100 MiB repeat | 138.3 ms | 1.12 s | 88.9 MiB/s | 46.7 ms | 330 MiB | 483 ms | 423 MiB |
| 10 GiB first | 75.4 ms | 98.47 s | 104.0 MiB/s | 80.4 ms | 441 MiB | 97.33 s | 570 MiB |
| 10 GiB repeat | 72.0 ms | 111.08 s | 92.2 MiB/s | 47.9 ms | 451 MiB | 83.54 s | 560 MiB |

Each pass checked 68 jumps on 409,600 rows and 74 jumps on 41,943,040 rows. The checks include identifiers, structured values and byte positions on both sides of 2 and 4 GiB. Preview is a rendering opportunity. Indexing ends at the indexed status. Private memory is summed across Chrome processes about every 250 ms and can miss spikes.

The three filters required WARN severity by regex, an ID prefix found only in the last MiB and a duration of at least 100 ms. Both sizes returned 83 matches with a 3,888 ms p95 duration. The harness checked navigation back from page two. First results took 97.30 s and 83.50 s on the 10 GiB input. UI timer delay p95 above a 20 ms interval was 1.1 ms and 1.2 ms respectively. At 100 MiB, regex alone took 2.94–3.31 s and unfiltered analysis took 3.52–3.74 s. Both passes confirmed an exact 3,891 ms latency p95 across 136,600 observations.

Phase 6's comparable 10 GiB run indexed in 104.17 s, reached 48.0 ms jump p95 and finished the selective query in 80.08 s. The release runs bracket that index time. The repeat jump p95 was similar, and both searches were slower than the Phase 6 measurement. Two passes cannot isolate the cause of timing differences. The 14 existing engine modules were unchanged. Earlier full-file UTC ordering and broad analysis results below refer to Phase 6. This release benchmark did not repeat those two 10 GiB workloads.

The 86 Node tests and offline Chrome and Edge workflows passed. No HTTP or HTTPS requests were observed in those workflows. A clean install from the lockfile with Node 25.8.1 and npm 11.11.0 produced byte-identical HTML. See [build and packaging instructions](CONTRIBUTING.md).

### Phase 6 measurements

The [scale benchmark](benchmarks/results/scale-results.json) and [UTC ordering benchmark](benchmarks/results/order-results.json) used the offline HTML in headless Chrome 159.0.8154.113 on Windows 10.0.26300, Intel i7-11800H and 15.75 GiB RAM. They shared one real 10 GiB JSONL file with 256-byte multilingual records. Half have the same recorded UTC instant. Half have an ambiguous date and remain unplaced. The scale benchmark used a separate 100 MiB file. The ordering benchmark used file-backed prefixes at smaller sizes.

| Ordering benchmark input | Records | First preview | Indexed | Throughput | Sampled peak private memory during indexing |
| --- | ---: | ---: | ---: | ---: | ---: |
| 100 MiB | 409,600 | 115.8 ms | 1.081 s | 92.5 MiB/s | 337 MiB |
| 1 GiB | 4,194,304 | 66.9 ms | 12.99 s | 78.8 MiB/s | 341 MiB |
| 5 GiB | 20,971,520 | 79.4 ms | 51.42 s | 99.6 MiB/s | 364 MiB |
| 10 GiB | 41,943,040 | 68.2 ms | 153.54 s | 66.7 MiB/s | 505 MiB |

The separate scale run indexed 10 GiB in 104.17 s with a 67.8 ms preview and 435 MiB sampled peak private memory during indexing. All 74 jump checks matched identifiers and byte positions, including both sides of 2 and 4 GiB. Jump p95 was 48.0 ms. Phase 5 recorded 81.26 s to index and 48.3 ms jump p95. This run shows slower indexing and similar jump times. The Phase 6 benchmarks overlapped from partway through the large regex scan. Other checks ran during both. Disk cache, contention and memory pressure were uncontrolled. Chrome process group private bytes were sampled about every 250 ms per benchmark and can miss spikes.

| 10 GiB after indexing | Matches | First result | Complete | Timer delay p95 | Sampled peak private memory |
| --- | ---: | ---: | ---: | ---: | ---: |
| Severity regex | 2,621,440 | 92.8 ms | 473.53 s | 1.1 ms | 649 MiB |
| All records | 41,943,040 | 107.8 ms | 531.39 s | 1.1 ms | 490 MiB |
| Three filters | 83 | 80.04 s | 80.08 s | 1.2 ms | 456 MiB |
| All records with UTC ordering | 41,943,040 | Unmeasured | 528.74 s | Unmeasured | 933 MiB |

The regex matched `^WARN$` on a two-value field. The three filters also required the final MiB's request ID prefix and a duration of at least 100 ms. This deliberately delays the first possible match until near EOF. Checks included page-two navigation back to the source. Unfiltered analysis counted 13,987,840 durations and returned an exact 3,891 ms p95. The queries measure DOM updates. Timer delay is excess over a 20 ms UI interval. These numbers do not predict arbitrary patterns, long records or named-zone conversion.

Full ordering time includes analysis, index writes and the first page. The logical index was 1.25 GiB before storage overhead or compression. Chrome estimated 326.5 MiB of origin usage for this repetitive fixture. Nine result jumps took 30.0–99.8 ms (median 62.5 ms), with 321 positions checked including the unplaced boundary and final row. Opening that row returned to the source and the scratch database was removed. Peak sampled private memory reached about 940 MiB during paging. Do not interpret the small timing difference between ordered and file-order runs as a speedup.

The long runs began before the final timestamp optimization. The file-order run also predates integration of the optional order controls. On the final bundle, 100 MiB rechecks of [file order](benchmarks/results/scale-final.json) and [UTC order](benchmarks/results/order-final.json) passed, including cleanup. The 409,600-row unfiltered scan took 4.73 s and ordering took 5.00 s.

In the [distinct timestamp comparison](benchmarks/results/timestamp-results.json), three offline runs per version analyzed 25,000 JSONL events with unique UTC timestamps and nine fractional digits. All observations were placed. Median time from Run to seeing output on an animation frame was 3,503.5 ms for the archived Phase 5 build and 391.5 ms for Phase 6. The query worker now converts ordinary year-first fixed-offset dates and Unix epochs without constructing timeline display strings. Named zones, folds, split fields and date-order choices retain the detailed interpreter. This small workload differs from the large repeated dates.

### Phase 5 measurements

The [final run](benchmarks/results/analysis-results.json) measured the offline HTML in headless Chrome 159.0.8154.113 on Windows 10.0.26300 with an i7-11800H and 15.75 GiB RAM. The files contain the same multilingual, fixed-width JSONL fixture used in earlier phases. The harness checked the exact identifier and byte position for 68 and 74 jumps respectively.

| Input | Records | Preview | Index | Jump p95 | Peak private memory during indexing |
| --- | ---: | ---: | ---: | ---: | ---: |
| 100 MiB | 409,600 | 88.3 ms | 0.803 s | 31.5 ms | 316 MiB |
| 10 GiB | 41,943,040 | 73.7 ms | 81.26 s | 48.3 ms | 445 MiB |

| Analysis after indexing | Matches | First result | Complete | Timer delay p95 | Peak private memory |
| --- | ---: | ---: | ---: | ---: | ---: |
| 100 MiB, severity regex | 25,600 | 62.9 ms | 3.79 s | 1.0 ms | 481 MiB |
| 100 MiB, all records | 409,600 | 51.2 ms | 4.72 s | 1.1 ms | 501 MiB |
| 100 MiB, three filters | 83 | 506 ms | 547 ms | 1.1 ms | 458 MiB |
| 10 GiB, three filters | 83 | 97.04 s | 97.10 s | 1.1 ms | 580 MiB |

The compound query tested `@Severity` against `^WARN$`, required the final block's request ID prefix and required at least 100 ms duration. Only the final MiB contains the prefix, so time to first result includes nearly the whole read. The literal prefilter excludes most records before parsing. Both files yielded 83 matches, an exact 3,888 ms p95 duration and correct page-two source navigation. The unfiltered analysis had 136,600 durations and used sampling. Regex-only and unfiltered scans were measured on 100 MiB only. A broad query on 10 GiB can be substantially slower, especially with unique zoned timestamps.

Query timings cover the Run action through the first preview DOM update and through the rendered report DOM update, excluding subsequent paint. Timer delay is excess over a 20 ms UI interval. Summed private bytes sample the Chrome process group at approximately 250 ms intervals and may miss spikes. The initial median was 256 MiB. The median during the large query was 344 MiB.

An [earlier build](benchmarks/results/analysis-initial.json) took 156.81 s to index 10 GiB and 115.86 s to run the compound query. Its 100 MiB severity regex took 7.34 s. The final parser avoids the JSON numeric reviver for records without potential precision-sensitive tokens. Other verification work overlapped the earlier run. Caches and system load were uncontrolled. The stable jump timings are more informative than changes in scan time between these runs.

### Phase 4 measurements

The [final run](benchmarks/results/trace-results.json) used the standalone HTML in headless Chrome 159.0.8154.113 on Windows 10.0.26300, Intel i7-11800H and 15.75 GiB RAM. The synthetic JSONL generator from Phase 2 produces fixed 256-byte records. The run checked all 68 and 74 seek targets respectively, including their identifiers and byte positions.

| File | Preview | Index | Jump p95 | Open timeline | Trace loaded windows | Scan one key |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| 100 MiB | 153.9 ms | 2.75 s | 31.1 ms | 202.6 ms | 34.2 ms | 0.53 s |
| 10 GiB | 74.7 ms | 133.02 s | 48.1 ms | 195.2 ms | 29.5 ms | 101.17 s |

After measuring indexing and preview, the harness opens the timeline and checks three 1,000-row windows. It adds a small CSV payment source and a text ledger. Once the 1,003 rows are loaded, it measures the trace click through two animation frames. Each trace returned the seed, one direct request ID match and one inferred ledger event via transaction ID. A separate full scan timed from Playwright found exactly two rows sharing the request ID and successfully jumped back into the last 1,000 rows. Numeric or heavily escaped values can require much more parsing. Whole-file scanning is opt-in.

Sampled private memory across browser processes peaked at 442 MiB during 10 GiB indexing and 574 MiB during the full key scan. Median scan memory was about 339 MiB. Sampling every 250 ms can miss short spikes. The [earlier build](benchmarks/results/trace-initial.json) indexed in 95.55 s and scanned in 118.97 s with a 589 MiB scan peak. The final scan advances byte cursors to avoid allocating a view per rejected row. Cache state and disk contention were uncontrolled, and some verification work overlapped the earlier scan. These runs cannot isolate the impact of that change. Large-file jump latency remained close to Phase 3. Index times varied considerably.

The [labelled benchmark](benchmarks/results/correlation-results.json) used Node 25.8.1. Across 250 traces in 1,500 synthetic records, it recovered all 750 expected links with no extra links in 428 ms total. Decoys included case differences, message mentions and identical values in different roles. The 100 clock trials each supplied 61 one-minute observations, a 250 ms initial offset, up to 3 ms random jitter and one 30-second outlier. All 80 trials with ±10 or ±50 ppm drift were flagged. None of the 20 zero-drift trials were flagged. Mean absolute slope error across all trials was about 0.043 ppm. This controlled test does not establish an accuracy rate on production logs.

### Phase 3 measurements

Two final-build runs used headless Chrome 159.0.8154.113 on Windows, the Phase 2 synthetic JSONL generator and existing seek checks. Other browser tests overlapped the [first run](benchmarks/results/time-results.json). The [repeat](benchmarks/results/time-repeat.json) ran without other test jobs. OS caching and background load were uncontrolled.

| JSONL | Preview | Index | Jump p95 | Open timeline | Reinterpret 1,000 rows |
| --- | ---: | ---: | ---: | ---: | ---: |
| 100 MiB | 124.7 ms | 1.17 s | 31.6 ms | 237.9 ms | 210–229 ms |
| 100 MiB repeat | 93.8 ms | 0.87 s | 31.4 ms | 223.4 ms | 211–240 ms |
| 10 GiB | 72.5 ms | 133.20 s | 48.2 ms | 205.2 ms | 226–228 ms |
| 10 GiB repeat | 72.4 ms | 87.15 s | 48.1 ms | 228.8 ms | 212–230 ms |

The 10 GiB runs indexed 41,943,040 physical rows and checked 74 seeks each. The index time covers finding row boundaries. Timeline timings cover the worker and display through a subsequent animation frame. Opening left 500 ambiguous timestamps unplaced out of 1,000. Selecting day-first and UTC placed all 1,000 at the expected instant in each beginning, middle and end window. This deliberately repetitive fixture checks ambiguity handling and window retrieval. It cannot predict accuracy on arbitrary production logs. Separate tests cover offsets, DST gaps and repeats, split fields, fractional Unix values, missing times and correction ordering.

Sampled private bytes across Chrome processes peaked at 412 and 420 MiB during the large-file runs. The 250 ms sampler may miss short spikes. The Phase 2 index measurement falls between these runs. No sustained speed change can be established from these timings. Keep the TypeScript sparse index and on-demand conversion for interactive use. A whole-file chronological merge of unsorted inputs would require a separate storage and performance evaluation.

### Phase 2 measurements

The [main run](benchmarks/results/structured-results.json) measured the standalone viewer in headless Chrome 159.0.8154.113 on Windows 10.0.26300 with an i7-11800H and 15.75 GiB RAM. JSONL fixtures have nested request IDs, optional duration fields, different timestamp conventions and multilingual messages. CSV uses a header and one embedded newline with doubled quotes per data record. Each synthetic record occupies 256 bytes. The harness checks expected identifiers and absolute byte offsets independently of the parser.

| File and mode | Records or lines | Preview | Index | MiB/s | Jump p95 |
| --- | ---: | ---: | ---: | ---: | ---: |
| 100 MiB JSONL | 409,600 | 320 ms | 2.08 s | 48.2 | 31.3 ms |
| 100 MiB raw | 409,600 | 43 ms | 0.36 s | 278.4 | 31.4 ms |
| 1 GiB multiline CSV, initial implementation | 4,194,304 | 85 ms | 17.72 s | 57.8 | 47.8 ms |
| 10 GiB JSONL | 41,943,040 | 55 ms | 104.02 s | 98.4 | 114.4 ms |
| 10 GiB raw | 41,943,040 | 43 ms | 210.65 s | 48.6 | 97.6 ms |

The same JSONL files were reopened through the Raw lines parser after the structured runs. Preview is measured through two animation frames after rows appear. Go-to-row measurements include a rendering frame. The 10 GiB search found the unique final identifier in 129.38 s. Both 10 GiB modes passed 74 seeks each, including checks around 2 and 4 GiB. During the JSONL workload, sampled browser private bytes peaked at 544.8 MiB against an idle median of 241.9 MiB. The median five seconds after closing was 301.4 MiB. This does not establish leak freedom.

The main run preceded final CSV scanning and UI refinements. The [CSV replay](benchmarks/results/csv-results.json) tested the final quote scanner on the same 1 GiB file. Indexing took 18.23, 7.27 and 7.61 seconds. All 204 sampled jumps were correct. Each search returned 4,194,303 continuation matches and reached the final logical record in the navigation check. The searches took 6.54–6.72 seconds. Across both reports all 556 sampled jumps passed.

JSONL indexing locates boundaries, then fields are parsed on demand for samples and displayed pages. The times do not measure decoding every JSON object. The scanner for multiline formats maintains quote or nesting state and checkpoints logical record starts with physical line numbers. OS caches, background load and execution order were uncontrolled. The figures support feasibility on the tested workloads, not a reliable throughput floor or a speed advantage over raw mode. The large-file run used Chrome only. Offline functional checks also ran in Edge.

### Phase 1 measurements

The [viewer run](benchmarks/results/viewer-results.json) and [independent replay](benchmarks/results/viewer-replay.json) used isolated headless Chrome 159.0.8154.113 on Windows 10.0.26300, Intel Core i7-11800H and 15.75 GiB reported RAM. The main run used real synthetic files on disk. The replay used the same 10 GiB file and smaller prefixes with the final 32 bytes restored to match the fixture generator. OS caching and system load were uncontrolled. The main run preceded final long-line and selection refinements. The replay exercised the finished viewer.

| Input | Lines | Main preview / index | Replay preview / index | Replay MiB/s |
| --- | ---: | ---: | ---: | ---: |
| 100 MiB | 409,600 | 91 ms / 0.86 s | 56 ms / 0.34 s | 294.4 |
| 1 GiB | 4,194,304 | — | 54 ms / 10.16 s | 100.8 |
| 5 GiB | 20,971,520 | — | 56 ms / 45.55 s | 112.4 |
| 10 GiB | 41,943,040 | 62 ms / 95.37 s | 54 ms / 131.05 s | 78.1 |

Preview measures a rendering opportunity (two animation frames after rows appear). Index timing ends at the indexed status. The first source slice is 64 KiB. Remaining reads use 4 MiB. The replay's 25 warm lab index scans used five seeded permutations of 256 KiB, 1, 4, 8 and 16 MiB chunks on a 100 MiB prefix. Median throughputs were 144, 247, 349, 395 and 422 MiB/s respectively. That small warm workload does not establish the best large-file default.

- All 110 sampled 100 MiB jumps and 120 sampled 10 GiB jumps matched expected offsets and text. At 10 GiB the full go-to-line interaction through a render frame had a 31.5 ms median and 81.7 ms p95. LM-001 measured a shorter worker round trip. Do not compare those latencies directly.
- The 10 GiB unique-final search took 93.25 s and the cross-chunk emoji search 90.75 s. The dense search counted 41,943,040 occurrences in 111.18 s in the main run and 253.36 s in the replay. Replay timing includes browser automation. The finished viewer wrapped to the last hit in 70 ms including the click, then returned to the first. Both search and indexing rates can vary materially. These are observations on synthetic data, not guarantees.
- The 10 GiB workload had 0.6 ms p95 synthetic key delay and 1.2 ms p95 excess delay on a 20 ms timer. Keyboard samples exclude physical input and paint. Browser private bytes peaked at 545 MiB, 308 MiB above the pre-run median. After 12 open/index/close cycles of 100 MiB each, the final five-second idle median was 307 MiB, about 70 MiB above the initial median. Post-close values showed no sustained upward trend. This does not prove the absence of leaks. The sampler and its limitations are described below.
- Chrome and Edge passed offline functional tests with mixed CSV, JSON and text, keyboard navigation, Unicode, oversized lines and no observed HTTP requests. Edge did not run the large-file ladder. Firefox and Safari remain unverified.

## Phase 0 · LM-001 engineering lab

### Run the lab locally

Use Node 22+ with npm. From this directory run `npm ci`, then `npm run lab`. Open the printed loopback URL in a desktop browser. The lab serves its own static files on 127.0.0.1. The selected logs stay in the browser. No server endpoint accepts log data. The compiler and browser driver are development dependencies.

Choose one or more files to start indexing. During the scan the page shows an initial preview and byte progress. After indexing, choose a source and enter a zero-based row number. Enter a case-sensitive UTF-8 literal to count **occurrences**, including overlaps, across sources. Search is a sequential pass. Matches cannot span files. A new job supersedes the current job, so restart indexing if interrupted. Close files clears selected files and worker indexes. Browser reclamation may be delayed.

## Reproduce the experiment

- `npm test` compiles and tests the engine using Node's built-in test runner.
- `npm run bench -- --smoke` runs the small Chrome integration suite.
- `npm run bench` runs the full experiment. Use a separate output path via `LM_REPORT` to retain earlier results.
- `npm run bench -- --index-only` runs the index and retrieval ladder twice without the five search workloads.
- `node benchmarks/summary.mjs benchmarks/results/results.json benchmarks/results/replay.json` displays per-pass rates, nearest-rank percentiles and process samples from the included experiment. To summarize a new full run, use `node benchmarks/summary.mjs benchmarks/local/results.json`.

The automated runs need an installed Chrome. Set `LM_BROWSER=msedge` to experiment with installed Edge. The Windows process sampler uses Windows PowerShell. Other systems omit process samples. The harness uses an isolated headless browser, never an existing user profile. It creates and removes synthetic fixtures in a new temporary directory under `LM_TMP` or the OS temp directory. Allow at least 14 GiB free and substantial time for the full run. Interrupted runs can leave temporary data. Do not run on a nearly full disk.

### Workload

The fixture is a real disk file. Each MiB carries 4,096 rows with varying lengths, deterministic numeric block and local row identifiers, multilingual UTF-8 and mixed CRLF/LF. Rows average 256 bytes with highly repetitive padding. A traffic-light emoji is split at the 4 MiB read boundary. The final line has no newline. Sample selection uses seed 731 and includes random positions, endpoints, midpoints and neighbours of 2 and 4 GiB where applicable. The generator derives expected starts from its layout and expected text from its output buffers, independently of the browser scanner.

| Literal | Expected count per file |
| --- | ---: |
| MISSING_VALUE | 0 |
| UNIQUE_FINAL | 1 at size minus 32 |
| WARN | 256 per MiB |
| EVENT | 4,096 per MiB |
| SPLIT🚦END | 1 at 4 MiB minus 7 |

The harness records all five search passes separately, times random retrieval through worker replies, samples the event loop every 20 ms and injects Shift through Playwright approximately every 300 ms. The key metric measures browser event timestamp to handler, excluding physical input, automation transport and subsequent painting. Preview time uses two animation frames after the first preview update from file change. It is a rendering opportunity, not a screen capture. The raw I/O pass reads complete byte buffers and touches their endpoints. No forced OS cache flush occurs. Runs are sequential on a shared machine. Compare fresh and repeated reads cautiously.

## Design and limits

- One module worker handles one active job. Local File slices use 4 MiB reads by default. Files in a group are processed serially. The UI and worker both discard obsolete job generations. Cancellation acknowledges supersession and does not synchronously abort a pending OS read.
- The LF scanner retains a Float64 offset every 4,096 rows. Each source reserves 65,536 entries (512 KiB). When full, alternate entries are discarded and the stride doubles. Very long rows or a compacted index can increase seek latency. Numeric offsets never pass through 32-bit bitwise operations.
- Retrieval skips raw bytes up to the target, strips CR only before LF and decodes up to 16 KiB with an explicit preview flag. Malformed UTF-8 uses replacement characters. The original bytes remain in the file. Bare CR separators, UTF-16 files and quoted logical records are outside this experiment.
- Literal search uses a streaming prefix table and native first-byte search. Its state is independent of the number of matches. No match list is retained. Search reports a concatenated byte offset in the raw benchmark data.
- The worker's `peak` field is a model of currently active scan buffers, index capacity and literal tables in bytes. It excludes pending or garbage-collected buffers, strings, the DOM and browser internals. It is not a process-memory measurement.
- Each Windows memory row contains wall time in milliseconds, current phase, process count, summed private bytes, and summed working-set bytes for browser-reported process IDs. Sampling targets 250 ms and may miss spikes. Working sets can double-count shared pages. The idle private baseline is the median before warm-up.
- This lab serves static files for worker compatibility. It has no upload path, analytics, persistent storage or runtime CDN. The synthetic results include environment details and timings. No user log is needed to run the tests.

## Source map

| File | Purpose |
| --- | --- |
| src/engine.ts | Index, literal matching, bounded row retrieval |
| src/worker.ts | Job protocol, progress, file scanning, cancellation |
| index.html and lab/lab.js | Minimal experiment controls |
| lab/serve.mjs | Local static resource allowlist |
| benchmarks/fixture.mjs | Deterministic temporary fixture writer |
| benchmarks/bench.mjs | Browser experiment and Windows process sampling |
| benchmarks/replay.mjs | Independent recheck using the 10 GiB fixture and equivalent shorter prefixes |
| tests/engine.test.mjs | Boundary and retrieval regression tests |
| benchmarks/summary.mjs | Recalculate reported metrics and reject repeated job IDs |

