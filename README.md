# Cortex

```mermaid
flowchart TD
  chats["Codex sessions, chat exports, Markdown"] --> worker["Ingest worker"]
  browser["Web navigator and capture extension"] --> api["Cortex HTTP API"]
  agents["MCP clients"] --> mcp["cortex-evidence • stdio"]
  mcp --> api
  api -->|queue manual selection| runner["Host ingest runner"]
  runner --> worker
  worker -->|policy, discovery, turns, attachments| api
  tracking["MLflow tracking servers and MongoDB"] --> runner
  github["GitHub App • selected repositories"] --> runner
  drive["Mounted Google Drive"] --> runner
  runner -->|structured records and selected files| db[("PostgreSQL • live or saved ingest")]
  api --> db
  api --> originals["Original file storage"]
  db --> indexer["Passage indexer and Hindsight sync"]
  indexer -->|embeddings| db
  indexer --> bank["Hindsight bank"]
  api -->|recall| bank
  api -->|guidance and investigation| inference["Configured local and remote inference"]
```

Cortex archives project conversations, documents and experiment records. The browser and MCP clients share an HTTP API. Search results carry source identifiers so a user or agent can go from a ranked excerpt to the underlying turn, page or experiment record.

## How data moves

1. **Ingest.** The host runner inventories available sources and validates the selected conversations, folders and experiments. Chat workers discover source IDs, read import policy and upload eligible turns. The structured connector reads MLflow runs and metric histories or configured MongoDB publications. The browser extension and Drive connector also import documents. [Ingest and installation guide](docs/README.md#running-a-one-time-ingest)
2. **Store.** PostgreSQL holds records, versions, permissions, source locations and relationships. The live database carries ongoing imports. A named ingest gets its own database for replay and comparison. Original file references let the reader reopen captured material. [Storage and replay](docs/acceptance-testing.md)
3. **Index and retrieve.** Cortex combines PostgreSQL full-text search, pgvector passage similarity and available Hindsight recall. Hits resolve back to visible source passages. A selection can freeze the evidence used for subsequent questions. [Query execution](docs/query-execution.md)
4. **Investigate.** The guidance and investigation services use configured retrieval tools and model routes to evaluate evidence. A question over a frozen selection queues a job. The caller polls for the answer and its citations. [Investigation loop](docs/investigation-loop.md)

## HTTP API

The private Z440 deployment exposes the navigator and API at `http://z440.lan:8840`. All paths in the table are relative to **`/api/`**. POST requests use JSON. Account- and project-scoped requests carry `account` and, where applicable, `project`. Supported saved-ingest operations accept the `X-Cortex-Database` header. The deployment uses private-network access with `CORTEX_NO_AUTH` enabled. Authenticated installations use bearer credentials with admin or worker grants. [HTTP handler](src/server.mjs) · [Saved-ingest routing](src/maintenance/ingest-databases.mjs)

| Purpose | Method | Paths under `/api/` |
|---|---|---|
| Discover sources and inspect jobs | GET | `catalog`, `inventory`, `databases`, `manual-ingest`, `replay-status` |
| Browse mounted Drive, refresh inventory, check or queue selected inputs | POST | `manual-ingest` |
| Create a replay or delete a saved ingest | POST | `replay`, `delete-ingest` |
| Configure source connections | GET, POST | `watched-folders`, `drive` |
| Connect GitHub, refresh repository inventory or disconnect | GET, POST | `github` |
| Source rules and review | POST | `rule`, `import-mode`, `import-control`, `analysis-review` |
| Worker policy and uploads | POST | `policy`, `discover`, `import`, `attachment`, `health`, `markdown-start`, `markdown-body`, `markdown-sync` |
| Workstation conversation catalog, delivery jobs and watched-file uploads | POST | `worker-picker`, `folder-file` |
| Workstation configuration and per-device download | GET, POST | GET `agent-settings` and `agent-package?device=…`. POST `agent-settings` to save, or `agent-config` for the enrolled worker to read its settings. |
| Wait for a policy revision | GET | `watch?revision=…` |
| Import a document or open archived content | POST | `document`, `conversation`, `passage` (document page), `original` (binary response) |
| Explore and curate | POST | `inspect`, `graph`, `link`, `topics`, `recall`, `maintenance`, `guidance-standards` |
| Model routing, local GPU allocation and remote inference settings | GET, POST | `model-routing`, `local-inference`, `remote-inference` |
| Search records or passages and open a citation | POST | `evidence/search`, `evidence/get`, `evidence/passages`, `evidence/passage` |
| Freeze evidence, page through it, ask a question and poll | POST | `evidence/select`, `evidence/members`, `evidence/ask` (202), `evidence/result` |
| Guidance, investigation reads and cited sources | POST | `evidence/guidance`, `evidence/query-read`, `evidence/guidance-record`, `evidence/guidance-passage` |
| Cross-project connections, feedback and external candidates | POST | `evidence/connections`, `evidence/connection-feedback`, `evidence/save-candidate` |

For example, to search passages in the live archive from the private network:

```sh
curl -sS http://z440.lan:8840/api/evidence/passages \
  -H 'Content-Type: application/json' \
  -d '{"account":"codex-w11","project":"Unassigned","query":"experiment baseline","limit":5}'
```

## MCP interface

The MCP client launches **`node src/evidence-mcp.mjs`** and communicates over **stdio**. The adapter calls the HTTP API at `CORTEX_URL`. Set `CORTEX_ACCOUNT` and optionally `CORTEX_PROJECT` (default `Unassigned`), `CORTEX_TOKEN`, and `CORTEX_DATABASE` for supported saved-ingest calls. Set `CORTEX_MCP_PROFILE` to choose the tool surface. Clients can request `tools/list` for the exact names and input schemas. [MCP entry point](src/evidence-mcp.mjs) · [Admin and worker tool registry](src/mcp-operations.mjs)

| Profile | Available tools |
|---|---|
| `project` (default) | **Search and read:** `memory_search`, `memory_get_evidence`, `memory_search_passages`, `memory_get_passage`, `memory_topics`. **Selections:** `memory_select`, `memory_query_selection`, `memory_investigate`, `memory_summarize_selection`, `memory_investigation_result`. **Guidance and discovery:** `get_guidance`, `get_guidance_record`, `get_guidance_passage`, `memory_query`, `memory_query_read`, `find_connections`, `connection_feedback`, `memory_save_external`. |
| `admin` | Evidence tools plus account administration, including `memory_ingest_sources`, `memory_refresh_ingest_sources`, `memory_run_ingest`, `memory_databases`, `memory_inventory`, `memory_maintenance`, Drive configuration, graph edits, import rules, and model routing. Its `memory_topics` supports account administration. |
| `worker` | `memory_watch`, `memory_policy`, `memory_discover`, `memory_import`, `memory_attachment`, `memory_health`, `memory_markdown_start`, `memory_markdown_body`, `memory_markdown_sync`, `memory_document`. Document import requires the corresponding worker grant in authenticated deployments. |

[Technical architecture](docs/memory-system-technical-architecture.md) · [Source layout](src/README.md) · [Operator guide](docs/README.md)

## Personal search acceptance tests

From the repository root, run the full suite against live Cortex with Node 22 or later. This PowerShell command saves the private evidence and HTML report in a new folder under your temporary directory.

~~~powershell
node eval/personal-acceptance/full.mjs http://z440.lan:8840 live (Join-Path $env:TEMP ("cortex-uat-" + (Get-Date -Format yyyyMMdd-HHmmss)))
~~~

The suite checks source retrieval, topic browsing, structured records, reasoning across sources, and questions about selected results. See [Running and interpreting the acceptance suite](docs/personal-search-uat.md) for saved-ingest runs, phase commands, and scoring.
