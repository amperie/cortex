# Cortex operator guide

The [architecture diagram and API/MCP reference](../README.md) describe the deployed components, request paths, and client interfaces.

In the workspace, open **Explore → Topics** and choose **Discover topics** to find related evidence within the current search scope. Adjust similarity for tighter or looser groups, or expand **Discover a topic hierarchy** to compare broad, middle, and narrow groups in a tree or graph. Opening the tab restores saved topics. Discovery uses the configured encoder; a naming failure still leaves the evidence groups available to inspect.

Open **Guidance** to preview the architectural and coding advice an agent would receive for a project, inspect sources or edit owner-managed standards. MCP clients use `get_guidance` with the same project brief and task. See the [reference set, enrollment and qualification notes](guidance-reference.md).

Cortex turns imported chats, documents and experiment records into searchable passages and linked knowledge groups. In the navigator, choose a database in Overview, search or browse saved topics in Explore, and use Compare to inspect changes between ingests. Ask the results answers questions about a selected set and links claims back to the original passages. See the [query workflow](query-execution.md), [result-set requirements](result-set-requirements.md) and [replay guide](acceptance-testing.md).


[Technical architecture](memory-system-technical-architecture.md) · [Staged implementation plan](implementation-plan.md) · [Extension listing](store/listing.md) · [Extension privacy policy](store/privacy.md)

## Running a one-time ingest

For a saved workstation chat ingest, select its database under **Resume a saved chat ingest** and click **Check progress**. Cortex counts completed chats against the original selection in that database. **Resume unfinished chats** opens the same database for writing, rechecks those markers, and sends the remaining IDs to the workstation. The progress display shows the last confirmed activity and estimates upload time after five chats have finished, at least a minute has elapsed, and the workstation is still reporting progress. In the Windows agent log, look for capture.picker_started, capture.picker_batch, and capture.picker_finished. Batch messages record successful writes at most once every 30 seconds. Indexing follows the upload.


In **Ingest → Workspace name**, choose the source account, enter its display name, and select **Save name**. Cortex stores the name centrally for existing and future runs. Clear the field and save to restore the account ID. Source grants, project names and citation links continue to use their original identifiers.


Open **Ingest** and choose a destination. **New ingest database** starts with an editable timestamped name. **Live database** uses the existing archive and its chat import rules. A run never replaces a named database. The button queues one request on the host and shows its current source, destination and outcome. Periodic ingestion schedules keep their existing settings.

**Select available collections** checks reachable collections eligible for bulk selection. You can filter archived PDFs and web captures by title. Choose live Drive folders, GitHub repositories, and MLflow experiments individually. Each experiment includes runs and metric history.

The picker opens with an empty selection. Browse the live Drive tree and select the folders you want to ingest. Each selection includes its descendants. Frozen replay inputs are managed separately from the manual picker.

Choose **Refresh sources** to discover conversations in enrolled Codex folders and ChatGPT or Claude export inboxes. Expand **Choose conversations** to search titles and check individual chats. Checking the collection selects every discovered chat in it. **What will be imported** summarizes the selection.

On the Z440, place a ChatGPT export ZIP or its extracted `conversations.json` files in `~/cortex/imports/inboxes/chatgpt/`, then refresh. Discovery reads the export and lists titles and message counts before you choose which conversations to import.

For **Local Codex chats**, expose the Windows Codex `sessions` and `archived_sessions` directories read-only as those two subdirectories of `/mnt/cortex-w11-codex` on the ingest host. Include a read-only `session_index.jsonl` there for saved conversation titles. Use a dedicated parent directory containing just these inputs. Set `localCodex.mountPath` to use another location. Refresh sources, expand a project, and check individual conversations. Archived chats carry an Archived label.

**MLflow experiments** queries the tracking servers in `syncSources` on refresh. Select an experiment by name to import its runs and metric history. Previously enrolled experiments retain their configured parameter and metric filters. Newly discovered experiments include all recorded parameters and metrics. **MongoDB collections** lists the separately configured research-state collections.

