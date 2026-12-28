# Production ingest comparisons

Each **Create ingest** request imports the frozen corpus into a newly allocated PostgreSQL database on the production cluster. Names start with `ingest_` and include UTC time and a random suffix. Cortex records the database name, source fingerprint, application release, timestamps and outcome in the production catalog. Failed runs remain available for inspection.

Use **Database** in the [existing Cortex UI](https://z440.lan:8840) to choose the live system or a saved ingest. Open two tabs to compare runs. Each tab keeps its own selection in its URL. Records, relationships, passages, original-file references, full-text and pgvector indexes belong to the selected database. Hindsight uses a bank named for that ingest. Archived review is read-only. Normal production writers continue operating on the live database.

The corpus includes Canopy, Estuary, Transit and a frozen excerpt of an enrolled NURESA chat. Stable upstream inputs exercise the production MLflow/Mongo connector, three chat readers, PDF originals, uncategorized papers, review-page imports and chat-emitted Markdown and metadata files. The ResearchQuorum example is a review-page export. Gateway preflight checks local classification with synthetic text. It also probes direct OpenAI when remote models are enabled and a credential is configured. **Allow remote LLMs** under **Models & GPUs** controls cloud dispatch. Invalid local model output gets one local repair attempt before any permitted remote fallback. Only enrolled corpus projects grant OpenAI classification access. GPU leases and the daily model spending ledger are shared across runs. A completed run requires actual classifier receipts, imported originals and populated passage and Hindsight indexes.

## Production setup

Install the release by running `bash uat/install.sh` in `~/cortex/releases/<release-tag>` on the Z440. The service reads `~/cortex/.env` and the existing connector and indexer settings. The local inference controller uses the pinned Phi-4 Mini Instruct snapshot previously qualified on the RTX 3060 and the shared experiment locks. The optional fallback uses `OPENAI_API_KEY`. Quorum's Claude credential is an AWS Bedrock bearer token and is stored separately from the OpenAI credential.

Supply a PostgreSQL URL as `CORTEX_PROVISION_DSN` in the host-only, mode-0600 `~/cortex/provision.env`. This operator connection must be able to create a database on the Cortex cluster owned by the existing Cortex application role and install the vector extension there. The web server does not receive the provisioning credentials. Keep the source corpus, manifest and enrolled sample under `~/cortex/corpus-v1`.

The UI queues the installed host service. Its progress is available under **Production ingestion replay** and in `journalctl --user -u cortex-replay.service`. Existing ingests are retained until an operator removes them explicitly. Storage grows with the number of retained runs, including each run’s originals, embeddings and Hindsight projection.

## Real-data replay

The production replay source is the versioned real corpus on the Z440. It contains actual user and assistant messages with their native thread IDs, project paths and titles. The worksheet, report and synthetic chat generators belong to the historical fixture corpus only. A real replay creates a blank database, applies the production migrations, admits each project through normal policy, and runs the production worker, inference gateway, Hindsight enrollment and passage indexer. Keep earlier databases available for like-for-like comparisons. A database can be deleted from Overview by selecting the saved run and clicking Permanently delete ingest. Deletion is limited to registered, inactive ingest databases and removes the run's stored originals, Hindsight bank, PostgreSQL database and catalog entry. The frozen inputs remain available for future replays.

The desktop inventory and replay controls use the configured same-origin browser access. API clients and workers retain their native credentials. Ingest recipes must never substitute a fabricated transcript for a missing source. A Claude Desktop installation alone does not supply transcript files.

The frozen mounted-Drive source records the selected Google account, folder paths, file hashes and capture status. The default root on W11 is the research account's My Drive. Use repeated `--folder` options with `uat/freeze-mounted-drive.py` to snapshot selected subdirectories. Preserve folder hierarchy and empty folders. Archive content once by SHA-256. Search indexes documents with readable text, including notebook cells and PDF pages. Binary files remain available as originals. Google-native files that the mount cannot open remain inventory entries with an explicit unreadable status.

## Maintenance review acceptance

Run `node --test test/maintenance*.test.mjs` with an isolated PostgreSQL `TEST_DATABASE_URL`. For the browser case also set `MAINTENANCE_BROWSER_MODULE` to a Playwright Core module URL and `MAINTENANCE_BROWSER` to a Chromium executable. The browser test creates and drops a unique database and exercises the production scheduler, local gateway, HTTP API and UI against a fixture model. Live-model judgment and large-queue latency require separate qualification.

- Interrupt a multi-page sweep, insert a record, edit another, and resume. Verify complete manifest accounting, bounded progress under continuous edits and no duplicate model calls on unchanged replay. Include duplicates on different pages and a similar record outside the scope.
- Inspect two proposals, approve one and deny the other. Verify pending and denied actions have no effect, denial survives replay, concurrent approvals apply once and failed application can resume. Change a revision and revoke access between preview and approval.
- Compare current and historical answers before application, after application and after reversal. Verify citations, rare constraints, conflicting evidence and manual corrections. Measure coverage, oldest outstanding age and review latency at representative volume.
