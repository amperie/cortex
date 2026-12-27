# cortex chat imports

## Z440

Use the existing PostgreSQL instance and a dedicated owner of the `cortex` database. The server creates its tables on startup. Set these Compose environment variables using your secret manager:

- `DATABASE_URL` points to the existing database (the container can reach the host as `host.docker.internal`).
- `ADMIN_TOKEN` is a random administrator secret, at least 24 characters.
- `WORKERS` is a JSON object mapping device names to distinct bearer tokens and allowed account identifiers, e.g. `{"w11":{"token":"<random device secret>","accounts":["codex-personal","claude-personal"]},"mac":{"token":"<different device secret>","accounts":["codex-personal","claude-personal"]}}`.
- `CORTEX_TAG` optionally selects a published commit SHA. The default tag is `latest`.

Run `docker compose up -d` and place the loopback listener on port 8080 behind your HTTPS reverse proxy or private tunnel. Open the root URL and enter the administrator token. Project choices apply to discovered and future members of that project. Deselect retains stored messages. Erase removes imported messages and titles from the live archive and leaves exclusion markers. Backups follow the operator's retention policy. This milestone has no Hindsight projection. For an export without project IDs the group is **Unassigned**: inspect its count before applying a group rule.

## Workers on Windows and macOS

Install Node 22 or newer and run `npm ci --omit=dev --ignore-scripts` in the checkout. Copy [the example config](deploy/worker.example.json) outside the repo and edit the server URL, checkpoint and approved roots. Use absolute paths; Windows paths in JSON require doubled backslashes. Remove unavailable feeds. Keep Claude and ChatGPT exports in separate dedicated folders and use distinct provider/account identifiers. Use the same identifier for the same account on both computers. The collector does not infer account ownership from files.

Run `node src/worker.mjs /path/to/worker.json --probe` for a read-only counts-only parse. For continuous sync provide `WORKER_TOKEN` in the worker environment and omit `--probe`. Use `--once` for a single pass. Keep config and checkpoint private and run one instance per checkpoint. Register the same command under the enrolling user's macOS LaunchAgent or Windows Task Scheduler for logon startup. The Linux worker image also accepts a config path; mount approved sources read-only and a separate writable checkpoint directory. Never mount an entire user profile.

The worker posts catalog metadata first, then only selected visible transcript text. It checkpoints successful files and wakes on policy updates. During network outages it can spool selected chats using the last downloaded policy. On reconnect it refreshes policy before replay, discards excluded items and retries permitted batches idempotently. Spool files contain chat text: keep the checkpoint and its sibling spool directory in an OS-protected user folder. Until the first policy download succeeds, leave source files in place for backfill. Counts printed by incremental runs are for files processed during that pass. ZIP or extracted conversation JSON is supported; extract ZIPs exceeding the 256 MiB limit into the approved folder. Stable provider turn IDs deduplicate overlapping exports. Text ingestion excludes tool payloads and does not import attachments. Project labels come from Codex working directories or supplied export project IDs; path aliases across machines can require separate selection.

## Coverage evidence

| Surface | Evidence in this implementation |
|---|---|
| Codex W11 desktop | Counts-only probe of an active desktop thread recovered a known user follow-up and its corresponding assistant reply from local completed items. Archive delivery is tested separately with fixtures. |
| Codex macOS desktop | Same local-file adapter. Native macOS CI tests use fixtures. Actual installed app/store access and live follow-ups require an enrolled Mac. |
| Claude Desktop and cloud | Personal account path uses user-supplied exports. Replay is automatic after the download arrives. No verified unattended account feed; Enterprise Compliance API is not implemented. |
| ChatGPT cloud | Supports conversation JSON/ZIP import. Account export requires user action; account-wide coverage depends on its contents. |
| Codex cloud | Local CLI exposes task listing/status/diff. These do not establish coverage of cloud-only transcripts. No cloud transcript adapter. |

To qualify a device, enroll a fixture project and add known visible messages before and after startup; keep cloud-only fixtures unopened on desktops. Record native IDs, observed messages, receipt and elapsed time before requesting an export. Then import an overlapping export twice. Compare full visible turns and counts. Check deselection during disconnect, requery the archive after erase, and replay the export. Keep chat contents, secrets and real exports outside the repo and container build context.