Additional tracking servers are listed in `mlflowTrackers`. **NURESA Databricks** uses the `databricks` tracking URI. Set `DATABRICKS_HOST` to the HTTPS workspace URL and `DATABRICKS_TOKEN` to a token with experiment read access in the ingest host's Cortex `.env`. Refresh sources to list the experiments visible to that token and select which to import.

**Check sources without importing** checks the selected conversations, source files, worker access, and destination. A new database requires a working `CORTEX_PROVISION_DSN`. Live imports honor existing project and chat exclusions. **Run ingest** repeats the checks before writing. A successful check describes source availability at that moment. The run reports its own completion and indexing status.

On the Z440, mount a read-only share of W11’s `I:\My Drive` at `/mnt/cortex-w11-my-drive` before starting Cortex. Both the manual ingest service and the API need read access. The default deployment binds this directory into the API container read-only. If you choose a different mountpoint, update both `personalDrive.mountPath` and the server volume in `config.yaml`. An empty or unavailable mount appears offline. The picker reads the live directory tree and requires no snapshot publication. Shortcuts and Google-native pointers are cataloged as metadata when their folder is ingested.

### GitHub repositories

Set CORTEX_GITHUB_TOKEN in the server’s private .env file. Under **Ingest → Connect GitHub repositories**, select the workspace and choose **Connect with server token**. The token needs metadata and contents read access to the repositories you intend to import. Cortex stores the repository inventory and reads the credential from the environment. Refresh the inventory after changing repository access.

