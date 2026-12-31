# Running the personal search acceptance suite

Use Node 22 or later from the repository root on a machine that can reach the Cortex web origin. Pick a new output directory under an existing private parent. Logs contain original chat messages, source excerpts, and responses. The suite creates selections and question history on the target and invokes its configured retrieval and inference services. The public-paper tests send generic terms to arXiv.

~~~powershell
$origin = 'http://z440.lan:8840'
$target = 'live'
$out = Join-Path $env:TEMP ("cortex-uat-" + (Get-Date -Format yyyyMMdd-HHmmss))
node eval/personal-acceptance/full.mjs $origin $target $out
Invoke-Item (Join-Path $out 'report.html')
~~~

For a saved ingest, set `$target` to its ready database name. Live uses the default API database and enumerates scopes from project entries and conversation metadata. The curated comparison requires the named source conversations in the target. The suite also discovers cases from the target catalog.

| Phase | What it exercises | How to judge it |
|---|---|---|
| Inventory | Chat recovery from a quoted fragment in populated projects, available record versions, metric comparison when candidates exist, absent identifier and date controls | Verify the source ID and rank, field values, scope, and date bounds. Empty inventories leave positive record cases untested. |
| Live projects | Twenty-two additional paraphrased requests across live project conversations, each tested with four retrieval strategies | Compare the rank of the known source for the same wording. |
| Topics | Saved and discovered groups, descriptions, and source recovery from a group member | Check whether the group opens and whether the quoted member appears in the ranking. |
| Reasoning | Ten source-grounded questions about metrics, decisions, configuration and prior work, each phrased three ways across search, auto and investigate | Open the decisive turn. Check values, attribution and qualifications. Wording and route both vary. |
| Pairs | Select original passages from two conversations and ask comparison and attribution questions | Confirm the response covers both sources and assigns each fact correctly. |
| Main | Fifteen named chats, remembered terms and paraphrases, four retrieval strategies, plus guidance, browsing and investigation | Compare first useful rank, missing targets, duplicate effort, and scope. |
| Follow-ups | Questions on a frozen set, ordinal references, approval claims and per-result assessment | Check citations stay within selection and support the specific answer. |
| Sources and settle | Registered run, metric and state searches, first-page and original reads for inventoried documents, attachment availability, topic settings and final job outcomes | Inspect terminal state and answer content. A completed job can return only previews. |

## Reading a run

A successful process exit means the runner finished. Individual requests can still fail their acceptance checks. Open `report.html` and filter by project, query, or method. Expand a judgment to inspect the ranked excerpts. The terminal prints lookup counts. `report-review.json` contains item-level comparisons and each phase has a JSONL request log. Review the final receipt for each job ID when several polls are present.

**Accuracy** asks whether the cited passage supports the fact, number and attribution. **Relevance** asks whether the result advances this particular request. **Usefulness** asks whether you can finish immediately, must open a few sources, must repeat the search, or received no usable evidence. Source-ID matches, verbatim checks and fact markers are automated indicators. Read the excerpts to assess alternatives and reasoning. Report unavailable channels, missing fixtures, empty selections and pending jobs separately.

## Run a phase or rebuild a report

For an existing output directory, use a new filename for each rerun. The main phase takes no mode argument. Follow-ups and sources take the main log as their last argument. Settle takes logs containing question jobs and their receipts.

~~~powershell
node eval/personal-acceptance/run.mjs $origin $target "$out/main-retry.jsonl"
node eval/personal-acceptance/run.mjs $origin $target "$out/followups-retry.jsonl" followups "$out/main-retry.jsonl"
node eval/personal-acceptance/run.mjs $origin $target "$out/settle-retry.jsonl" settle "$out/main-retry.jsonl" "$out/followups-retry.jsonl"
node eval/personal-acceptance/assess.mjs "$out/review-retry" "$out/main-retry.jsonl" "$out/followups-retry.jsonl" "$out/settle-retry.jsonl"
~~~

Polling in settle has a ten-minute deadline. On timeout, repeat settle with a new output file and include the previous receipts. Keep the original logs so timing, errors and partial coverage remain visible.

If encoder availability changes during a live run, keep the original logs and record a repeat separately. The recovery phase lists each scope and attempts a description and member lookup for up to two groups per scope.

~~~powershell
node eval/personal-acceptance/run.mjs $origin live "$out/live-projects-repeat.jsonl" live-projects
node eval/personal-acceptance/run.mjs $origin live "$out/topic-recovery.jsonl" topic-recovery
~~~
