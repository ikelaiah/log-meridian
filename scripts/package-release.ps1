#requires -Version 7.0
param([string]$Destination = (Join-Path $PSScriptRoot '../release'), [switch]$Phase8, [switch]$Phase9, [switch]$Phase10, [switch]$Phase11, [switch]$Phase12, [switch]$Phase13, [switch]$Phase14, [switch]$Phase15)

$ErrorActionPreference = 'Stop'
$projectRoot = Split-Path -Parent $PSScriptRoot
$resultsRoot = Join-Path $projectRoot 'benchmarks/results'
$version = (Get-Content -LiteralPath (Join-Path $projectRoot 'package.json') -Raw | ConvertFrom-Json).version
if ($version -cnotmatch '^\d+\.\d+\.\d+(?:-rc\.[1-9]\d*)?\z') { throw 'Expected a stable or release candidate version.' }
if (!(Get-Content -LiteralPath (Join-Path $projectRoot 'Log-Meridian.html') -Raw).Contains("<title>Log Meridian · v$version</title>")) {
    throw 'Viewer version differs from package.json. Rebuild before packaging.'
}
$folder = [IO.Directory]::CreateDirectory($ExecutionContext.SessionState.Path.GetUnresolvedProviderPathFromPSPath($Destination))
if (([int]$Phase8.IsPresent + [int]$Phase9.IsPresent + [int]$Phase10.IsPresent + [int]$Phase11.IsPresent + [int]$Phase12.IsPresent + [int]$Phase13.IsPresent + [int]$Phase14.IsPresent + [int]$Phase15.IsPresent) -gt 1) { throw 'Choose only one development archive label.' }
$base = if ($Phase15) { 'log-meridian-phase15' } elseif ($Phase14) { 'log-meridian-phase14' } elseif ($Phase13) { 'log-meridian-phase13' } elseif ($Phase12) { 'log-meridian-phase12' } elseif ($Phase11) { 'log-meridian-phase11' } elseif ($Phase10) { 'log-meridian-phase10' } elseif ($Phase9) { 'log-meridian-phase9' } elseif ($Phase8) { 'log-meridian-phase8' } else { "log-meridian-$version" }
$workspaceReports = @(
    'workspace-jsonl.json', 'workspace-mixed.json', 'workspace-mixed-repeat.json',
    'workspace-baseline.json', 'workspace-baseline-mixed.json'
)
$evidenceReports = @('report-jsonl.json', 'report-mixed.json')
$indexReports = @('phase12-jsonl.json', 'phase12-fast.json', 'phase12-mixed.json')
$libraryReports = @('phase13-jsonl.json', 'phase13-mixed.json')
$traceReports = @('phase14-jsonl.json', 'phase14-repeat.json', 'phase14-mixed.json')
$acceleratedReports = @('phase15-jsonl.json', 'phase15-mixed.json')
$ladders = $acceleratedReports + $traceReports + @('phase14-baseline.json') + $libraryReports + @('phase13-baseline.json') + $indexReports + $evidenceReports + $workspaceReports + @('phase12-baseline.json', 'report-baseline.json')
$mixedChecks = @('phase15-control.json','phase15-baseline.json','phase15-repeat.json','phase13-mixed-baseline.json','phase13-mixed-repeat.json')
$measurements = $ladders + $mixedChecks + @(
    'phase12-repeat.json', 'phase12-mixed-baseline.json', 'phase12-mixed-repeat.json',
    'perf-phase7.json', 'perf-phase8.json', 'perf-phase9.json', 'perf-final.json', 'perf-mixed.json',
    'mixed-intermediate.json', 'mixed-results.json', 'mixed-final.json', 'mixed-repeat.json', 'formats-jsonl.json',
    'release-results.json', 'release-repeat.json', 'order-results.json', 'order-final.json',
    'scale-results.json', 'scale-final.json', 'timestamp-results.json', 'analysis-results.json',
    'analysis-initial.json', 'trace-initial.json', 'trace-results.json', 'correlation-results.json',
    'time-results.json', 'time-repeat.json', 'structured-results.json', 'csv-results.json',
    'viewer-results.json', 'viewer-replay.json'
)
$offline = @(
    'docs/PHASE-16.md',
    'benchmarks/results/phase16-baseline.json',
    'benchmarks/results/phase16-candidate-diagnostics.json',
    'benchmarks/results/phase16-candidate-pilot.json',
    'benchmarks/results/phase16-candidate-smoke.json',
    'benchmarks/results/phase16-candidate.json',
    'benchmarks/results/phase16-diagnostics.json',
    'benchmarks/results/phase16-pilot.json',
    'benchmarks/results/phase16-secondary-baseline.json',
    'benchmarks/results/phase16-secondary-candidate.json',
    'benchmarks/results/phase16-secondary-smoke.json',
    'benchmarks/results/phase16-smoke.json',
    'benchmarks/results/phase16-ui-baseline-jsonl.json',
    'benchmarks/results/phase16-ui-baseline-mixed.json',
    'benchmarks/results/phase16-ui-candidate-jsonl.json',
    'benchmarks/results/phase16-ui-candidate-mixed.json',
    'benchmarks/results/phase17-baseline-flat.json',
    'benchmarks/results/phase17-baseline-varied.json',
    'benchmarks/results/phase17-candidate-flat.json',
    'benchmarks/results/phase17-candidate-varied.json',
    'Log-Meridian.html', 'LICENSE', 'LICENSE-saxes', 'README.md', 'SECURITY.md', 'CONTRIBUTING.md',
    'docs/USER-GUIDE.md', 'docs/IMPLEMENTATION.md', 'docs/BENCHMARKS.md', 'docs/BENCHMARK-HISTORY.md',
    'docs/PARSER-GUIDE.md', 'docs/parser-profile-v1.schema.json', 'docs/gateway.meridian.json', 'docs/missing-payment.png',
    'docs/assets/log-meridian-banner.svg'
) + @($measurements | ForEach-Object { "benchmarks/results/$_" })
$source = $offline + @(
    '.gitignore', 'package.json', 'package-lock.json', 'tsconfig.json', 'scripts/package-release.ps1',
    'index.html', 'lab/lab.js', 'docs/LM-001.md', 'benchmarks/results/results.json', 'benchmarks/results/replay.json',
    'viewer/shell.html', 'viewer/style.css', 'viewer/tsconfig.json'
)
foreach ($pattern in 'scripts/*.mjs', 'lab/*.mjs', 'benchmarks/*.mjs', 'tests/*.mjs', 'tests/viewer/*.mjs', 'src/*.ts', 'viewer/*.ts') {
    foreach ($file in Get-ChildItem -Path (Join-Path $projectRoot $pattern) -File) {
        $source += [IO.Path]::GetRelativePath($projectRoot, $file.FullName).Replace('\','/')
    }
}
function Write-MeridianArchive([string]$kind, [string[]]$names) {
    [Array]::Sort($names, [StringComparer]::Ordinal)
    $path = Join-Path $folder.FullName "$base-$kind.zip"
    $zip = [IO.Compression.ZipFile]::Open($path, [IO.Compression.ZipArchiveMode]::Create)
    try {
        foreach ($name in $names) {
            $file = Join-Path $projectRoot $name
            $entry = $zip.CreateEntry($name)
            $entry.LastWriteTime = [DateTimeOffset]::new(2000,1,1,0,0,0,[TimeSpan]::Zero)
            $sourceStream = [IO.File]::OpenRead($file)
            try {
                $outputStream = $entry.Open()
                try { $sourceStream.CopyTo($outputStream) }
                finally { $outputStream.Dispose() }
            } finally { $sourceStream.Dispose() }
        }
    } finally { $zip.Dispose() }

    $archive = [IO.Compression.ZipFile]::OpenRead($path)
    try {
        if ($archive.Entries.Count -ne $names.Count) { throw "Unexpected entry count in $path" }
        foreach ($entry in $archive.Entries) {
            $stream = $entry.Open()
            try {
                $expected = Get-FileHash -LiteralPath (Join-Path $projectRoot $entry.FullName)
                if ((Get-FileHash -InputStream $stream).Hash -ne $expected.Hash) { throw "Mismatch in $($entry.FullName)" }
            } finally { $stream.Dispose() }
        }
    } finally { $archive.Dispose() }
    return $path
}
$intermediate = Get-Content -LiteralPath (Join-Path $resultsRoot 'mixed-intermediate.json') -Raw | ConvertFrom-Json
if (!$intermediate.complete -or $intermediate.errors.Count -or ($intermediate.runs.mib -join ',') -ne '1024,5120') {
    throw 'Missing intermediate mixed-file measurements'
}
$repeat = Get-Content -LiteralPath (Join-Path $resultsRoot 'phase12-repeat.json') -Raw | ConvertFrom-Json
if (!$repeat.complete -or $repeat.errors.Count -or $repeat.runs.Count -ne 1 -or $repeat.runs[0].mib -ne 5120 -or !$repeat.runs[0].cache.restoreMs) {
    throw 'Missing verified 5 GiB repeat'
}
$reports = $ladders + $mixedChecks + @('phase12-mixed-baseline.json', 'phase12-mixed-repeat.json') + @('perf-phase7.json', 'perf-phase8.json', 'perf-phase9.json', 'perf-final.json', 'perf-mixed.json', 'release-results.json', 'release-repeat.json', 'mixed-results.json', 'mixed-final.json', 'mixed-repeat.json', 'formats-jsonl.json')
foreach ($report in $reports) {
    $measurement = Get-Content -LiteralPath (Join-Path $resultsRoot $report) -Raw | ConvertFrom-Json
    if ($report -in 'workspace-jsonl.json','workspace-mixed.json') {
        foreach ($run in $measurement.runs[0,-1]) {
            if (!$run.workspace.bytes -or !$run.workspace.restoreMs) { throw "Missing workspace round trip in $report" }
        }
    }
    if ($report -in $evidenceReports) {
        foreach ($run in $measurement.runs) {
            if (!$run.report.previewMs -or !$run.report.requestedBytes -or !$run.report.html.bytes -or !$run.report.md.bytes) {
                throw "Missing evidence exports for $($run.mib) MiB in $report"
            }
        }
    }
    if ($report -in $traceReports -or $report -in $acceleratedReports -or $report -in 'phase15-baseline.json','phase15-repeat.json') {
        foreach ($run in $measurement.runs) {
            $trace = $run.traceFiles
            if (($report -in $acceleratedReports -or $report -eq 'phase15-repeat.json') -and $trace.requestedBytes -ge $run.mib * 1MB) {
                throw "Expected selective trace reads for $($run.mib) MiB in $report"
            }
            if (!$trace.ms -or !$trace.requestedBytes -or $trace.target -ne ($run.mib * 4096 - 4) -or
                $trace.report -notlike '3 rows * 3 sources * 1 inferred*' -or $trace.coverage -notlike 'Whole-file trace * 2 passes *') {
                throw "Missing transaction trace for $($run.mib) MiB in $report"
            }
        }
    }
    if ($report -in $libraryReports -or $report -eq 'phase13-mixed-repeat.json') {
        foreach ($run in $measurement.runs) {
            foreach ($entry in $run.compound.library, $run.profileLibrary) {
                if (!$entry.saveMs -or !$entry.loadMs -or $entry.sourceBytes -ne 0) {
                    throw "Missing library round trip for $($run.mib) MiB in $report"
                }
            }
        }
    }
    if ($report -in $indexReports) {
        foreach ($run in $measurement.runs) {
            $fast = $report -in 'phase12-fast.json','phase12-mixed.json'
            $readBytes = $run.cache.readBytes
            if (!$run.cache.bytes -or !$run.cache.saveMs -or !$run.cache.restoreMs -or
                $fast -ne [bool]$run.cache.sampled -or !$readBytes -or
                ($fast -and $readBytes -ge 8MB) -or (!$fast -and $readBytes -lt $run.mib * 1MB) -or
                $run.cache.compound.requestedBytes -ne $run.compound.requestedBytes -or
                $run.cache.find.requestedBytes -ne $run.find.requestedBytes) {
                throw "Missing verified index reuse for $($run.mib) MiB in $report"
            }
        }
    }
    $ladder = $report -in $ladders -or $report -in 'perf-final.json','perf-mixed.json'
    if ($ladder -and ($measurement.runs.mib -join ',') -ne '100,1024,5120,10240') {
        throw "Missing size in $report"
    }
    if (!$measurement.complete -or $measurement.errors.Count -or $measurement.runs[-1].mib -ne 10240) {
        throw "Missing complete 10 GiB measurements in $report"
    }
}
$files = @(
    (Join-Path $projectRoot 'Log-Meridian.html')
    (Write-MeridianArchive 'offline' $offline)
    (Write-MeridianArchive 'source' $source)
)
$checks = foreach ($path in $files) {
    (Get-FileHash -LiteralPath $path).Hash.ToLowerInvariant() + '  ' + [IO.Path]::GetFileName($path)
}
$checks | Set-Content -LiteralPath (Join-Path $folder.FullName "$base-SHA256SUMS.txt") -Encoding utf8NoBOM
$checks