Select repositories and use the same check, live database, and new database controls as other sources. Each import reads a snapshot of the default branch. File citations link to that exact commit. UTF-8 files up to 1.5 MB contribute text. Binary and larger files contribute their paths and links. The importer accepts archives up to 128 MiB, 50,000 files and 256 MiB of extractable content. Re-importing updates files by repository ID and path and marks removed files absent. [GitHub App device flow](https://docs.github.com/en/apps/creating-github-apps/authenticating-with-a-github-app/generating-a-user-access-token-for-a-github-app)

## Manual Z440 installation

Deliver changes by pushing the release commit to Git. Run the installer locally on the host from a clean checkout containing that commit on an origin remote-tracking branch. Use `./cortex.sh up` and `./cortex.sh down` to start and stop the stack through `cortex-stack.service`.

The Z440 deployment enables `CORTEX_NO_AUTH`. LAN and Tailscale clients have full Cortex access, including administrative operations. Open [Cortex over Tailscale](http://z440.tailc9c279.ts.net:8840/). The proxy listens on the configured private addresses, and the backend listens on loopback. Cortex MCP clients can omit `CORTEX_TOKEN`; workers can omit `WORKER_TOKEN`. Keep the existing Drive encryption key (or its legacy `ADMIN_TOKEN` value) to read stored Google credentials.

Run these commands as the existing Cortex service user. Use a Git checkout in `~/Programming/cortex` and keep the deployed configuration, secrets, corpora and databases in their existing locations. To create the checkout once, run `git clone --branch main https://github.com/amperie/cortex.git ~/Programming/cortex`. If the checkout already exists on the integration branch, run `git -C ~/Programming/cortex switch main`.

```bash
cd ~/Programming/cortex
git pull --ff-only origin main
./cortex.sh install
./cortex.sh status
```

Keep one mode-0600 `.env` beside `cortex.sh`. For an existing installation, merge the assignments from the former worker, Hindsight, connector and provisioning files into that file before reinstalling. Keep each variable once and use shell-compatible assignments. The worker uses `WORKER_TOKEN`, Hindsight uses `HINDSIGHT_API_DATABASE_URL`, Mongo sync uses `CORTEX_NURESA_MONGO_URI` by default, and provisioning uses `CORTEX_PROVISION_DSN`. Installed services read credentials from the same checkout. The installer keeps a pre-update copy at `~/cortex/rollback/before-<commit>.env`. During migration the installer contacts the old user manager through its standard socket, even from a shell with a stale bus address.

Install takes Cortex offline before building images or migrating the database. It stops schedules first, then jobs, inference, the encoder and both Cortex Compose projects. Every installation leaves ingestion timers, replay activation and ingestion jobs disabled. If a build or migration fails, fix the error and rerun install.

The installer targets the provisioned Z440. It uses the existing PostgreSQL database, pgvector, Compose definitions, Hindsight settings, Python environments, models and source credentials. Run it as the existing service account with Docker access. The installer prompts for sudo to manage system-wide unit files and services. It archives the checked-out commit under `~/cortex/releases`, builds matching server and worker images, and runs pending migrations against the configured application database before switching the server. The server image packages the HTML, JavaScript and CSS directly. Saved ingest databases retain their existing schemas.

Install registers the Compose stack, inference controller, encoder, scheduled workers and replay handler under /etc/systemd/system. The units run as the installing account. Only `cortex-stack.service` is enabled at boot. It starts the encoder and local model. Stopping the stack stops its helpers, running jobs and schedules. The installer disables and archives the retired user units and their drop-ins under ~/cortex/rollback. Use `systemctl status cortex-stack` to inspect the system service. Run `./cortex.sh help` or `./cortex.sh -h` for the command list. For manual ingestion control, keep the import, connector and index timers and replay path disabled. Check the running installation at [Cortex on the Z440](http://z440.lan:8840/).

```bash
sudo systemctl disable --now cortex-stack
sudo systemctl enable --now cortex-stack
systemctl status cortex-stack
```

Stop shuts down the schedules, jobs, model, encoder, API, LAN proxy and Cortex Hindsight stack. Start brings up the core services and resumes only enabled schedules. The shared PostgreSQL server, object storage and workers on other machines have independent lifecycles. Use `journalctl -u cortex-stack.service` for Compose startup failures and the matching service journal for native jobs.

Use `sudo systemctl stop cortex-stack` or `sudo systemctl start cortex-stack` to change the running state while preserving the boot setting.

The optional `cortex-source-sync.timer` schedules the MLflow/Mongo connector. In `~/cortex/config.yaml`, put each enrollment under `syncSources` and set the YAML boolean `enabled: true` only for sources to import. To reuse an older enrollment, move its entry from `nuresaSources` to `syncSources`, preserving the account, project and connector settings. Missing flags and legacy entries are inactive. With the stack running, use `sudo systemctl start cortex-source-sync.service` for one pass or `sudo systemctl enable --now cortex-source-sync.timer` for recurring passes. Installation disables ingestion again.

## Maintenance

Use [config.yaml](../config.yaml) for application settings. The API, MCP server, GPU controller, encoder and named capture workers select it with `CORTEX_CONFIG`. The Z440 installer imports existing model routes and source profiles on the first migration and preserves the host file on later installs. Supply passwords, API keys and device tokens through the service environment. Import selections, local inference On/Off, leases and checkpoints are live state.

In **Explore → Graph**, **Source hierarchy** follows containment and file ownership one level at a time. Choose **All relationships** for the neighborhood graph. **Knowledge hierarchy** rolls up saved groups by project and category. Use **Level** to jump directly to groups or cited passages, or expand a project, category, and group in sequence. Counts on expansion buttons refer to distinct immediate children.

Open a saved ingest with `#maintenance` to go directly to its review queue. In Explore, **Open original file** opens a separate preview tab for PDFs, supported images, text, and notebook cells. **Open original conversation** displays the archived messages in a separate tab. Unsupported binary formats download.

Automatic scheduling defaults to off, including for enrolled scopes. Open **Maintenance**, select an imported workspace and project, and choose **Run maintenance now** to start or resume a full sweep. The queue refreshes when the run finishes. Deferred items retain their retry deadlines. To enable the recurring schedule later, set `settings.CORTEX_MAINTENANCE_SCHEDULE` to `true` and restart the server.

Ready ingests discover maintenance scopes from their imported chats, documents and structured datasets whenever the queue opens. Documents without a project appear under **Unassigned**. Manual sweeps require no enrollment. Entries in `maintenanceScopes` can supply project-specific goals and opt scopes into recurring maintenance when scheduling is enabled.

Open **Maintenance**, choose **Open review queue**, and select the scope. Expand an individual proposal to inspect the source evidence and proposed effect before approving or denying it. The approved filter offers **Reverse**. Decisions affect the default Explore record projection. The source archive, passage search and scientific evidence tools still return original evidence. Historical proposals with withdrawn evidence omit their rationale and excerpts.

Cortex checkpoints a full sweep per scope in PostgreSQL and starts another one day after completion. The hourly changes pass prioritizes revised records and neighbors. Each scheduling cycle reserves up to twelve assessments for the full sweep and four for changes. An unavailable model defers the item for five minutes. The queue reports the last full sweep's coverage and skipped or deferred count.

## Z440

For Google Drive ingestion, see [Pull files from Google Drive](google-drive-connector.md).

Use the existing PostgreSQL instance and a dedicated owner of the `cortex` database. The server creates its tables on startup. Set these Compose environment variables using your secret manager:

- `DATABASE_URL` points to the existing database (the container can reach the host as `host.docker.internal`).
- `ADMIN_TOKEN` is a random administrator secret, at least 24 characters.
- `WORKERS` is a JSON object mapping device names to distinct bearer tokens and allowed account identifiers, e.g. `{"w11":{"token":"<random device secret>","accounts":["codex-personal","claude-personal"]},"mac":{"token":"<different device secret>","accounts":["codex-personal","claude-personal"]}}`.
- `CORTEX_TAG` optionally selects a published commit SHA. The default tag is `latest`.

Install the release with `bash cortex.sh install` and open the browser origin configured in the root `config.yaml`. Project choices apply to discovered and future members of that project. Deselect retains stored messages. Erase removes imported messages and titles from the live archive and leaves exclusion markers. Backups follow the operator's retention policy. Enrolled messages can also be projected to Hindsight as described below. For an export without project IDs the group is **Unassigned**: inspect its count before applying a group rule.

## Workers on Windows and macOS

On the private Z440 deployment, use **Ingest → Add a workstation** to assign a new device name such as `mac` to a workspace. It then appears in Agent settings and the watched-folder editor. Bearer-authenticated deployments enroll worker credentials through their server grants.

Open **Ingest → Download the Cortex agent** and extract the ZIP to a permanent directory. The JavaScript worker includes its package dependencies and requires Node.js 22.15 or later. On Windows, run `.\windows-agent.ps1 install` in that directory to register a per-user logon task and start it. Use `.\windows-agent.ps1 status`, `start`, `stop`, or `uninstall` from the same directory. From any PowerShell prompt, `Get-ScheduledTask -TaskName 'Cortex Windows Agent'` shows its current state. The bundle defaults to the W11 device and workspace.

Choose the enrolled workstation and workspace in **Ingest → Agent settings**. Save its settings before downloading. The package includes the server URL, identity, checkpoint location and logon preference. Download again and reinstall for changes to those bootstrap settings. The running agent picks up changes to its Codex home, inbox, scan interval and enable switches at the next poll. On macOS, download the package for the Mac enrollment and run `sh mac-agent.sh install`. Use `sh mac-agent.sh status`, `start`, `stop` or `uninstall` to manage the per-user LaunchAgent. On either platform, `node src/worker.mjs worker.json` runs in the foreground.

### Configure automated ingests

Open **Ingest → Configure automated ingests**, choose the workspace and frequency, then select **Include all current and future chats** or pick sources individually. Expand a source group to include every current and future source of that type, or select individual libraries, chats, repositories, experiments, or folders. Unassigned chats are included by the all-chats switch. Explicit chat and project skips and erasures take precedence.

**Save schedule** applies the selections to the live database. The scheduler checks for due work every minute while the stack is running. The first enabled run is due immediately. The next interval starts when the run finishes. Workstation folders wait for the enrolled agent to scan them. Saving a paused schedule stops automatic capture for that workspace; manual ingests remain available. Workspaces without a saved schedule keep their existing capture settings.

Refresh the Ingest source list after the first scan. **Codex library on w11** lists conversation metadata by project, including archived sessions. **Untitled** groups threads Codex marks as projectless and sessions without a recorded project directory. Select individual chats or use the group’s Select all and Clear selection buttons. A submitted ingest waits for the agent to upload the selected conversations directly to the destination. Selecting chats authorizes their import for this run. The live preview lists explicitly skipped chats and projects and erased chats. The server checks those exclusions again during capture. Background capture still requires a saved Include rule. The picker retains the last reported catalog when the workstation is offline.

In **Configure watched folders**, enter an inbox-relative folder, or choose **Files and folder metadata** and enter a full Windows folder path such as `E:\Programming\md_files`. A full path is read on the enrolled Windows worker. Refresh its installed agent package after upgrading Cortex to enable full-path scanning. The default inbox is `Cortex Inbox` in the user’s home directory. Choose a different inbox under Agent settings to monitor its subfolders. **Files and folder metadata** uploads each new or changed original up to 24 MiB. UTF-8 files up to 1.5 MB contribute searchable text. Other files retain their original bytes and filename. Each file inherits the applicable ancestor `metadata.md` descriptions and project/idea fields. The managed agent polls every 25 seconds by default. Folder status shows the last scan and error count.

Install Node 22 or newer and run `npm ci --omit=dev --ignore-scripts` in the checkout. In [config.yaml](../config.yaml), edit the named entry under `workers` to set the server URL, checkpoint and approved roots. Use absolute paths; YAML single-quoted paths accept Windows backslashes. Remove unavailable feeds. Keep Claude and ChatGPT exports in separate dedicated folders and use distinct provider/account identifiers. Use the same identifier for the same account on both computers. The collector does not infer account ownership from files.

Set `CORTEX_CONFIG` to the YAML path and `CORTEX_WORKER_ID` to the worker name. Run `node src/worker.mjs --probe` for a read-only counts-only parse. For continuous sync provide `WORKER_TOKEN` in the worker environment and omit `--probe`. Use `--once` for a single pass. Keep config and checkpoint private and run one instance per checkpoint. Register the same command under the enrolling user's macOS LaunchAgent or Windows Task Scheduler for logon startup. The Linux worker image also accepts a config path; mount approved sources read-only and a separate writable checkpoint directory. Never mount an entire user profile.

The worker posts catalog metadata first, then only selected visible transcript text. It checkpoints successful files and wakes on policy updates. During network outages it can spool selected chats using the last downloaded policy. On reconnect it refreshes policy before replay, discards excluded items and retries permitted batches idempotently. Spool files contain chat text: keep the checkpoint and its sibling spool directory in an OS-protected user folder. Until the first policy download succeeds, leave source files in place for backfill. Counts printed by incremental runs are for files processed during that pass. ZIP or extracted conversation JSON is supported; extract ZIPs exceeding the 256 MiB limit into the approved folder. Stable provider turn IDs deduplicate overlapping exports. Transcript ingestion excludes tool payloads. The collector can also upload supported attachment originals resolved from approved sources. Project labels come from Codex working directories or supplied export project IDs; path aliases across machines can require separate selection.

## Markdown source folders

Set `inboxRoot` to an existing absolute directory on the capture worker and enroll the workspace through `inboxAccounts` or an existing feed. Under **Admin → Watched folders**, choose the worker and workspace, select **Markdown notes**, enter an existing folder relative to that inbox and an optional source origin, then enable it. The running worker scans automatically. Use `--once` for an immediate scan. The inbox can be mounted read-only.

For a source rooted at `notebooks`, the note `Quorum/Transfer/Experiments/trial.md` belongs to project **Quorum**, idea **Transfer**, and subfolder **Experiments**. Root-level files have no assigned project or idea. Each document keeps its source, complete relative path, ordered folder names, and UTF-8 Markdown text. Use the source hierarchy to browse and the Import inventory to search origins and paths. Both `.md` and `.markdown` are accepted, up to 1.5 MB per file. Directory links are skipped.

A complete scan reconciles enabled Markdown folders together for each worker and workspace. Renames and moves update the document and its project, idea and hierarchy. A file removed from all scanned folders retains its text and last known path. If a source root itself moves, edit its existing watched-folder entry. An inaccessible configured root or unreadable note leaves the last completed scan intact. Disabling a source pauses reconciliation for it.

Identity matching uses the filesystem identity, then the previous location, then a unique content match. For a note that will be copied between filesystems and edited during the move, give it a stable identifier in its opening Markdown front matter, for example `cortex_id: transfer-method` between two lines containing `---`. Use a different identifier for an independent copy. Duplicate explicit identifiers cause the scan to fail for review.

### Folder descriptions and filing

Place a UTF-8 file named `metadata.md` in any watched folder or enrolled Google Drive folder. For example:

```markdown
---
project: Quorum
idea: Transfer learning
---
Experiments and open questions about reusing a trained model across datasets.
```

Each imported file inherits the description from its folder and ancestors up to the enrolled root. The closest explicit value wins separately for project and idea. Omitted fields fall back to inherited values, then folder names. Use plain single-line values for the two filing fields. A prose-only file adds context and keeps the existing filing. The original path and the descriptions stay available in the document reader. Changes are applied on the next reconciliation, including to unchanged notes. The descriptor itself is reserved for folder context.

Write as much background as the folder needs within the 1.5 MB file limit. Cortex indexes the full description in passages alongside each file that inherits it. A search can find a note through a phrase that appears only in its folder description. Those passages can be selected for questions and cite the relative `metadata.md` path and character range. The original note retains its own text and citations.

## Coverage evidence

See the [Stage 1A qualification report](stage-1a-capture.md) for the live receipt, fixture results, and outstanding device and cloud checks.

| Surface | Evidence in this implementation |
|---|---|
| Codex W11 desktop | An installed-client thread passed backfill, automatic follow-up delivery to the native Z440 archive, replay, and erasure. |
| Codex macOS desktop | Same local-file adapter. Native macOS CI tests use fixtures. Actual installed app/store access and live follow-ups require an enrolled Mac. |
| Claude Desktop and cloud | Personal account path uses user-supplied exports. Replay is automatic after the download arrives. No verified unattended account feed; Enterprise Compliance API is not implemented. |
| ChatGPT cloud | Supports conversation JSON/ZIP import. Account export requires user action; account-wide coverage depends on its contents. |
| Codex cloud | Local CLI exposes task listing/status/diff. These do not establish coverage of cloud-only transcripts. No cloud transcript adapter. |

To qualify a device, enroll a fixture project and add known visible messages before and after startup; keep cloud-only fixtures unopened on desktops. Record native IDs, observed messages, receipt and elapsed time before requesting an export. Then import an overlapping export twice. Compare full visible turns and counts. Check deselection during disconnect, requery the archive after erase, and replay the export. Keep chat contents, secrets and real exports outside the repo and container build context.

## Knowledge navigator and source imports

Open **Knowledge navigator**, select or enter an account, and choose **Explore**. Search for a record, select it, and expand a relationship to inspect its source. **Explore** on a neighbor follows the link. Project memberships come from native chat metadata. Explicit source phrases such as “DARPA builds on Quorum” produce cited suggestions. Corrections, confirmations and dismissals survive recapture. Use **Add or correct a relationship** to connect existing records or enter a new name. Accounts have separate graphs.

Under **Import a source**, upload a text-based PDF (10 MB, 500 pages maximum) or submit a webpage URL, title and text. Read stored text directly in the navigator. Recapturing a URL refreshes its text and inferred links. Password-protected or scanned PDFs require an unlocked, text-bearing copy. New PDF imports retain the original in MinIO alongside the extracted text and page numbers. Use Download original to retrieve the complete PDF.

For one-click capture, open Chrome's Extensions page, enable Developer mode, choose **Load unpacked** and select the repository's `extension/` folder. Open an article or public PDF, select the extension, enter the Cortex address and workspace, then choose **Import page**. Grant access to the Cortex origin when prompted. For authenticated PDFs that the extension cannot download, use the local PDF uploader.

## Hindsight search

The Z440 uses the existing PostgreSQL instance and a separate database and owner for Hindsight. Provision them with `deploy/bootstrap.sql` (app_db=hindsight, app_role=hindsight_service), then run `deploy/hindsight-extensions.sql` against that database as a database administrator. Hindsight applies its own remaining schema migrations.

Edit the repository root `config.yaml` for application settings, source enrollment, models and the Z440 deployment. The installer renders release-specific Docker Compose manifests, Caddy configuration, and native service settings under `.platform/`. Supply credential values in the host secret files referenced there. Use `bash cortex.sh install` to install a pushed revision. The web UI opens at http://z440.lan:8841 without a login. The local model, encoder and Hindsight listen on loopback.

Cortex reconciles current, visible source passages into Hindsight automatically for the live archive and saved ingests. The default endpoint is http://127.0.0.1:8892. Each database uses its own passage bank. Workspace and project tags scope recall, and Cortex resolves every result against current source content. Chat messages, document pages, inherited Markdown context, structured source payloads and extracted attachment evidence enter through the same reconciliation process. Binary-only material contributes its available metadata. Failed writes retry and stale revisions are removed. Run `node src/hindsight-sync.mjs` for an extra bounded reconciliation pass.

### Original chat files

The updated worker imports uploaded and assistant-generated file references on visible, selected turns. Export ZIPs and extracted export folders can supply original bytes; sandbox download links resolve against the export. For Codex files outside the transcript folder, set `attachmentRoots` on that feed to dedicated, approved artifact directories. A source reference alone cannot recover an expired download or an overwritten file. The navigator shows the original filename, turn, role, availability and checksum; stored files have a Download original action. The current per-file limit is 24 MiB.

New chat originals and PDF uploads use MinIO. Set CORTEX_MINIO_ENDPOINT (including scheme), CORTEX_MINIO_BUCKET, CORTEX_MINIO_REGION, CORTEX_MINIO_ACCESS_KEY and CORTEX_MINIO_SECRET_KEY for the server, and provision read/write/delete access to the bucket. PostgreSQL stores SHA-256 hashes, object versions, and source links. Legacy database-backed originals remain readable. Failed uploads are retryable; erasure hides files immediately and unreferenced object versions are collected after a one-hour grace period. Back up the MinIO bucket alongside PostgreSQL.

### Research-focused chat imports

Each project in the chat catalog has a full-transcript or research-focused setting. Research-focused mode skips clearly recognized Git and UI troubleshooting before writing new messages to PostgreSQL. A skipped-turn receipt stores its ID and reason. Mixed and ambiguous turns are kept. Switching modes preserves existing transcripts. Recovering previously skipped text requires replay from a source that still holds it.

The reader shows a local extractive summary grouped by findings, methods, concepts and decisions. Each excerpt links to its exact source turn. Selection uses English-language rules and can miss useful material. NURESA on codex-w11 starts in research-focused mode; other projects default to full transcripts.

## Deployment planning

The [Z440 LLM gateway deployment plan](deploy/llm-gateway.md) covers GPU release and enable controls, per-task model fallbacks, staged implementation and rollback.
See the [NURESA evidence pilot](nuresa-evidence-pilot.md) for native MLflow and Mongo qualification through Phase 4.

## Runtime logging

Cortex services append JSON lines to `~/.cortex/logs/cortex.log` and write diagnostics to stderr. Both thresholds default to `INFO`. Set `CORTEX_LOG_FILE` to a writable file path and configure `CORTEX_LOG_FILE_LEVEL` and `CORTEX_LOG_CONSOLE_LEVEL` independently using `DEBUG`, `INFO`, `WARN`, or `ERROR`. Restart the affected process to apply a change. For a container, point the file at a writable persistent mount. CLI results and MCP protocol messages continue to use stdout.

For example, setting only `CORTEX_LOG_FILE_LEVEL=DEBUG` adds detailed events to the file while stderr stays at INFO. To run the Node and Python threshold tests together, set `CORTEX_TEST_PYTHON` to the Python executable and run `node --test test/logging.test.mjs`.
### Import inventory and reruns

The inventory shipped with migration `0022_import_inventory.sql`. The W11 worker remains independently managed. On the Z440, the optional `cortex-source-sync.timer` checks enrolled MLflow/Mongo sources every 15 minutes when enabled.

Production verification used synthetic sources against the live API. The first 100-turn chat import sent 108,963 import-body bytes. An unchanged run and a forced rescan of identical turns each sent zero import-body bytes. One edit plus one append sent two turns and 395 bytes, and the archived conversation contained the edited text. Three identical PDF submissions returned extraction flags of true, false and false, one document ID and the expected original page text. Chromium verified the three structured dataset rows and opened all 15 MLflow run links. The connector reported 34 unchanged records. The synthetic chat and document records were removed after verification.

Open **Import inventory** from the Cortex home page, or visit `/imports`, using the configured same-origin browser access. The page lists discovered chats, their attachments, imported PDFs and web pages, and enrolled MLflow run, metric-history and Mongo publication datasets. Filter by source or search by account, project, ID or title. Expand a structured dataset to page through its visible records. Chat attachments inherit their chat's selection.

Ordinary chat scans keep per-turn receipts in the worker checkpoint. An unchanged source file is skipped before parsing; a changed file sends new or edited turns with their original positions. Full-transcript workers can recover receipts from an authorized metadata-only manifest after checkpoint loss. A deliberate **Re-import** queues a full replay for the next worker scan. Project exclusions still take precedence.

An identical PDF submission still transfers its bytes so Cortex can verify its hash. Cortex checks the account's existing document before invoking the PDF parser. Renaming an identical PDF updates its metadata. Explicit document re-import reprocesses the archived original PDF or saved webpage capture. Dataset pause and replay requests take effect on the next connector run; an unchanged replay creates no additional source versions.

### Manual ingest outcomes

After **Run ingest**, expand **Imported**, **Skipped**, **Deferred**, or **Failed** in the Ingest tab. Entries identify the chat, file, or source and include the reason when available. A policy exclusion or vanished item is skipped. A Windows agent that has not answered within five minutes is deferred. Independent sources run before the agent wait. If indexing fails after capture, **Retry indexing only** operates on the same destination and preserves the capture results.

**Retry failed or deferred items** uses the latest manual ingest receipt and the original destination. It retains successful and skipped results. Repeated retries narrow to the items still outstanding. A source that failed before any items were imported is retried within its original selection. The button is available for runs recorded with item retry support. Use **Retry indexing only** for an indexing failure.

Explore shows the source and title of each expanded result. Exact passage links retain the selected database, workspace, project, and passage ID. Watched files show their recorded folder and relative path. The original viewer opens the stored copy when available. Workstation paths refer to the originating machine. Browser restrictions may require opening the displayed path in its file manager. Refreshing the updated agent’s Codex inventory also supplies locations for matching chats in earlier ingests without replaying them. Records without a recoverable path display the available source identity.

[Run the live personal search acceptance suite](personal-search-uat.md).
