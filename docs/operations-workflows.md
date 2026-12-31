# Ingest and Admin workflows

Design proposal for the [Cortex UI standard](ui-guidelines.md). These are the first two operational tabs. Research navigation remains open. The [interactive prototype](ui-reference/operations.html) uses synthetic data, simulated progress and in-memory settings. Open it locally from the checkout. Reload resets the example. Nothing connects to a workstation, downloads an installer or changes a database.

| When I need to… | Start here | Success looks like |
| --- | --- | --- |
| Bring yesterday's chats and one repository into memory | Ingest | I know exactly what was included and when it became searchable. |
| Repeat those choices automatically | Ingest → Save as default scheduled ingest | Admin shows the same sources, cadence, enabled state and next run. |
| Get a new workstation contributing material | Ingest → Configure & download agent | I can install it and see its first contact in Admin. |
| Find out why a source is stale | Admin | I can distinguish a missed scan, a disconnected account and a failed import. |
| Check whether Cortex can answer and index | Admin | I can see which service or model is unavailable and which work it affects. |

## Ingest — what should Cortex import now?

[Ready view](ui-reference/ingest.png) · [Running view](ui-reference/running.png)

**Scope.** Show the active workspace and live database at all times. Remove destination selection, new database naming and saved-run recovery from this tab. Keep saved-database testing and recovery available through separate tooling. Switching workspaces must never carry selections into another account.

1. **Choose sources.** Keep selections across groups. Show selected and available counts, search within long lists, refresh inventory and distinguish an empty list from offline or denied access. Show unavailable selections with reasons. Do not silently drop them.
2. **Review.** Preview selected items across groups, exclusions, estimated volume when known and unavailable agents. Check sources without importing. Make the difference between selecting listed items and subscribing to future items explicit.
3. **Start ingest.** Capture a fixed selection for the manual run. Disable duplicate starts. Changes to the draft apply to later runs. Starting a run never changes the scheduled default.
4. **Follow progress.** Show the run origin, start time, elapsed time, current source, stage, last update and completed count against a known denominator. Separate scanning, uploading, importing, indexing and searchable results. Show waiting, skipped, failed and deferred items with reasons. Use an indeterminate indicator when totals are unknown. On interrupted updates show last known progress and reconnect by run ID. Never infer success from silence.
5. **Stop ingest.** Confirm the target run and explain that completed imports remain. Request cancellation, show stopping until acknowledged, then list completed and unfinished work. If completion wins the race, report the actual result. Stopping a run leaves agent services and future schedules alone. Offer targeted retry or indexing retry where supported.

| Source | Selection and context |
| --- | --- |
| Conversations | Provider, device, project, date and individual conversation. Distinguish current chats from all current and future chats. |
| GitHub | Owner, repository, branch and connection state. |
| Watched folders | Device, path, content type, enabled state and last successful scan. |
| MLflow | Tracking server and searchable experiments. Preserve supported filters. |
| Google Drive | Connected account and folder subtree. Display the selected paths. |

### Make this the default

Use one source picker for manual and scheduled work. A separate **Save as default scheduled ingest** action compares the draft with the workspace's saved selection. Show additions, removals, filters, future-item rules, frequency and enablement before replacing it. A one-time selection must never silently become an all-future rule. Flag anything that cannot be scheduled. Preserve existing group rules when reopening an existing schedule.

The current [schedule service](../src/ingestion/schedules.mjs) allows one schedule per workspace at 15 minutes, 1 hour, 12 hours, 24 hours or 7 days. **A changed, enabled schedule is due immediately.** Warn before saving. Due does not mean started. Show the server's next run with timezone and surface conflicts with active work. Reject stale revisions and offer to reload for comparison. After success refresh Admin from the same saved record. A failed save leaves the draft intact.

### Set up a workstation

Select or enroll a device, confirm workspace and server, choose paths, scan interval, enabled sources and start-at-login behavior. Save settings before offering the matching configured Windows/macOS ZIP. Invalidate the download on unsaved edits. Keep platform install, status, start, stop and uninstall instructions with the package. Offer the existing scan and upload request separately. An offline agent can receive it later. A requested scan is not a completed ingest.

## Admin — is Cortex working and what is connected?

[Admin view](ui-reference/admin.png)

Lead with an actionable exception, its effect and the last check time. Keep normal rows compact. Unknown or stale telemetry must stay visible. Restrict administrative data and actions to authorized users and omit secrets.

| Area | What the operator should see and do |
| --- | --- |
| Backend components | Inspect individual containers, API, database, worker, encoder and local model. Distinguish process state from a successful readiness check. Show last probe, failure reason and affected operations. |
| Models & GPUs | See loaded models, device assignment, memory usage and task routing. Retain existing routing controls behind task details. |
| Installed agents | List devices that checked in recently, with workspace, OS, last contact, expected interval and latest scan outcome. Proposed default window is 24 hours. Mark overdue devices separately. Offer older and never-seen enrollments for troubleshooting. Open the matching configuration in Ingest. |
| Ingest schedule | Show workspace, enabled state, selection, cadence, last result, next due time and timezone. Show running work and recent outcomes separately. Edit through Ingest using the saved selection, warning before replacing a dirty draft. |
| Connections | List watched folders by workstation, GitHub repositories and branches, Google Drive accounts and paths, and MLflow servers. Show last successful contact, access issues and recovery actions. Distinguish connected inventory from selected sources. |

## Review boundary

Existing building blocks include the [manual picker and agent settings](../src/web/manual-ingest.js), source checks, retries and per-workspace schedules. The new layout, shared draft, coordinated stop behavior and unified service status are design targets. Confirm telemetry and runner cancellation contracts before implementation. The mock demonstrates individual selections, a timed run, stop confirmation, schedule replacement and agent setup. It does not implement the full error matrix, deployment checks or downloads.

Acceptance walkthrough: select two groups, start a run, change the draft, stop, and verify the original run retains its scope. Save the revised draft and reopen it through Admin. Repeat with a stale revision, an offline workstation and a missing source. Verify keyboard return after dialogs, narrow layouts, both themes and that live-only scope remains visible.
