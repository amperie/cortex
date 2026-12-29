# Stage 1A capture qualification

The qualification results below describe particular feeds and fixtures. The later production comparison corpus includes 51 real Codex chats across four projects. Claude Desktop installation alone does not establish readable transcripts. Track export-reader fixture coverage and actual enrolled conversations separately when reporting feed coverage. See the [real replay baseline](acceptance-testing.md).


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

## Watched export folder contract

Use **Admin → Watched export folders** in the live database to choose an enrolled worker, workspace, adapter and folder relative to the worker inbox (for example, `franki/claude`). Enable or pause each folder there. Pausing takes effect on the next policy check and preserves imported records. Normal chat selection rules still apply.

On the worker, set `inboxRoot` in its configuration or set `CORTEX_INBOX_ROOT` to an absolute directory. Linux defaults to `/mnt/cortex-inbox`. A read-only SMB mount at that path works with periodic scans. Keep the worker checkpoint on writable local storage. Workers poll for folders in their existing feed accounts. For a dedicated inbox worker, configure `"feeds": []` and list its enrolled workspaces in `inboxAccounts`. Run the worker continuously to pick up later deliveries.

- Configure each feed with a workspace/account, a source adapter and a directory root. Separate Claude and ChatGPT exports into different folders even when they share an SMB mount. Other sources can use the same delivery pattern when their adapter supports the incoming format.
- For Claude Team, drop the downloaded ZIP or extracted `conversations.json` into the configured Claude folder. Request and drop a fresh snapshot whenever newer chats are needed. Use a unique ZIP filename or a dated subdirectory for each delivery. Cortex discovers the file on its next scan.
- Publish complete files by copying to an unrecognized temporary name such as `export.zip.partial`, closing the file, and renaming it to its final name in the same directory. For unpacked exports, stage outside the scanned tree before moving the completed directory into place.
- Apply the normal selection policy and use native conversation and turn IDs across overlapping drops. Replaying the same snapshot must add zero duplicate turns. A failed read must remain retryable. An unavailable mount must surface as an unavailable feed and preserve prior imports and checkpoints.
- Qualify a mounted share by dropping a snapshot from another machine, replaying it unchanged, delivering a newer snapshot with an edited turn, and disconnecting and reconnecting the mount. Verify the exact source IDs, the edit, the skipped duplicates, and recovery after reconnect.
