# Separate Cortex workspace

The live-data workspace lives at /workspace. Keep /, /imports, the extension and all legacy assets available. The visual references and user tasks in [UI guidelines](ui-guidelines.md) govern the build. Data in the mockups is never an application fallback. No deployment or default switch.

## Delivery order

Each numbered stage is a single review unit. Finish both sweeps, fix defects and run distinct desktop and narrow browser journeys against an isolated Node API and PostgreSQL before advancing.

1. Search and shared shell. Choose a workspace, retrieve and inspect original text, filter by source and inferred knowledge, select evidence and edit context.
2. Ask. Start from text or selected evidence, inspect citations and distinguish missing synthesis from an answer.
3. Explore. Browse scoped material through six task-specific views and return from a source without losing focus.
4. Projects. Resume a project, distinguish decisions from hypotheses, gather a working brief.
5. Ideas. Capture and revise notes with linked sources and recover prior wording.
6. Ingest. Check a live import, monitor work, preserve schedule semantics and configure agents.
7. Admin. Review services, model routes, graphics hardware, agents, schedule and connections.

Sweep A checks scope, identity, evidence and side effects. Sweep B checks recovery, navigation, accessibility and narrow layouts. Repeat on the combined candidate, run all journeys again and inspect rendered desktop and mobile views for visual hierarchy, clipping, readable source attribution and task fit.

## Component boundaries

The shell owns navigation, scope, request lifetime, evidence inspection, selection and context. Each tab uses shared safe DOM primitives, task language and theme variables. The API remains authoritative for access and saved operations. Display missing information explicitly. No raw payload panels. Keep question text, source material and credentials out of URLs. Audit results and limitations are recorded alongside this plan.

## Review record

Each row records the two review passes and the workflow exercised in Chromium at 1440 and 390 CSS pixels. These are developer checks using a disposable database. The two sizes share the same task script.

| Stage | Scope and correctness | Recovery and layout | Browser journey at both widths |
| --- | --- | --- | --- |
| Search | Exclude current project before ranking, separate inferred labels | Place query before collapsible filters | Inspect and pin, empty search, other projects |
| Ask | Check pinned excerpts and reject incompatible restrictions | Clear progress on failure, clarify submit target | Ask, inspect fallback, recover from unavailable investigation |
| Explore | Disclose comparison selection and traversal limits | Readable source names and mobile list | Visit all six views and descend to supporting material |
| Projects | Limit activity to working project, flag inferred decisions | Include references in editable brief | Review activity, prepare context, switch projects |
| Ideas | Reject stale revisions and missing passages | Check linked sources and draft replacement | Save, revise, inspect history, reload and switch projects |
| Ingest | Bind stop to active live request and stop at source boundaries | Preserve focus while polling and remove stale queue messages | Save schedule, queue and cancel, open agent settings |
| Admin | Distinguish global services and workspace connections | Handle absent telemetry and narrow navigation | Check encoder, switch workspace, refresh and reopen schedule |

Combined review isolated late page responses, included empty configured workspaces, fixed skip navigation and removed contradictory ingest states. Reviewed dark screenshots of all tabs at both widths. Checked page width in both themes and keyboard skip focus. The post-fix suite passed 14 of 14 runs. Eleven focused Node tests passed with PostgreSQL, covering evidence, manual import, live reset, database selection and delete guards. See [browser test](../test/workspace_browser.py) for setup. Use a disposable environment and an installed Chromium.

## Host monitoring and safe stops

The installer adds `cortex-container-monitor.service` under the stack lifecycle. It reads rendered Compose service names, excludes optional profiles and one-off containers, and checks the two projects every 15 seconds. Only service names, stack names, state and observation time go into the atomic `replay-control/containers.json` snapshot. Docker access stays on the host. Admin reads `GET /api/containers` on the live database and refreshes the container section without disturbing model edits. Observations older than 60 seconds expire. Running alone does not verify application health. For missing readings check the monitor journal, Docker permissions and the shared control directory.

Manual live imports stop cooperatively. Saved documents, GitHub repository writes and mounted Drive imports check between items. A partial repository scan preserves the presence of unvisited files. Waiting agent requests retain received outcomes and defer unacknowledged chats. Other sources may finish a download, capture, transaction or complete source before stopping. Completed writes remain and indexing still runs. Scheduled and snapshot imports are outside this control.

The expanded fixture passed 14 browser runs with model settings, GPU commands, expired and fresh container reports. The backend suite passed 24 Node tests with disposable PostgreSQL and synthetic providers. Python tests cover monitor output and stopping a waiting agent. The Linux service wrapper and installer were syntax checked only.

## Remaining validation

Search classification accuracy on personal data remains unverified. Project summaries and hierarchy cover returned records only. Context is session state. Ideas require migration 0070. Investigate was disabled in the fixture. Independent UX review, extension author testing, a full accessibility audit, live Docker and systemd operation, GPU handoff, agent installation, provider calls, long-running live imports and external connector sync remain unverified. Keep classic access available.

## Compact workspace standard

The approved [compact Knowledge graph](ui-reference/compact.png) supersedes older mockups for spacing, typography and surfaces across /workspace. Keep their task flows. Use a 43 px desktop header, compact scope row, flat underlined navigation, 13 px body, 12 px metadata, 15-17 px headings, 28 px controls and 4 px control corners. Use 4-8 px gaps within a task and 10-14 px between groups. Separate rows with fine rules. Use blue for actions and selection, gold rings for graph matches. Preserve text labels, visible focus, contrast and both themes. At narrow widths stack columns and keep touch controls at least 40 px high. Keep classic routes independent.

- **Search.** Use a flat search form above the filter rail and evidence list. Collapse options on phones. Preserve transcript context in the source drawer.

- **Ask.** Use a resizable question field, an evidence scope rail and compact answer history. Keep citations and failure recovery visible.

- **Projects.** Keep activity, decisions, open questions and knowledge together with a resume-work rail. Preserve original project IDs for scope and export.

- **Ideas.** Show saved ideas beside the draft on desktop. Stack the saved list below the draft on narrow screens. Keep linked evidence and revisions readable.

- **Ingest.** The source picker and selection occupy the primary pane. Run status and agent setup share the secondary column. Preserve start, stop, preview and default schedule actions.

- **Admin.** Show system health and model routes next to scheduled runs, agents and source connections. Keep classification coverage and review scope aligned.

- **Explore.** Separate the selectable passage rail, graph and selected evidence. Follow evidence with connection reasons and context. Keep a compact list and graph toggle in Hierarchy and preserve keyboard navigation.
