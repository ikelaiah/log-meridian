# Security and local data

**For sensitive logs, use a [verified offline copy](README.md#open-your-own-logs-offline) of Log Meridian in a dedicated browser profile.** The viewer processes selected files on your device. It sends no logs or analytics to a server.

## Report a problem

Report security issues privately to a maintainer or use a private security advisory on the project’s hosting service if available. Keep sensitive details out of public issues.

Include the release version, browser, operating system, impact and the smallest example that reproduces the problem using fictional data. For unexpected network activity, include only the action that triggered it and a sanitized destination. Never attach production logs, customer data, private reports or secrets.

## Trust boundary

1. Compare the downloaded file’s SHA-256 with the trusted checksum for that release. Open **Log-Meridian.html** directly.
2. Choose **Local only** (the shield on narrow screens) or **Review data handling**. Confirm it says **Local file**. This panel describes how the page loaded. It cannot verify the code or monitor traffic.
3. To check network activity, open **Developer Tools → Network**, reload and clear the request list. Search and trace the fictional examples. Expect no new requests from the viewer. Investigate unexpected traffic before opening private files.

A hosted viewer runs code supplied by its host. [GitHub Pages logs visitor IP addresses](https://docs.github.com/en/pages/getting-started-with-github-pages/what-is-github-pages). Use fictional data in the online viewer. If you host the viewer yourself, use a dedicated origin. [Browser storage is shared by origin](https://developer.mozilla.org/en-US/docs/Web/API/IndexedDB_API), so a different path on the same site does not isolate saved data.

## Data lifecycle

Work stays in the tab by default. **Log Meridian does not encrypt browser saves or exports.** Other scripts on the same origin can read or change saved data. Closing the tab leaves browser saves and downloads in place.

| Data | What it can reveal | How to remove it |
| --- | --- | --- |
| Open logs and tab saves | Records, bookmarks, queries and parser settings | **Close all sources** clears the open logs and bookmarks. Forget tab saves individually or reload to clear them. |
| Browser workspaces | Filenames and notes if included, settings, record positions and fingerprints that can identify a known file | **Workspace → Restore → Show browser saves → Delete** also removes that workspace’s indexes. |
| Reusable indexes | File positions and clues about whether specific text may occur in a log | Under **Show browser saves**, choose **Clear indexes** for one workspace or **Clear all saved indexes**. This keeps the snapshots. |
| Query and profile libraries | Filter values, time ranges, names, prefixes and field mappings | Open **Workspace → Restore → Browser libraries** and clear each library separately. Deleting a workspace leaves both libraries intact. |
| Temporary time ordering | Timestamps and record positions when **Allow temporary disk index** is enabled | Close results or cancel to request removal. After an interruption, close other viewer tabs and use **Search & analyze → Manage queries & indexes → Clear temporary indexes** in the same browser profile and location. |

Clearing temporary indexes leaves saved indexes intact. If cleanup fails, review the browser’s site data controls. Clearing an origin can also remove unrelated data. Remove downloads and clipboard history separately. Extensions, browser sync, system caches, swap, crash reports and external monitoring are outside the viewer’s control. Deletion cannot guarantee secure erasure.

## Restore an investigation safely

Only import trusted files. Keep the original logs unchanged and backed up independently. Workspace matching can miss changes between samples. It cannot authenticate a workspace.

Keep full verification enabled when reusing indexes. Use **Fast checks** only for immutable files. Undetected edits can produce incorrect search results, record counts or offsets. Even a full check cannot protect against someone replacing both the saved index and its verification data.

## Before sharing

- **Reports** include your title and summary, source numbers, formats, positions, UTC times and corrections by default. Check optional filenames, notes, excerpts and clock details for repeated sensitive values.
- **Masks** match exact, case-sensitive text. They do not detect secrets automatically. They can miss encoded, reformatted or truncated values. Review the preview and open the final HTML or Markdown in the intended reader before sharing.
- **Analysis JSON** can reveal counts, times and source identifiers even with redaction enabled. Disabling redaction can expose filters, names and examples.
- **Workspaces, queries and profiles** can contain identifiers or copied log text. Query exports include filter values. Library exports include every entry in the selected library. Inspect the entire file. Check copied text before pasting it elsewhere.

## Checks for contributors

Run `npm run test:viewer` before submitting changes. These tests cover specific workflows and cannot establish the security of every deployment. See the [implementation notes](docs/IMPLEMENTATION.md#offline-viewer-and-untrusted-input) for the safeguards and test coverage.
