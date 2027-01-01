# Find a discussion, result, or implementation

**Approved task map.** Choose a workspace and project; find what was discussed or learned; inspect the relevant exchange, report, run, or file; open the cited evidence; return to the same search. Administration covers correcting an attribution and choosing a folder default. Original source grants, workspace, database, and model-destination policy govern every read. A classification changes filing, never access.

| Stage | Deliverable | Sweep A | Independent angle for sweep B |
|---|---|---|---|
| 1. Source contracts | Distinguish evidence kind, origin, filed project and native reference. Keep source version and attribution basis. GitHub includes code, docs and metadata-only entries. MLflow includes tracking runs and measurements. Folder defaults yield to authored note types. | Check native schemas, provenance and revision behavior | Mixed repositories, unknown formats, malformed declarations, ambiguous and missing links |
| 2. Chats and backfill | Use the original chat project by default; classify a user exchange and its replies when the subject changes. Cite the exchange and preserve the original conversation. Existing authorized chats enter the same processing path as new imports; remaining work and unavailable inference remain visible. | Verify A→B→A, edits, idempotence, branches, and references to exact turns | Revocation, cross-workspace leakage, stale model responses, interruption/retry, owner corrections |
| 3. Queries | Use the same typed result and detail contract in REST and MCP. Filter attributed project and check current source grants independently. Distinguish a report's citation from a run's recorded revision. | Compare native records and classifications across entry points | Reopen stale results, replay links after revocation, test incomplete and incompatible evidence |
| 4. Workspace | Search by task or project and open evidence in place. Provide defaults and review under administration. Distinguish pending, unavailable, empty, and inferred states. | Usability and layout audit at desktop and narrow widths; keyboard checks | Independent user-task audit, including recovery, evidence traceability and visibility of implementation details |
| 5. Release qualification | Run end-to-end journeys on disposable data, separately audit the full result, fix issues and rerun affected suites plus the complete journey. | Automated database, worker, MCP and browser checks | Independent final journey and regression sweep |

### Using classification

Open **Find**, select a project and browse by content. Open a match for its source and filing basis, exact conversation turns or document text. Use **Ask about this evidence** to carry the available passages into a question. In Settings, review project suggestions or set a watched folder's default content type. A Markdown note's explicit type takes precedence over its folder default.

The migration queues retained live chats. New and edited turns enter the same queue automatically. Local inference requires the configured chat-summary model and `CORTEX_LEASED_CHAT_URL`. Without inference, chat exchanges remain accessible under their source project. An unassigned document can receive a provisional project suggestion based on its title and a bounded first-page excerpt. Owner decisions persist across content revisions.

For a registered, ready saved ingest, run `node deploy/backfill-chat-exchanges.mjs ingest_NAME 100` with the application's configuration and control `DATABASE_URL`. The final argument bounds work per invocation. Repeat for that bank and inspect the returned processing-status counts. Saved banks are maintained individually.

Keep model labels provisional until the [personal corpus evaluation](knowledge-classification-evaluation.md) measures them against held-out annotations. No production replay, migration or deployment is part of branch qualification.
