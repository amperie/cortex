# Personal acceptance suite

Run the complete suite from the repository root with Node 22 or later. Use a new private output directory under an existing parent.

~~~powershell
$out = Join-Path $env:TEMP ("cortex-uat-" + (Get-Date -Format yyyyMMdd-HHmmss))
node eval/personal-acceptance/full.mjs http://z440.lan:8840 live $out
Invoke-Item "$out/report.html"
~~~

Use a ready saved database name in place of `live` for a pinned ingest. The [UAT guide](../../docs/personal-search-uat.md) describes coverage, evidence checks, limitations, individual phase commands and result files.
