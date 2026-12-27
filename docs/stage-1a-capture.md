# Stage 1A capture qualification

On December 27, 2026, a Windows worker delivered visible turns from an installed Codex desktop thread to an isolated native Cortex API and PostgreSQL 16 archive on the Z440 over SSH. Both the worker and the API ran directly under Node. Production selection rules were untouched.

| Feed | Historical backfill | New or resumed turns |
|---|---|---|
| Codex desktop on Windows 11 | **Passed for one selected active thread.** All 48 visible source turns at the initial cutoff matched their archived native IDs, roles, text, and order. | **Passed for a resumed thread.** A new visible assistant turn arrived through the continuous worker. Restart and replay kept one copy. New-thread discovery and archived-folder coverage on the installed client remain unqualified. |
| Codex desktop on macOS | Unverified. The MacBook was offline during the drill. | Unverified on an installed Mac client. |
| Claude Desktop and cloud | Claude conversation ZIP fixture passed. A real account export from either desktop platform was unavailable. | Overlapping ZIP fixture passed. Live account changes and the manual request/download step remain unverified. |
| ChatGPT cloud | ChatGPT conversation ZIP fixture passed. No enrolled real account export was available. | Overlapping ZIP fixture passed. Cloud-only conversation capture and the manual export step remain unverified. |
| Codex cloud | Unverified. The current collector has no cloud transcript adapter. | Unverified. |

## Live receipt

Windows build 26100 ran Codex Desktop 26.1218.6710.0 with transcript writer 0.180.0-alpha.5.1. The collector enrolled a single existing transcript through a temporary hard link. Initial discovery delivered zero message bodies before chat selection. After backfill, the normal worker loop captured a new turn with its default 25-second policy watch. The Z440 import receipt was **2026-12-27 16:44:55.063 UTC** for native turn `msg_00bc02ccba5dd5f2016b3140753dcc87d0a2d70125d24e2a7a`. The complete drill took 29 seconds. The final health report recorded zero feed errors. After erasure the archive held zero turns and one title-free exclusion marker.

## Policy and recovery evidence

- Two native worker processes with separate credentials and checkpoints exercised Codex JSONL, Claude ZIP, and ChatGPT ZIP fixtures against a real API and PostgreSQL. Project inclusion admitted one chat, the individual exclusion kept its sibling out, and replay of overlapping snapshots produced one row per native turn.
- One worker disconnected and queued a fourth turn. Deselecting the chat preserved the three archived turns. On reconnect, the queued turn was discarded and a stale submission returned HTTP 409. Both workers acknowledged the current revision. Project erasure followed by replay left title-free exclusions and zero turns.
- The first bug sweep covered content visibility, including legacy Codex analysis events and ChatGPT reasoning recap records. The second covered reconnect ordering. A failed permitted upload now leaves its own spool entry retryable while newly excluded entries are purged. Acknowledgement follows policy application and checkpoint persistence.
- Attachment visibility, chat-file removal, and Hindsight projection cleanup passed in the database-backed integration tests with object-store and Hindsight test services. Live MinIO and Hindsight service cleanup, a physical Mac/Windows disconnect drill, and account-wide provider coverage remain open.

## Repeat the checks

Set `TEST_DATABASE_URL` to a disposable native PostgreSQL database and run `node --test test/capture.test.mjs test/worker.test.mjs test/sources.test.mjs`. For the opt-in installed-client check, also set `CORTEX_LIVE_THREAD_FILE` to the one approved Codex rollout and add a visible turn after the initial backfill. The test erases its archive copy and removes its temporary link. For a cross-host run, point `CORTEX_LIVE_API_URL` at an isolated API, use that API's database for verification, and supply matching `CORTEX_LIVE_ADMIN`, `CORTEX_LIVE_WORKER`, and unused `stage1a-<UUID>` account in `CORTEX_LIVE_ACCOUNT`.
