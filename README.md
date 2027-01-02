# Cortex

**Cortex is a searchable memory for your projects.** Ask a question across conversations, documents and experiments, then open the original sources to check the answer.

![Why did we keep the slower version? In this example, the benchmark showed 8 minutes instead of 12, but the test report showed only 80% of files were processed. The team chat confirmed the decision to keep the version that processed every file.](docs/cortex-example.svg)

Months later, you might remember the speed improvement but forget the missing files. Cortex helps you recover the reasoning without having to remember which chat, report or experiment held each piece.

## What can I do with it?

| If you're trying to… | Try this |
| --- | --- |
| Pick up a project after a break | Search for a decision, then open the surrounding conversation. |
| Check whether a result held up | Select the relevant experiments and ask what changed between runs. Keep the same selection for follow-up questions. |
| Find a useful idea from another project | Describe the problem and ask for a similar approach. Inspect the source and where the comparison breaks down. |
| Check an answer before acting on it | Follow a citation to the original message, document page or experiment record. |

## Try it with your own work

1. **Choose a project you know.** If the workspace is empty, [import a small set of conversations or files](docs/README.md#running-a-one-time-ingest).
2. **Search for something specific.** Try a feature name or a phrase you remember from a decision.
3. **Select a few relevant results.** Ask “What did we decide, what evidence did we use, and what's still unresolved?”
4. **Open the citations.** Check dates, assumptions and exceptions before relying on the answer.

Cortex can only use sources available to you in the selected workspace. An empty search can mean a source hasn't been imported. Generated answers and connection suggestions also depend on the configured models.

[Set up Cortex](docs/README.md) · [Connect an AI assistant](#mcp-interface) · [HTTP API](#http-api) · [Run acceptance tests](#personal-search-acceptance-tests)

---

## How data moves

<details>
<summary>View the system architecture</summary>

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
  researcher["Researcher publication API"] --> api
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

</details>

1. **Import selected sources.** Workers apply import rules to conversations and files. Connectors can read MLflow experiments, selected repositories and documents. Cortex reads [Researcher publications](docs/researcher-publications.md) through Researcher's API. [Import guide](docs/README.md#running-a-one-time-ingest)
2. **Store.** PostgreSQL holds records, versions, permissions, source locations and relationships. The live database carries ongoing imports. A named ingest gets its own database for replay and comparison. Original file references let the reader reopen captured material. [Storage and replay](docs/acceptance-testing.md)
3. **Index and retrieve.** Cortex combines PostgreSQL full-text search, pgvector passage similarity and available Hindsight recall. Hits resolve back to visible source passages. A selection can freeze the evidence used for subsequent questions. [Query execution](docs/query-execution.md)
4. **Investigate.** The guidance and investigation services use configured retrieval tools and model routes to evaluate evidence. A question over a frozen selection queues a job. The caller polls for the answer and its citations. [Investigation loop](docs/investigation-loop.md)

## HTTP API

<details>
<summary>Show endpoints, authentication and an example search</summary>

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
| Read ranked project evidence or Researcher publications (live database only) | POST | `evidence/knowledge`, `evidence/publications` |
| Freeze evidence, page through it, ask a question and poll | POST | `evidence/select`, `evidence/members`, `evidence/ask` (202), `evidence/result` |
| Guidance, investigation reads and cited sources | POST | `evidence/guidance`, `evidence/query-read`, `evidence/guidance-record`, `evidence/guidance-passage` |
| Cross-project connections, feedback and external candidates | POST | `evidence/connections`, `evidence/connection-feedback`, `evidence/save-candidate` |

For example, to search passages in the live archive from the private network:

```sh
curl -sS http://z440.lan:8840/api/evidence/passages \
  -H 'Content-Type: application/json' \
  -d '{"account":"codex-w11","project":"Unassigned","query":"experiment baseline","limit":5}'
```

</details>

## MCP interface

An AI assistant that supports the Model Context Protocol (MCP) can search Cortex and open evidence from a conversation. Start with the default `project` profile for research tasks.

<details>
<summary>Show client configuration and tool profiles</summary>

The MCP client launches **`node src/evidence-mcp.mjs`** and communicates over **stdio**. The adapter calls the HTTP API at `CORTEX_URL`. Set `CORTEX_ACCOUNT` and optionally `CORTEX_PROJECT` (default `Unassigned`), `CORTEX_TOKEN`, and `CORTEX_DATABASE` for supported saved-ingest calls. Set `CORTEX_MCP_PROFILE` to choose the tool surface. Clients can request `tools/list` for the exact names and input schemas. [MCP entry point](src/evidence-mcp.mjs) · [Admin and worker tool registry](src/mcp-operations.mjs)

| Profile | Available tools |
|---|---|
| `project` (default) | **Search and read:** `memory_search`, `memory_get_evidence`, `memory_search_passages`, `memory_get_passage`, `memory_topics`. **Selections:** `memory_select`, `memory_query_selection`, `memory_investigate`, `memory_summarize_selection`, `memory_investigation_result`. **Guidance and discovery:** `get_guidance`, `get_guidance_record`, `get_guidance_passage`, `memory_query`, `memory_query_read`, `find_connections`, `connection_feedback`, `memory_save_external`. |
| `admin` | Evidence tools plus account administration, including `memory_ingest_sources`, `memory_refresh_ingest_sources`, `memory_run_ingest`, `memory_databases`, `memory_inventory`, `memory_maintenance`, Drive configuration, graph edits, import rules, and model routing. Its `memory_topics` supports account administration. |
| `worker` | `memory_watch`, `memory_policy`, `memory_discover`, `memory_import`, `memory_attachment`, `memory_health`, `memory_markdown_start`, `memory_markdown_body`, `memory_markdown_sync`, `memory_document`. Document import requires the corresponding worker grant in authenticated deployments. |

On the live database, `memory_ranked_evidence` and `memory_publications` also provide access to configured project evidence and Researcher publications.

</details>

## Personal search acceptance tests

From the repository root, run the full suite against live Cortex with Node 22 or later. This PowerShell command saves the private evidence and HTML report in a new folder under your temporary directory.

~~~powershell
node eval/personal-acceptance/full.mjs http://z440.lan:8840 live (Join-Path $env:TEMP ("cortex-uat-" + (Get-Date -Format yyyyMMdd-HHmmss)))
~~~

The suite checks source retrieval, topic browsing, structured records, reasoning across sources, and questions about selected results. See [Running and interpreting the acceptance suite](docs/personal-search-uat.md) for saved-ingest runs, phase commands, and scoring.

[Technical architecture](docs/memory-system-technical-architecture.md) · [Source layout](src/README.md) · [Operator guide](docs/README.md)
