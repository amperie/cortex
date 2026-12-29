# NURESA evidence pilot through Phase 4

When checking a passage investigation, inspect its assessment, answer and cited claims, then open each cited passage. A completed receipt can report insufficient evidence. The saved 51-chat run is a later cross-project acceptance baseline. Its source counts and replay workflow are documented in [acceptance testing](acceptance-testing.md).


The native Z440 pilot covers the local MLflow experiment `/Shared/NURESA-Blind-6-2-Replication` (ID 7) and Mongo collection `researcher.nuresa_blind_6_2_replication_scientific_state`. Its Cortex scope is `nuresa/blind-6-2`. The archive and API ran in an isolated development instance. Both connectors read their upstream systems.

| Milestone | Verified | Remaining qualification |
|---|---|---|
| 1B–1C selective ingestion | A synthetic local provider exercised selective import through the API and database, including quoted spans, review, retry and erasure. | Five labeled chats, local model accuracy, and an approved cloud comparison before enabling automatic omission for real chats. |
| 2A–2C archive and provenance | Immutable structured versions, unchanged replay, scope isolation with a non-bypass database role, historical passage resolution and erasure. Native CPU embeddings and full-text search returned the same exact synthetic turn. All 15 live publication references resolved to the correct local run. | Production application-role qualification, cross-store recovery, live Hindsight recall, and the full document hierarchy correction fixture. |
| 3A–3E investigation and navigator | Native MCP and Chromium exercised lookup, select-all, a count question, a numeric follow-up and evidence navigation. A database fixture selected across 125 results, omitted two and checked the denominator and subsequent withdrawal. | Chat-to-run traversal, five-person usability gate, full intent-planning evaluation, and qualitative synthesis with an enrolled model. |
| 4A–4B reconciliation | Two live feeds, exact native joins and bounded scientific checks. Fixture verdicts distinguish supported, contradicted and missing controls. | End-to-end corrected-manifest and DARPA reconciliation, including stale verdict invalidation and historical navigation. Other live connectors are outside this pilot. |

## Receipts

**Live Hindsight passage qualification.** A native stdio MCP client searched for `baseline` against the Z440 bank `cortex-nuresa-w11`. The Cortex test API used recall-only mode and an isolated passage index of the five currently included chats (2,019 turns). Full-text supplied 40 candidates, pgvector supplied 40, and Hindsight supplied 48 resolved candidates. In the 20 fused results, 9 matched full-text, 18 matched pgvector, and 20 matched Hindsight. Contributions overlap. All 20 citation opens matched the live archive's native turn and exact character slice. Re-indexing added zero embeddings. The same client froze those 20 passages, filtered the set, requested a summary and asked a follow-up. This live run exercised backend extractive results. It did not invoke an answer-generation model.

### Passage tools for MCP clients

The default `CORTEX_MCP_PROFILE=project` exposes nine evidence tools. Use `memory_select` with the returned passage IDs or structured record versions, then `memory_query_selection` to inspect or filter members. Use `memory_summarize_selection` or `memory_investigate` and poll `memory_investigation_result` with the selection and receipt IDs. With synthesis enabled, the backend routes bounded evidence to the local answer model. Otherwise passage receipts contain extractive previews and structured receipts contain deterministic checks. The explicit `admin` and `worker` MCP profiles expose broader API operations using the supplied role credential. An admin instance includes deployment-wide operations such as catalog and GPU control.

Launch `node src/evidence-mcp.mjs` with `CORTEX_URL`, `CORTEX_TOKEN`, `CORTEX_ACCOUNT`, and `CORTEX_PROJECT`. The server fixes the scope at launch.

1. Call `memory_search_passages` with `{"query":"held-out baseline"}`. Inspect `hits[].matched` and `channels` for the contributions from full-text search, pgvector (`semantic`), and enrolled Hindsight recall. Each hit carries its passage ID and excerpt. The API needs a configured encoder and indexed passages for semantic matches. A Hindsight turn must resolve to one unambiguous, visible passage to contribute a citation.
2. Pass the returned string ID to `memory_get_passage`, for example `{"passage":"42"}`. The response includes the source record, native turn or page, zero-based character offset, length, and exact text. A superseded citation retains its original excerpt and returns `current:false`. Access is checked again when the passage opens.

On a disposable native PostgreSQL database with pgvector installed, set `TEST_DATABASE_URL`, `CORTEX_EMBED_URL` and `CORTEX_PASSAGE_TEST_MODEL` (the running local encoder's revision) and run `node --test test/passage-mcp.test.mjs`. The test starts the API, stdio clients, and a loopback Hindsight protocol fixture for deterministic recall, outage and timeout cases.

The archive contained 15 run records, 15 publication records and four metric histories. An independent comparison checked each publication's local tracking ID and every archived metric sample's value, step and timestamp. The Mongo field `mlflow.minio` identifies the local tracking namespace. The Databricks endpoint returned HTTP 401 and contributed no records. The example enrollment admits four named metrics and zero parameters.

An unchanged source replay took 2.803 seconds including process startup and published zero versions. The synthetic passage embedding run indexed one passage on the first invocation and zero on replay. In one browser drill, search to visible results took 102 ms. These small-pilot timings do not establish throughput or tail latency at production scale.

Two serial native regression runs used fresh PostgreSQL databases. The first passed 28 of 31 tests with three opt-in drills skipped. After correcting result selection to carry the original search cutoff across pages, the second passed 29 of 31 including the live pilot drill. The installed Codex capture and GPU handoff drills were skipped. No live chat or cloud model destination participated.

## Repeat on a native development instance

### Follow-up sweeps

Two further bug sweeps each passed 28 tests against fresh native databases. The three opt-in tests were excluded from those runs. The live MCP and Chromium test then passed separately in 2.44 seconds. It checked the exact publication-to-run reference, selection count, numeric answer format, and agreement between the cited payload in Chromium and MCP. Installed Codex capture and GPU handoff were outside this repeat.

Fixes covered direct version lookup beyond a frozen cutoff, manifest matching against the canonical protocol ID, late UI responses after a search change, and synthesis waiting for a connection held by its own worker. The worker regression uses a one-connection pool.

For 50 warm searches of 15 live runs after five warm-ups, skipping a duplicate inventory count on a complete first page reduced median backend latency from 71.98 to 36.88 ms and p95 from 75.78 to 38.29 ms. The response stayed at 2,077 bytes. An unchanged source replay took 2.745 seconds and added zero versions across 34 records. The final browser drill measured 142 ms from click to visible results and 101 ms for MCP search plus exact source lookup.

### Commands

Use an isolated PostgreSQL database, a read-only upstream identity for each source, and a separate Cortex migration identity. Configure the API and scoped administrative client as described in the [implementation README](README.md). Set `DATABASE_URL`, `CORTEX_NURESA_MONGO_URI`, and the tracker credentials in the process environment. Use `TEST_DATABASE_URL` for a separate disposable database. In the pilot configuration selected by `CORTEX_CONFIG`, set `enabled: true` on the intended `syncSources` entry. The two connector passes below check replay behavior.

```sh
npm ci
node src/migrate.mjs
python deploy/source_sync.py
python deploy/source_sync.py
node --test --test-concurrency=1 --test-reporter=spec
```

The sync script requires Python packages PyYAML, mlflow, pymongo and psycopg. For the live drill, enable `CORTEX_PILOT_DRILL=1`, set `CORTEX_URL` to the isolated API and `CORTEX_PLAYWRIGHT_MODULE` to an installed Playwright module, and run [the MCP and browser test](../test/pilot-client.test.mjs). The approved source enrollment is in [the connector configuration](../config.yaml).
