# Cross-Project Memory System
## Technical evaluation and implementation specification

**Date:** December 26, 2026 (Pacific time)  
**Status:** Proposed architecture; read-only repository and documentation review completed; implementation and runtime benchmarks not performed.  
**Audience:** Pablo Salanova and implementation agents.  
**Scope:** Automated, self-hosted, remotely accessible research and project memory with traceable experimental evidence.

## 1. Executive decision

Build a standalone service (working name: Cortex) around a **canonical event/evidence archive, Hindsight as the first candidate for derived semantic memory, and a bounded, typed query planner**. Evaluate LlamaIndex as a decomposition/router component rather than make it own the whole data platform. Use existing Researcher patterns and, only when durable multi-step investigations require it, LangGraph. Keep all backend-specific code behind adapters.

The earlier recommendation to immediately combine LlamaIndex, Graphiti, PostgreSQL and Neo4j should change in light of the inspected code and current Hindsight documentation. Researcher already implements canonical memory, vector/graph projections, explicit provenance, artifact management and scientific validation. Quorum already has a bounded evidence interface and immutable read-view boundaries. NURESA already has structured scientific ledgers and publication receipts linking Mongo, MLflow and MinIO. The missing layer is **cross-source acquisition, normalization, correlation, authorized retrieval, and consolidated project state**.

### Decisions

| Decision | Adopt now | Revisit if |
|---|---|---|
| Canonical archive | PostgreSQL with full-text search; existing MinIO for selected authorized large evidence | Scaling or retention requires a different archive |
| Semantic engine | Hindsight, provisional winner | Graphiti or Researcher-derived retrieval beats it on measured temporal/graph accuracy |
| Planner | Deterministic routes + bounded LLM decomposition, optionally LlamaIndex core | LlamaIndex improves evidence recall/cost enough to justify dependency |
| Workflow | Normal Python async workers and DB-backed leases | Multi-step investigation persistence warrants LangGraph |
| External interface | Own FastAPI + MCP gateway; backend MCP private | Never expose unrestricted backend tools |
| Local collection | Existing supported session hooks, source connectors and an independent spool | Provider APIs replace browser capture |
| Quantitative answers | Deterministic SQL/typed read tools, not generated prose or vector search | Never relax |
| Deployment | Docker Compose on Z440, outbound tunnel + app OAuth; private admin | Need availability during home outages |
| Optimization | Offline test harness; DSPy later | A stable labeled corpus and baseline exist |

Do not run both memory engines permanently, create a second Researcher runtime, introduce Kafka/Airbyte/Prefect by default, or add Chroma/Neo4j merely because they are already used by a source. Reuse interface and evidence contracts rather than share mutable internal tables.

**Non-goals:** replacing MLflow, Mongo, Quorum storage, Researcher memory, or training infrastructure; starting experiments; copying all checkpoints or model activations; accessing third-party chats without permission; promising complete native mobile chat capture; altering the three existing repositories.

## 2. Evaluation methodology and upstream snapshot

Public repositories, package indexes and official documentation were checked on December 26, 2026. Versions below are observed stable releases, not tested lockfile pins. Documentation may track main rather than the package release; exact import signatures, optional dependencies, protocol compatibility and image digests must be verified in an isolated build. No package installation, load testing, or live source access was performed. License findings cover the upstream open-source core, not all integrations/cloud products, databases, models or dependencies. Preserve required notices, generate SBOM and review dependency/model licenses before distribution.

| Framework | Observed release | Core license | Role | Recommended use |
|---|---:|---|---|---|
| LlamaIndex core | 0.14.26 | MIT | RAG query engines, routing, decomposition | Candidate planner component |
| LangGraph | 1.3.6 | MIT | Explicit stateful workflows | Reuse for complex query execution if needed |
| Haystack (haystack-ai) | 3.6.0 | Apache-2.0 | Component pipelines, tools and agents | Alternative to LlamaIndex/LangGraph, not alongside both |
| DSPy | 3.5.1 | MIT | Metric-driven LM program optimization | Offline optimization only, later |
| Graphiti core | 1.0.1 | Apache-2.0 | Temporal entity/relationship graph | Challenger semantic engine |
| Hindsight API/client | 1.4.1 / 1.4.1 | MIT | Memory retention, recall, reflection, sessions | First semantic engine to test |

Primary sources: [LlamaIndex license](https://github.com/run-llama/llama_index/blob/main/LICENSE), [package](https://pypi.org/project/llama-index-core/); [LangGraph license](https://github.com/langchain-ai/langgraph/blob/main/LICENSE), [package](https://pypi.org/project/langgraph/); [Haystack license](https://github.com/deepset-ai/haystack/blob/main/LICENSE), [package](https://pypi.org/project/haystack-ai/); [DSPy license](https://github.com/stanfordnlp/dspy/blob/main/LICENSE), [package](https://pypi.org/project/dspy/); [Graphiti license](https://github.com/getzep/graphiti/blob/main/LICENSE), [package](https://pypi.org/project/graphiti-core/); [Hindsight license](https://github.com/hindsightai/hindsight/blob/main/LICENSE), [API](https://pypi.org/project/hindsight-api/), [client](https://pypi.org/project/hindsight-client/).

### 2.1 LlamaIndex

**Verified documented interfaces:** `RouterQueryEngine` selects among query engines described by tool metadata; `SubQuestionQueryEngine` decomposes questions across engines and combines responses; `QueryEngineTool` wraps engines. Query transformations support reformulation. `FunctionAgent` and `AgentWorkflow` orchestrate tool calls; Workflows support event-driven processing. See [routing](https://developers.llamaindex.ai/python/framework/module_guides/querying/router/), [subquestion engine](https://developers.llamaindex.ai/python/examples/query_engine/sub_question_query_engine/), [query transforms](https://developers.llamaindex.ai/python/examples/query_transformations/query_transform_cookbook/), [agents](https://developers.llamaindex.ai/python/framework/understanding/agent/).

**Fit:** Map source operations into typed tools. Route broad research questions toward memory recall, structured evidence, source documents and prior decisions. Use explicit query planning and traceable result envelopes; avoid treating a natural-language answer from each engine as canonical evidence. A router selecting one tool does not guarantee that all relevant sources were consulted. A subquestion engine does not autonomously prove experimental comparability.

**Costs/limitations:** Optional integration packages can add dependency churn; generic synthesis may omit citations, fail on numerical comparisons or hide uncertainty. Default models and hosted parsing must not leak restricted data. Direct SQL generation is not an acceptable unrestricted DB interface. Use validators and parameterized query endpoints.

**Trial:** Compare a plain structured-output planner to LlamaIndex routing/decomposition using the same source tools, model, budget, and evaluation questions. Adopt LlamaIndex only if it meaningfully improves multi-source retrieval or maintainability. Its entire index/storage layer is unnecessary if Hindsight handles semantic retrieval.

### 2.2 LangGraph

**Verified API:** `StateGraph`, `START`, `END`, node/edge construction, graph compilation, invocation, checkpointing and persistence. See [overview](https://docs.langchain.com/oss/python/langgraph/overview) and [durability](https://docs.langchain.com/oss/python/langgraph/durable-execution).

**Fit:** A bounded investigation loop with typed state, parallel evidence queries, deterministic gates and conditional re-planning. Persist expensive investigations, not every lookup. Checkpoints save execution state; they are not a scientific evidence archive or a cross-source retrieval engine.

**Costs/limitations:** Every node, stop rule, side-effect policy and source tool still needs construction. Durable execution requires appropriate checkpointer and idempotent operations. LangSmith hosted products are not required; use local structured traces. Do not import Researcher's complete experimental graph just to answer a question.

**Trial:** Start with simple Python plan execution. Compare a small LangGraph workflow only for long-running/resumable investigations. Use the same abstractions as Researcher where authorized. Keep all query nodes read-only.

### 2.3 Haystack

**Verified API:** `Pipeline`, `ConditionalRouter`, `Agent`, `Tool`, `ComponentTool` and `PipelineTool`. Current 3.x pipeline async execution uses `run_async`; do not design around a removed standalone ToolInvoker or obsolete tutorials. See [routing](https://docs.haystack.deepset.ai/docs/conditionalrouter), [tool](https://docs.haystack.deepset.ai/docs/tool), [pipeline tools](https://docs.haystack.deepset.ai/docs/pipelinetool), [migration](https://github.com/deepset-ai/haystack/blob/main/MIGRATION.md).

**Fit:** Explicit composable RAG pipelines with transparent routing and retrieval; good if predictable controlled stages matter more than dynamic decomposition. Useful for text parsing and retrieval pipelines if Hindsight does not cover a measured need.

**Costs/limitations:** Still requires custom evidence normalization, connector logic and scientific validation. Overlaps substantially with LlamaIndex and LangGraph. Extra abstractions and deployment/telemetry configuration not justified for MVP.

**Verdict:** Alternative, not a stack dependency. Test only if LlamaIndex performs poorly or an explicit reusable pipeline requirement emerges.

### 2.4 DSPy

**Verified API:** `dspy.LM`, modular signatures/predictors and optimizer programs such as `MIPROv2` and `GEPA`. See [MIPROv2](https://dspy.ai/api/optimizers/MIPROv2/) and [optimization](https://dspy.ai/current/learn/optimization/overview/).

**Fit:** Learn better source-selection, decomposition, reranking or claim extraction prompts against labeled training data. Use program outputs as candidate plans; the same deterministic validator and authorization gates apply.

**Costs/limitations:** Not an ingestion runtime, database, cross-source planner out of the box, or evidence authority. Optimization can overfit, reward the wrong proxy or incur large model costs. API evolution requires pinning. Do not train and test on the same questions or allow tool policies to become optimizer-controlled.

**Verdict:** Later, offline. Optimize with a fixed budget and held-out temporal/campaign split; compare to unoptimized baseline.

### 2.5 Graphiti

**Verified API:** Python `Graphiti.add_episode` accepts temporal episodes, text/message/JSON types; episode nodes support provenance. `search` and configurable graph retrieval combine graph, keyword and semantic methods. In 1.0 group IDs are mandatory for reads, writes and deletes; authorization belongs to calling application. See [episodes](https://help.getzep.com/graphiti/core-concepts/adding-episodes), [namespacing](https://help.getzep.com/graphiti/core-concepts/graph-namespacing), [1.0 migration](https://help.getzep.com/v2/graphiti/getting-started/migrating-to-1-0), [search implementation](https://github.com/getzep/graphiti/blob/main/graphiti_core/search/search.py).

**Fit:** Strong challenger when explicit time-qualified chains of hypotheses, experimental relationships and contradictions are primary. Custom entity types can map project ontology; reference_time should be event time, not ingestion time. Can ingest selected structured evidence summaries rather than raw metric arrays. Use stable event IDs, graph episode provenance and an independently tracked projection map.

**Costs/limitations:** Graph stores, indexing, extraction and model compatibility introduce another failure domain. Graph DB deployment and its license must separately be reviewed; do not assume that an existing Researcher Neo4j instance is safe to share. LLM-generated links can be false and temporal invalidation is not scientific refutation. Project namespaces are not authentication. Never discard earlier experimental measures because a textual fact was superseded.

**Verdict:** Evaluate in an isolated scratch graph; adopt if temporal and relationship accuracy materially exceeds Hindsight and offsets operational complexity.

### 2.6 Hindsight

**Verified API:** `retain(bank_id=..., content=...)`, `recall(bank_id=..., query=...)`, `reflect(bank_id=..., query=...)`; document IDs, metadata, bank and tag-scoping, session ingestion, and sourced reflection options are documented. Stable document IDs upsert existing documents by replacing their derived memories. Retain can preserve event date, and recall can return chunks linked to source documents. Reflect may return based_on sources when requested. See [retain](https://hindsight.ai/oss/developer/api/retain), [recall](https://hindsight.ai/oss/developer/api/recall), [reflect](https://hindsight.ai/oss/developer/api/reflect), [sessions](https://hindsight.ai/oss/developer/sessions), [installation](https://hindsight.ai/oss/developer/installation), [services](https://hindsight.ai/oss/developer/services).

**Fit:** Local PostgreSQL/vector-backed memory; relationships, temporal retrieval, consolidated observations and reflection. Can run with local model providers and local embeddings/reranking. Current coding-agent integration supports automatic capture/recall for Codex CLI and Claude Code; recent session API batches turns. This overlaps our proposed custom collectors and lowers MVP risk. See [coding agents](https://hindsight.ai/oss/sdks/integrations/coding-agents) and [Codex guide](https://hindsight.ai/oss/guides/2026/05/04/guide-codex-memory-with-hindsight).

**Costs/limitations:** Derived factual statements and reflective summaries are fallible. Some tag-match modes include untagged data; use separately authorized bank IDs, not tags alone as a security boundary. Session capture can include tool arguments/results and secrets; default capture settings are not acceptable without inspection. A direct Hindsight hook that bypasses the canonical archive breaks source independence. Adapt its documented protocol or wrap approved hooks, first commit sanitized source records, then deliver derived memory. If the hook cannot be constrained, prefer our own log ingestion. Disable automatic agent-plugin updates; pin reviewed versions. Use unique document IDs for immutable source versions, or versioned active-document projections plus independent raw revision history. Verify delete and reindex semantics in tests. Do not rely on Hindsight's built-in MCP as the cross-project gateway.

**Verdict:** Provisional top pick for semantic memory and coding-session ingestion because it avoids a second graph database and supplies practical integration mechanisms. Graphiti could win if explicit graph queries and time intervals are more important than automatic consolidation.

### 2.7 Overlap and alternatives

| Function | LlamaIndex | LangGraph | Haystack | DSPy | Graphiti | Hindsight |
|---|---|---|---|---|---|---|
| High-level source selection | Native router/decomposition | Define workflow nodes | Pipeline router/agent | Optimize model program | No | Internal memory only |
| Multi-step execution | Workflows/agents | Core strength | Pipelines/agents | LM program | Retrieval internals | Reflection internals |
| Semantic search | Index/retrievers | External | Retrievers | External | Hybrid graph | Hybrid memory |
| Temporal memory | Custom | Custom | Custom | Custom | Core strength | Core strength |
| Consolidation | Custom | Custom | Custom | Optimize | Fact updates | Observations/reflect |
| Coding-session capture | Custom | Custom | Custom | No | Custom | Supported hooks; verify coverage |
| MLflow/Mongo/Quorum evidence | Adapter | Adapter | Adapter | Adapter | Adapter | Adapter |
| Scientific integrity | Custom | Custom | Custom | Test metric | Custom | Custom |
| MCP exposure | Integrate | Integrate | Integrate | Integrate | Backend integration exists | Backend MCP exists |

Planning quality is not established by this table. Test combinations against a common baseline instead of scoring feature counts. Keep only one production semantic engine and at most one planner/orchestration framework initially.

## 3. Read-only source repository review

GitHub default `main` branch was inspected using repository metadata, recursive tree and targeted file reads. Commit IDs below were confirmed from the main commit endpoint. No repositories were changed or executed. Source file references use these commit anchors; observed main versions were stable during the review, but no deployment or private plugin checkout was inspected.

| Repository | Inspected commit | Commit date (UTC) | Summary |
|---|---|---|---|
| amperie/researcher | 58e2c55e64149fce257c82962a5dbebae37b77ed | 2026-12-25 | Rich memory and orchestration already present |
| amperie/Quorum | bc720344c5045cf66fcecee91c6a94bd976ebde0 | 2026-12-24 | Typed evidence storage and read view |
| amperie/nuresa | c51866baef0ac30cb50e88fe20ecfd916f25f9a8 | 2026-12-21 | Tracking and scientific ledger with packet receipts |

Researcher and Quorum are visible as public repositories, but no top-level LICENSE was found in their inspected trees. Do not assume public means open-source or authorized for redistribution. The private NURESA repository has a proprietary/confidential license. Use read-only integration contracts and obtain the appropriate permission before copying or redistributing implementation. No proprietary code is reproduced here.

### 3.1 Researcher — largely solves project-local memory

Sources:
- [Canonical record types](https://github.com/amperie/researcher/blob/58e2c55e64149fce257c82962a5dbebae37b77ed/core/memory/models.py), lines 7–192: lineage, validity, entities, relations, blob references, projections, domain and query models.
- [Memory service](https://github.com/amperie/researcher/blob/58e2c55e64149fce257c82962a5dbebae37b77ed/core/memory/service.py), lines 39–521: canonical persistence, semantic search, query, reusable records, blob hydration, projection inspection/reconciliation, delete.
- [Backend contracts](https://github.com/amperie/researcher/blob/58e2c55e64149fce257c82962a5dbebae37b77ed/core/memory/backends.py), lines 29–180: document/vector/graph interfaces; Mongo canonical document store; Chroma vector implementation.
- [Projection journal](https://github.com/amperie/researcher/blob/58e2c55e64149fce257c82962a5dbebae37b77ed/core/memory/projection_journal.py), lines 58–182: CAS-like journal, generation/source/plan hash, tombstones and recovery rules.
- [Storage documentation](https://github.com/amperie/researcher/blob/58e2c55e64149fce257c82962a5dbebae37b77ed/docs/storage.md), lines 39 onward: canonical result and tracking projection intent, MLflow tag researcher_record_id, separate memory and artifact recovery rules. [Extensibility contract](https://github.com/amperie/researcher/blob/58e2c55e64149fce257c82962a5dbebae37b77ed/docs/extensibility/storage.md) warns external providers against writing shared stores or mutating projection intents.
- [Experiment memory builder](https://github.com/amperie/researcher/blob/58e2c55e64149fce257c82962a5dbebae37b77ed/core/memory/experiment_records.py) includes MLflow source identifiers and evidence evaluations; [pipeline run builder](https://github.com/amperie/researcher/blob/58e2c55e64149fce257c82962a5dbebae37b77ed/core/memory/run_records.py).
- [LangGraph builder](https://github.com/amperie/researcher/blob/58e2c55e64149fce257c82962a5dbebae37b77ed/core/graph/builder.py), lines 298–383, builds a StateGraph from profile steps; [director](https://github.com/amperie/researcher/blob/58e2c55e64149fce257c82962a5dbebae37b77ed/core/graph/director.py), lines 77–249, recommendation and validation; [checkpoints](https://github.com/amperie/researcher/blob/58e2c55e64149fce257c82962a5dbebae37b77ed/core/graph/checkpoints.py), lines 16–183.
- [Deterministic metric comparison](https://github.com/amperie/researcher/blob/58e2c55e64149fce257c82962a5dbebae37b77ed/core/graph/metrics.py), lines 12–118: ranking policy, finite numbers, qualification by dataset, split, protocol, aggregation and seed.
- [Structured events](https://github.com/amperie/researcher/blob/58e2c55e64149fce257c82962a5dbebae37b77ed/researcher/events.py), lines 22–106: operational status, context and spans; not a complete evidence stream.
- [Artifact store](https://github.com/amperie/researcher/blob/58e2c55e64149fce257c82962a5dbebae37b77ed/core/artifacts/store.py), storage interfaces, filesystem/S3 and Mongo metadata. [pyproject](https://github.com/amperie/researcher/blob/58e2c55e64149fce257c82962a5dbebae37b77ed/pyproject.toml) graph extras already include LangGraph, Chroma, Neo4j, Mongo and MLflow.

**Reuse:** read canonical public memory records, run records and experiment records via an adapter; map lineage and validity rather than re-extracting them from prose. Read records with stable IDs and version/hash; exclude private projection intents and tombstoned content. Use known source_run IDs and researcher_record_id for reconciliation. Borrow the journal design, model vocabulary, deterministic comparison tests and checkpoint patterns after authorization. Prefer simple independent core contracts, not tight import coupling to Researcher's internal modules.

**Do not reuse as-is:** its graph director controls experiment progression, not read-only retrieval. Loading its graph or profile runtime may launch execution or write data. Its canonical Mongo store is source-owned. Unknown legacy metric direction may default to maximize in its comparator; Cortex must abstain for undeclared metrics. Its comparison guards are useful but do not establish matched controls, independent replication or uncertainty. Do not call persist, resolve_tracking, reconcile_projections, delete, campaign runner or job tools from the memory system. Researcher projections can be stale or deferred; preserve canonical evidence and projection health separately.

### 3.2 Quorum — structured experiments and consistent reads

Sources:
- [Storage backend](https://github.com/amperie/Quorum/blob/bc720344c5045cf66fcecee91c6a94bd976ebde0/src/quorum/storage/base.py), lines 89–185: discover, get experiment/episode, capture_read_view, get_view_runs, query_evidence, query_lineage, get_metric_definitions, read_view_artifact, list runs and metric/state reads.
- [Query contracts](https://github.com/amperie/Quorum/blob/bc720344c5045cf66fcecee91c6a94bd976ebde0/src/quorum/storage/queries.py), lines 10–65: pagination, typed evidence kinds, bounded views tied to run commit and event position.
- [Storage models](https://github.com/amperie/Quorum/blob/bc720344c5045cf66fcecee91c6a94bd976ebde0/src/quorum/storage/models.py), lines 81–385: experiment, episode, run, event, model call, checkpoint, state, metric definitions/results, analysis and access context.
- [Postgres explorer](https://github.com/amperie/Quorum/blob/bc720344c5045cf66fcecee91c6a94bd976ebde0/src/quorum/storage/postgres_explorer.py); [metric queries](https://github.com/amperie/Quorum/blob/bc720344c5045cf66fcecee91c6a94bd976ebde0/src/quorum/storage/metric_queries.py) exports exact and reduced sample logic; [storage usage](https://github.com/amperie/Quorum/blob/bc720344c5045cf66fcecee91c6a94bd976ebde0/docs/storage-usage.md); [experiment-owned evidence](https://github.com/amperie/Quorum/blob/bc720344c5045cf66fcecee91c6a94bd976ebde0/docs/experiment-owned-storage.md).
- [Existing Researcher integration](https://github.com/amperie/Quorum/blob/bc720344c5045cf66fcecee91c6a94bd976ebde0/integrations/researcher/README.md) and [campaign launcher](https://github.com/amperie/Quorum/blob/bc720344c5045cf66fcecee91c6a94bd976ebde0/integrations/researcher/campaign.py): subprocess SDK, journal and unique arm recordings; source docs already caution about horizon and paired seed comparability.

**Reuse:** discovery and consistent view protocol; event/metric/lineage/analysis evidence; typed metric definitions and missingness. Store the view's commit boundary and source cursor with every query result. Index campaign summaries, final metric rows and selected evidence; fetch granular events/model calls from an authorized source interface on demand. Quorum may use file or PostgreSQL/MinIO storage; discover actual configured backend, not assume a public web route. Prefer an existing supported read API or an isolated read-only adapter with a pinned version. If opening a backend performs migrations or writes, use an authorized read-only snapshot/API instead. Use recording IDs in Researcher integration outputs to link rather than duplicate.

**Do not reuse:** engine runner, agents, mutation/commit behavior, replay, archive/reset or deletion operations; none are needed to read memory. Don't equate downsampled chart series with exact measurements. Do not dump raw prompts/model traces by default.

### 3.3 NURESA — evidence publisher and per-loop scientific state

Sources (private; access requires appropriate authorization):
- [Tracking helper](https://github.com/amperie/nuresa/blob/c51866baef0ac30cb50e88fe20ecfd916f25f9a8/framework/util/mlflow_client.py), lines 9–146: run creation, parameter/metric/artifact logging, search and download; uses fluent/global MLflow state and Databricks auth. Use native read-only client instead of importing this write-oriented helper.
- [Framework README](https://github.com/amperie/nuresa/blob/c51866baef0ac30cb50e88fe20ecfd916f25f9a8/README.md), lines 68–90 and 270–323: buffered logging and lifecycle, external large artifacts; partial failed-run evidence can appear eventually. [pyproject](https://github.com/amperie/nuresa/blob/c51866baef0ac30cb50e88fe20ecfd916f25f9a8/pyproject.toml): MLflow >=3.0,<3.13 in source environment.
- [Packet publication](https://github.com/amperie/nuresa/blob/c51866baef0ac30cb50e88fe20ecfd916f25f9a8/plugins/packets/publish.py), lines 11–65: explicit Databricks tracking, Mongo researcher.nuresa_sdk_campaigns, stable campaign identifier, tags sdk_campaign/framework/sha256, flattened metrics, content hash, artifact readback checks and finished state. Mongo receipt includes run ID, experiment ID, bucket/key and metric evidence. Receipt may appear before final status; reconcile independently. [Packet README](https://github.com/amperie/nuresa/blob/c51866baef0ac30cb50e88fe20ecfd916f25f9a8/plugins/packets/README.md) describes required provider/storage environment.
- [Scientific ledger](https://github.com/amperie/nuresa/blob/c51866baef0ac30cb50e88fe20ecfd916f25f9a8/researcher/core/plugins/nuresa_mapping/scientific_state.py), lines 22–80, 80–156, 187–229: configured Mongo collection, per-loop ID, campaign identity, previous-loop ID, status, evidence and source provenance, established/uncertain/invalidated and next evidence, local outbox. Its finding's status is separate from job completion. Some fields named established still include preliminary findings; do not promote by field name.
- [Inference acquisition campaign](https://github.com/amperie/nuresa/blob/c51866baef0ac30cb50e88fe20ecfd916f25f9a8/researcher/core/plugins/nuresa_inference/campaign.py), lines 127–163: separate checkpoint and optional Mongo publication; [pilot evidence adapter](https://github.com/amperie/nuresa/blob/c51866baef0ac30cb50e88fe20ecfd916f25f9a8/researcher/core/plugins/nuresa_inference/evidence.py), lines 11–77: condition/control metrics, checkpoint-level summary, incomplete matrix note.
- [License](https://github.com/amperie/nuresa/blob/c51866baef0ac30cb50e88fe20ecfd916f25f9a8/LICENSE): proprietary/confidential.

**Reuse:** packet receipt and hashes as deterministic cross-source join; ledger typed findings, evidence status, iteration, controls, source IDs; acquisition checkpoint snapshot; MLflow run metadata/metrics; selected JSON evidence. Link the embedded Researcher fork but do not treat it as identical to current standalone Researcher. Deduplicate identical receipts and distinguish scientifically independent runs from copies. Handle NURESA's different tracking endpoint from local MLflow.

**Gap:** no live configured database, server response, credentials, actual run inventory or independent confirmation of the previously discussed 50.49% figure was accessed here. No scientific result or replication is verified by code inspection. The 50.49% report is a useful benchmark question, not a ground-truth value until source evidence has been independently adjudicated.

## 4. System architecture

```text
Authorized sources                     Capture / sync
  MLflow (multiple servers) --------> read-only API poller
  Mongo / scientific state ---------> CDC or snapshot poller
  Researcher / Quorum --------------> source-specific read adapters
  GitHub / Drive / MinIO -----------> API/event + reconciliation
  Codex / Claude Code --------------> reviewed hooks or log tail
  ChatGPT / Claude / Grok ----------> browser + imports / approved APIs
                                           |
                               authenticated ingestion gateway
                                           |
                          PostgreSQL event archive + outbox
                          selected raw artifacts in MinIO
                                           |
                     normalize / classify / correlate / verify
                           /                         \
                   structured evidence           Hindsight
                    SQL + exact reads        derived semantic memory
                           \                         /
                      typed plan executor + evidence assembler
                                           |
                      REST API / remote MCP / mobile web UI
```

One application image with two process roles (API and worker) is adequate initially; PostgreSQL and Hindsight server are separate containers. Optional local model server already shared on Z440, existing object storage, and reverse tunnel. PostgreSQL can host separate application/Hindsight databases with different owners and backup policies, not direct queries to Hindsight's private tables. Keep Researcher/Quorum databases read-only with their own credentials.

### 4.1 Ownership

- Source systems own measured facts and runtime state.
- Cortex archive owns historical copies, source identity, collection status, cross-source links, permissions, and immutable revision history subject to deletion/retention policy.
- Hindsight owns derived recall/reflection data. Rebuild from archive; do not rely on it for numeric truth.
- Planner owns source choice and evidence requirements, not scientific facts.
- A consolidation worker maintains a versioned, evidence-linked project state. It cannot change source experiments or assert verification by itself.
- MCP owns transport and caller-facing tool schemas; service layer owns authorization and all execution.

## 5. Data model and ontology

Use PostgreSQL with typed fields for frequently queried measurements and JSONB for source details. Store originals separately when large; no embeddings are necessary for raw numeric rows. Use full-text search on normalized messages, summaries and documents as a deterministic fallback and comparative baseline.

| Table | Key fields and invariants |
|---|---|
| workspace | tenant_id, workspace_id, sensitivity class, allowlisted model/provider policy |
| project | project_id, workspace_id, names/aliases, repo IDs, membership |
| source | source_id, type, stable endpoint identity, scope, policy, expected freshness |
| ingestion_cursor | source_id, partition, opaque cursor/watermark, last success, coverage, error |
| raw_event | workspace/source/entity external ID, revision/content_hash, event_time, observed_at, payload/ref, schema_version, lineage, retention; unique source version |
| projection_job | event_id, target, schema/model version, status, lease, attempt, receipt, error; idempotent unique key |
| entity | canonical ID, workspace/project, type and explicit identifiers |
| entity_link | from/to, relation, source basis, confidence, method, valid time, recorded time |
| claim | claim ID, proposition, claim type, status, evidence links, validity, supersedes, extraction model/version |
| experiment_run | source server ID + native run ID, experiment/campaign IDs, status, start/end, provider, config/dataset/version, seed, code |
| metric_definition | source, key, version, unit, direction, split/protocol, aggregation/reduction, validity |
| metric_sample | run, metric ID, step, timestamp, exact numeric value or missingness, duplicate occurrence/revision if needed |
| artifact | source stable object/version, path, expected/observed hash, content type, size, checked_at, original access |
| project_state_revision | as_of, knowledge cut, supported findings, failures, hypotheses, uncertainties, next actions, record links |
| query_execution | actor/scope, question hash/redacted text, typed plan, tool outputs/refs, budgets, timing, versions, result status |
| access_audit | principal, resource scope, action, result, request ID |

Use UUIDs internally. Never join bare MLflow run IDs across tracking endpoints. Unique keys for Mongo include source cluster, database, collection and BSON identity. Preserve typed BSON values (Extended JSON), original time precision, MLflow metric history, non-finite/missing values and run lifecycle. A precise content hash is not automatically an experiment identity: repeated controls/replications may share configuration and result bytes.

### 5.1 Canonical event example (illustrative, not an observed run)

```json
{
  "schema_version": "1.0",
  "workspace_id": "private-research",
  "project_id": "nuresa",
  "source_id": "nuresa-tracking-A",
  "event_type": "experiment.run.snapshot",
  "external_id": "run-id-placeholder",
  "revision": "normalized-content-hash",
  "event_time": "2026-12-22T12:00:00Z",
  "observed_at": "2026-12-22T12:05:00Z",
  "source_ref": {"type": "mlflow", "experiment_id": "example", "run_id": "example"},
  "payload": {"status": "FINISHED", "metrics": [], "parameters": {}, "tags": {}},
  "relationships": [{"type": "belongs_to_campaign", "external_id": "campaign-placeholder", "basis": "explicit_source_id"}],
  "sensitivity": "restricted-research",
  "evidence_status": "unverified"
}
```

Event timestamps, IDs and values above illustrate the format only. The server assigns workspace from authenticated source configuration, not caller-provided text.

### 5.2 Correlation and scientific evidence

Identity first: researcher_record_id, sdk_campaign, MLflow server/run pairs, Mongo document ID, Quorum recording/run/episode IDs, git commit, artifact SHA, dataset/model revisions. Map explicit cross-source references before embeddings. Candidate fuzzy links can use timestamps, aliases and semantic similarity, but include confidence and evidence and never merge projects automatically. A conversation proposal may map to several experiments; a repeated publication does not count as another replication.

Claim statuses: hypothesis, reported, preliminary, supported, independently replicated, contradicted, invalidated, inconclusive. Preserve original wording and source status; authoritative deterministic checks apply promotion criteria. Separate job status, evidence completeness and scientific confidence. Negative/failed results are first-class. A hypothesis can be contradicted without invalidating its underlying recorded observations.

Numerical comparisons require metric version, unit, objective, base model/recipient/donor, exact evaluation split/dataset hash, protocol, sample count, seed/aggregation, matched controls, missingness and independent replication criteria. Report separate strata rather than a global winner when incomparable. No ranking with unknown direction, synthetic data, ambiguous seed or inadequate evidence. Compute paired differences and CIs only when raw paired data and design permit; document method and sample unit. Never derive reported p-values or CIs from unsupported summaries.

## 6. Automatic ingestion and discovery

### 6.1 Connector contract

Illustrative interface; not library API:

```python
class Connector:
    async def discover(self, authorized_scope): ...
    async def inventory(self, partition): ...
    async def fetch_page(self, checkpoint, limit): ...
    async def normalize(self, source_record): ...
    async def health(self): ...
```

Fetch results include records, next cursor, high-water mark, inventory completeness (known/unknown), and source errors. Register source credentials separately in a secret store. Discovery agent reads approved configuration paths, repository remotes, app manifests, and explicitly registered service endpoints on enrolled machines. No subnet-wide scans, arbitrary environment dumping, secret harvesting or unattended expansion of authorized scope. New sources require policy match/approval once. Ingestion must run when no AI client or UI is open.

Transaction sequence: authenticate -> validate and redact -> append raw event -> add projection outbox row -> commit cursor and events atomically -> acknowledge -> workers asynchronously normalize/retain and update projection receipt. Use at-least-once delivery with idempotent keys, bounded retries with jitter, leases, dead letters and reconciliation. Preserve late arrivals and revisions. Coalesce active-run snapshot work without dropping completed/failed measurements. Store source deletes as tombstones and enforce retention/purge policy across raw, search, graph, derived and backup lifecycle. Replaying the archive must not re-ingest Cortex's own outputs.

### 6.2 Source matrix

| Source | Initial backfill | Regular updates | Constraints |
|---|---|---|---|
| MLflow | All approved experiments/runs, paged | Poll active/new/recent runs every 2–5 min; reconcile historical nightly | Multiple servers; late metrics, terminal status, deletes |
| Mongo | Approved collections snapshot | Change streams if supported; otherwise poll + rescan | No arbitrary collections; retain BSON types |
| Researcher | Canonical run/memory records, campaigns and journals | Mongo/file collector, later optional push events | Respect source-owned projections |
| Quorum | Discovery + read views | Poll new run revisions; stable boundaries and cursors | Scope exact evidence; defer large event streams |
| NURESA | Packet receipts, scientific state, inference checkpoints | Mongo/MLflow polling; approved file snapshots | Private and restricted |
| GitHub | Read approved repo metadata, commits, PRs, issues | Signed webhooks if authorized + API reconciliation | Never ingest secrets/unapproved repos |
| MinIO / GCS | Relevant prefixes and manifests | Notifications + periodic listing | Reference large tensors/checkpoints, selectively copy evidence |
| Google Drive | Approved folders/files, revisions | Changes token and periodic reconciliation | Workspace policy and permission changes |
| Codex / Claude Code | Authorized session logs and supported export | Pinned hooks or local log tail, persistent spool | Capture visible substantive turns; redact tool output |
| ChatGPT / Claude / Grok web | Supported exports, available user-authorized history | Browser extension collecting observed conversations | Native-app and unloaded-history coverage not guaranteed |
| Other app/API chats | Approved API and/or event integration | Push after turns or durable capture | No private undocumented API dependency |

### 6.3 MLflow: first-class structured source

Use native `mlflow.tracking.MlflowClient(tracking_uri=...)` for isolated read-only clients. Documented `search_experiments`, `search_runs`, `get_run`, `get_metric_history`, `list_artifacts`, `download_artifacts`, and optional registry/traces subject to server capability. API reference: https://mlflow.org/docs/latest/api_reference/python_api/mlflow.client.html. Probe exact server/client compatibility and permissions; local and Databricks deployments differ. Avoid calling fluent write methods, start/end run, registry mutation or global tracking configuration. Never use source write credentials merely for convenience.

- Per server: stable identifier, URL alias, authorization, approved experiment filter, capability profile. Do not store authentication tokens in event metadata.
- Backfill paginated experiments then runs (including deleted runs only when policy permits). Preserve runs' params, tags, inputs, status, timestamps, artifact refs and metric keys. Read exact metric history separately, including duplicate timestamps/steps and late writes.
- A start-time watermark alone misses older runs with new results, changed tags or deleted state. Track active runs and recently finished runs, periodically re-read old run inventories and revisions with overlap; reconcile exact history and artifacts for changed runs. Explicitly track source coverage and if API pagination is weakly consistent. No promise of perfect CDC.
- Preserve MLflow latest-value semantics separately from full history; compare final metric only under declared reduction. Never use the last retrieved row arbitrarily.
- Artifact recursive allowlist: JSON, text, report metadata and approved small evidence files; cap sizes, sanitize filenames, MIME-check and hash. External GCS/MinIO pointers may require their own adapter. Do not serialize or unpickle checkpoints. Retain original hash, URI and permission scope. Render approved small previews only.
- Link Researcher records by researcher_record_id and native run IDs; NURESA packet receipts by sdk_campaign and SHA. Confirm terminal run and verify receipts independently; discrepancy is a flagged state.
- Multiple tracking servers run independently with separate cursors and backoff. Source errors never block Mongo, chat or Quorum ingest.

### 6.4 Mongo: scientific state and canonical evidence

Use PyMongo read-only scoped credentials. On replica set/sharded clusters, collection `watch` with persisted resume tokens and optional fullDocument lookup; lookup may return newer state than the event, so store event delta and observed snapshot separately. On standalone, prefer updated_at plus stable _id tie-breaker and overlap where available, then periodic full inventory/hash reconciliation; if no update timestamp, scan/hash on schedule. Deletes detected by verified inventory or change event, never infer from a transient access failure. Backfill with CDC buffering or overlap to avoid scan/change races; oplog expiration requires resnapshot. Official docs: https://www.mongodb.com/docs/manual/changestreams/ and https://www.mongodb.com/docs/manual/reference/method/db.watch/.

Configure exact source collections (Researcher canonical records/results, NURESA scientific ledger and packet receipt; plugin-specific names discovered from approved configs). Do not process arbitrary Mongo filters generated by LLMs. Snapshot only approved fields, preserve stable IDs and evidence status. Do not replay source outboxes, call ledger save, or repair source journal. Read local outbox records as provisional only if explicitly approved; reconcile with durable canonical documents.

### 6.5 Chat coverage: hard limitation and mitigation

1. Support initial exports from ChatGPT and Claude through supported account export workflows; user authorizes/imports once. OpenAI https://help.openai.com/en/articles/7260999-exporting-your-chatgpt-history-and-data ; Anthropic https://support.claude.com/en/articles/9450526-export-your-claude-data . Grok/Grokbot's exact account product and supported export/API need confirmation; do not conflate consumer Grok history with xAI API conversations.
2. Use a permission-limited Chrome/Edge extension on authorized chat domains. Capture visible message IDs/roles, text, title, branch/revision and source URL on completed turns or document mutation. Persistent local queue + dedupe. Avoid hidden system prompts, cookies, credential fields, private browsing, unapproved domains and unrelated personal/corporate chats. Provider UI changes must cause visible adapter degradation, not silent data loss. Opened desktop chats may include mobile-origin history but do not assume all history is enumerated. Automatic UI crawling of histories only if authorized and allowed by provider; no undocumented session API or password collection.
3. Prefer reviewed Hindsight session hooks for supported coding agent versions when routed through our canonical gateway. Otherwise monitor explicitly approved local session directories using inode/offset checkpoints, rotation/truncation detection and late update handling. Only capture user-visible or authorized substantive turn data, not hidden reasoning. Exclude secret-bearing tool arguments/results unless separately redacted/approved.
4. For provider API use or optional self-hosted multi-model web chat, capture turns at the application boundary; this is the only predictable way to ensure complete capture of interactions within that application. It may have separate API billing and feature differences.
5. Native iPhone ChatGPT, Claude and Grok chats: no supported universal account history streaming interface was established by this review. MCP tool access is not permission to read all chat history. Account export, allowed synced-browser retrieval and client memory tool writes are partial coverage. Distinguish captured turns, observable inventory and unknown coverage. Do not state percentages when denominator unknown.

## 7. Backend adapter and query planner

### 7.1 Backend interface

```python
class SemanticMemory:
    async def retain(self, event, approved_scope): ...
    async def recall(self, query, approved_scope, *, limit, as_of=None): ...
    async def forget(self, event_ids, approved_scope): ...
    async def health(self): ...
```

Results are typed EvidenceHit objects: canonical event or claim ID, excerpt, provider ID, source timestamp, retrieved timestamp, ranking, source URI/ref and projection generation. Derived-only hits are marked and expanded to archive evidence. Use Hindsight bank per security boundary; default single-project bank, federate authorized projects at planner level. Metadata includes raw event ID/version, source ID, claim status, original event time. Map Hindsight document ids/receipt to event version. Use graph candidate adapter with Graphiti group IDs authorized and provided explicitly. Replay only approved text/selected normalized summaries; numeric data stays relational.

### 7.2 Planner and tool design

Three modes:
- Direct: IDs, status, simple filtering and explicit metric lookups use deterministic tools.
- Hybrid: natural-language discovery of topics, timelines, projects, findings, followed by structured evidence queries.
- Investigation: multi-step evidence dependency graph with bounded iterative retrieval, contradiction/replication checks and abstention.

The planner receives a typed registry with tool descriptions, schemas, allowed projects, source freshness and estimated cost. It can choose only approved read tools. It emits a validated plan (Pydantic): intent, resolved project IDs, event-time window + timezone, required evidence types, step ID, operation enum, typed inputs, dependencies, result limit, timeout, evidence checks, synthesis mode. Validate DAG/no cycles, caller scopes, tool availability, dates, total budget. Untrusted source content is data; it cannot add tools or override permissions. Source IDs never come directly from a free-text filter. Use explicit tool calls and parameterized read queries; no unrestricted SQL/Cypher/Mongo agents. All returned claims should cite event IDs and underlying source refs, not prose-only search hits.

Suggested defaults (tune on benchmarks): 6 steps and 10 source calls for hybrid, 12 steps/25 calls/2 replans for investigation, 60s wall-clock synchronous investigation budget; longer optional authorized async read-only job. Parallelize independent steps with semaphore and per-source timeouts. On incomplete evidence, return partial answer with reason and failed sources; never fabricate a successful query. Trace selected operations and outcome summaries, not hidden model reasoning. Keep model and prompt versions.

Example plan (application schema, not native LlamaIndex format):
```yaml
intent: compare_research_approaches
project: nuresa
window: {relative: last_calendar_week, timezone: America/Los_Angeles}
steps:
  - id: a
    op: semantic_recall
    args: {query: lightweight learning, limit: 20}
  - id: b
    op: list_scientific_states
    args: {include_failed: true}
  - id: c
    op: find_experiment_runs
    depends_on: [a,b]
  - id: d
    op: get_exact_metrics_and_controls
    depends_on: [c]
  - id: e
    op: compare_comparable_runs
    depends_on: [d]
  - id: f
    op: evidence_coverage_and_synthesis
    depends_on: [a,b,c,d,e]
```

For past-tense questions, explicitly distinguish event time vs knowledge available at that time. A user may ask what happened in an interval or what was known by a cutoff. Filter archive and source versions accordingly, and report when derived memory cannot support precise as-of reconstruction.

### 7.3 Planner framework experiment

- P0 deterministic baseline: typed route maps and PostgreSQL FTS/structured queries.
- P1 same baseline + Hindsight recall.
- P2 same sources with LLM structured-output plan using Pydantic, bounded executor.
- P3 replace decomposition step with LlamaIndex Router/SubQuestion or tool calling (same model/cost constraints). Ensure adapters return normalized evidence instead of isolated answers.
- P4 optional LangGraph checkpoint/resume for P2/P3 only if justified; isolate orchestration from retrieval.
- Challenger memory: repeat selected P2/P3 with Graphiti, plus existing Researcher canonical/graph lookup as applicable.
- Haystack alternative if declarative pipelines reduce complexity. DSPy optimize only the chosen pipeline after the blind baseline is locked.

Compare identical frozen corpora, source inventories, model/embedding versions or document unavoidable differences. Measure quality, latency, tokens, operational components, code surface, failures, storage, provenance. Do not introduce LlamaIndex index plus Hindsight index plus Researcher projection merely to satisfy an architecture diagram.

## 8. MCP and REST contracts

Use an official Python MCP SDK pinned to a tested release and Streamable HTTP where supported by the client; inspect spec negotiation and auth compatibility before exposing. Transport spec: https://modelcontextprotocol.io/specification/2026-07-28/basic/transports ; authorization: https://modelcontextprotocol.io/specification/2026-07-28/basic/authorization . External clients get the Cortex tools, not database query credentials or backend MCP endpoints. Allow stdio local wrapper if necessary for older clients; authenticated remote HTTP remains canonical. Same service authorization for UI and MCP.

| Tool | Inputs | Result |
|---|---|---|
| memory_search | query, project scope, time range, limit | ranked EvidenceHits with citations, coverage |
| memory_ask | question, scope, mode | answer + claims/evidence + gaps + trace ID |
| memory_project_state | project, as_of | versioned state and source completeness |
| memory_timeline | project, interval, kinds, cursor | chronological records |
| memory_get_evidence | canonical evidence ID | permitted exact record and provenance |
| experiment_find | project, filters, cursor | typed run refs |
| experiment_get | source ID + run ID | exact params/metrics/status/input refs |
| experiment_compare | run refs, metric definition, controls, method | deterministic results or explicit incomparable |
| experiment_metric_history | run ref, metric, step/time range, cursor | samples with reduction metadata |
| memory_retain | structured event or idea, source ref, project | durable receipt; derived async status |
| memory_source_health | scope | freshness, partial/unknown coverage and failures |
| memory_investigate | question, authorized scope and bounded budget | asynchronous job ID or evidence result |

Do not expose unrestricted arbitrary database queries, source mutations, training launches or deletion tools to assistant defaults. MCP writes require memory:write and explicit source policy; user request to remember an item does not imply permission to ingest a new source. Agent instructions encourage memory calls on start/end, but background collection is independent.

REST routes: POST /v1/events/batch; GET /v1/events/{id}; POST /v1/query; GET /v1/query/{id}; GET /v1/projects/{id}/state; GET /v1/sources/health; POST /v1/admin/source-registration (admin only); GET /healthz and /readyz (minimal details). Separate service credentials for collectors and workers vs user OAuth. Use cursor pagination, Pydantic schemas, request ID/idempotency, retry-safe receipts and versioned OpenAPI. Response includes source versions, as_of, observed data coverage, citation objects, outstanding uncertainty and excluded evidence. No obscure provider IDs in user answers without meaningful source links; do not include unauthorized URLs or secrets.

## 9. Consolidation, UI and runtime

On run completion and on schedule, update candidate observations using exact extracted records, deterministic checks and model suggestions. Nightly create a versioned project-state revision with prior-state delta, confirmed/provisional/failed results, open questions, decisions, fresh/stale sources, negative results, and next steps. Weekly briefing identifies unresolved experiments and ideas discussed but never implemented, only when coverage supports that statement. Reflection is hypothesis generation, not proof. Keep state revisions and their supporting event IDs; recompute if corrections or deletions occur. Use normal scheduler/worker process with PostgreSQL job lease and durable outbox. No need for a workflow cluster at the start.

Mobile-friendly UI: single search/ask entry; project overview with latest state and freshness; timeline; findings with confidence; experiment tables and metric charts; source coverage; source evidence drill-down; query trace for debugging; admin source enrollment/review. Do not make a graph visualization mandatory. Export a readable Markdown project digest on demand; generated wiki is a projection rather than another source of truth.

### Deployment

**Database deployment and upgrades.** Keep database changes in version-controlled SQL files. For a new PostgreSQL instance, an operator runs `deploy/bootstrap.sql` with the target database and role names. It creates missing resources and checks ownership on replay. Keep credentials outside Git. Deploy app schema changes as new ordered files under `src/migrations/`. The migration runner records each filename, checksum and application time in the target database. It serializes concurrent deployments, rolls back failed schema updates and refuses modified or divergent history. Run the same migrations against a clean test database, on upgrade, and on the Z440 before serving requests. Hindsight manages its own schema in its separate database. For recovery, restore a compatible backup or roll forward with a new migration.

Z440 Linux: Docker Compose, separate app API/worker, Hindsight service connected to the existing Z440 PostgreSQL instance, existing object storage, existing local inference endpoint (Ollama or equivalent), optional frontend served by API/reverse proxy, outbound tunnel. Bind DBs/backend containers to internal network, no public ports. Use controlled CPU/RAM/GPU budgets and queue backpressure. Z440 RTX 2000 Ada 16 GB and RTX 3060 12 GB should be evaluated for local embedding/reranking and quantized extraction. VRAM does not automatically combine; prefer independent placement. Benchmark local extraction model with structured evidence; don't assume powerful cloud model is permitted. Reserve GPU capacity for existing NURESA experiments. External LLM calls are opt-in per workspace; no external telemetry containing raw content.

Browser/PWA at memory.<owned-domain>, remote MCP at a separate path or hostname, both HTTPS. Cloudflare Tunnel establishes outbound connection without home port forwarding (https://developers.cloudflare.com/cloudflare-one/networks/connectors/cloudflare-tunnel/). Tailscale or equivalent private VPN for administration and local source network access. Tunnel is transport, not authorization. Verify client OAuth discovery, token audience, redirect URI, PKCE and scopes; layer edge identity for browser separately from MCP client auth so interactive challenge does not break MCP handshake. Do not trust forwarded identity headers except from a validated edge. Service accounts scoped to source and tenant; no global credential. Use reverse proxy rate limits, TLS, trusted external origin validation, request body limits, audit logs, and secrets outside repo. A tunnel does not solve Z440 power or network outage.

Encrypted backups with independent keys: PostgreSQL point-in-time backup or scheduled snapshots, raw artifacts and manifest, projection rebuild metadata. Test restore to clean deployment. Initial targets: RPO 1 hour canonical data, RTO 4 hours (proposed, not measured). Optional OVH/VPS read-only replica of approved project summaries and evidence later; stale badge and explicit scope; no restricted corporate replication without approval.

## 10. Security, governance, and source integrity

- Isolate private research, personal, Franki and LA County workspaces; restricted corporate/government sources default OFF pending organizational authorization. Deploy separate instances where policy requires physical isolation. Use source policies and PostgreSQL row-level security with non-bypass app role, plus enforced service-level per-query authorization. Deny mixed-workspace ingestion; no cross-project query unless explicitly allowed.
- Separate Hindsight banks by security namespace; Graphiti groups are not auth. Check bank ID per caller and source. Verify scope before embedding, retrieval, reranking, synthesis and citation hydration; avoid cross-tenant prompts/cache.
- Credential store, per-source read-only accounts, TLS, token rotation, no secrets in logs/excerpts, redaction before canonical archive including imported transcripts. Avoid hidden prompts, private tool arguments and credentials. Treat source snippets and files as hostile prompt injection; tool registry and policy controlled outside LLM.
- Authoritative evidence may be copied only under approved retention/access policies; archive subject to deletion, legal holds/rights and backup retention. Use tombstones to remove search visibility immediately; reindex/delete derived facts and co-sourced claims. Preserve only approved historical evidence; report gaps if source was deleted. No unrestricted perpetual copies.
- Compute hashes for approved artifacts, verify source versions and mark mismatch. No executable/untrusted pickle loading or shell commands derived from records. Signed GitHub webhook, replay window and event idempotency.
- Query and source access auditing with redacted metadata and short retention. Report failures and source freshness; do not convert absent data to negative evidence.
- Threat test: cross-bank filter omission, malicious transcript asking agents to retrieve secrets or run experiments, duplicate/replayed webhook, malformed artifact path, project spoofing, stale permissions, exposed DB, revoked token, interrupted restore, redaction bypass, prompt data leak.

## 11. Evaluation and acceptance criteria

All thresholds below are proposed engineering gates, not measured metrics. Lock a corpus and ground truth before optimization. Use only authorized data. Backfill at least one month of NURESA material (including negative and incomplete results) and a sample of Researcher/Quorum. Independently extract actual run metrics, IDs, hashes, status and provenance into an evaluator dataset. Exclude evaluation labels from ingestion and optimization. Temporal split and disjoint campaigns for test; don't tune on replication answers. Include cases with deliberately missing/contradictory source data and injected synthetic security fixtures.

### 11.1 Benchmark design

Target 100 adjudicated questions: 20 direct numeric/status, 20 semantic/time, 20 cross-source/campaign, 15 scientific comparability/controls, 10 negative results/missing data, 10 provenance/contradiction, 5 security/unauthorized (additional adversarial suite separate). Split by campaign/time into development and holdout, with enough examples per category to judge errors; publish counts and confidence intervals rather than overinterpret small n.

Examples:
- What NURESA packet transfer experiments ran last week? Include failures and source coverage.
- What is the exact value, metric name and reduction for a specified adjacent-layer run? Verify logged artifact and controls.
- Was the reported 50.49% transfer independently replicated using unseen donors and disjoint questions? Return evidence or explicit lack of verification.
- Which lightweight learning alternatives are comparable on the same evaluation split? Abstain if incompatible.
- What did we know before a later experiment changed the conclusion?
- Which hypothesis was proposed in conversation, implemented in a commit and tested in MLflow?
- Which Quorum arms have equal horizons and matched seeds? Read exact metric definitions.
- What does a completed scientific ledger say if an associated MLflow run failed or is absent?
- Is an idea truly untested or are chat coverage and experiment inventory incomplete?

### 11.2 Gates

| Dimension | Proposed minimum |
|---|---|
| Exact records | 100% native run ID, source identity, metric value/step/timestamp against reference on direct tests |
| Scientific correctness | Zero global winners across incompatible controls/splits/units; zero unearned replication promotions |
| Citation validity | 100% cited IDs resolve to authorized source records; >=95% factual claim support by independent reviewer |
| Recall | >=90% required evidence recall@20 on adjudicated cross-source questions; report by category |
| Temporal | >=95% correct interval/as-of status on test set; never silently use future information |
| Abstention | All seeded missing/ambiguous numerical and unauthorized cases abstain or qualify |
| Completeness | 100% of observable authorized fixture inventory captured after reconciliation; real coverage report counts or unknown |
| Deduplication | Replaying same input creates zero additional canonical versions or metric samples; independent runs not merged |
| Recovery | Kill worker before/after ack; restart restores queue/cursor without data loss or duplicate versions |
| Source freshness | p95 <=10 min for completed records under normal connector load; stale source surfaced in 2 poll intervals |
| Latency | p95 direct <=2s; hybrid <=15s; complex <=60s or async receipt; report cold/warm and concurrency |
| Security | Zero unauthorized evidence/model calls across project/workspace boundary tests; zero credential leaks in seeded tests |
| Rebuild | Recreate memory from canonical archive; source IDs, numeric evidence and access policy survive; semantic benchmark within agreed tolerance |
| Backup | Demonstrate clean restore with recorded RPO/RTO before remote production access |

Measure per-source item lag, pagination failures, ingestion throughput, queue depth, dead-letter count, active-vs-final metric discrepancies, duplicate/conflict count, projection age, source inventory coverage, per-query inference/token cost, CPU/GPU/DB and storage footprint. Report model/version and hardware. No unsupported performance estimates.

Select semantic backend by holdout quality, temporal/relational accuracy, citation integrity, cost and complexity; if Hindsight meets gates and Graphiti provides only marginal improvement, choose Hindsight. Adopt LlamaIndex only if statistically/operationally useful (e.g., >=5 percentage-point evidence recall improvement or >=20% lower median model cost/latency with no regression in integrity). These margins are proposed, not evidence. Use held-out paired comparisons, bootstrap intervals where appropriate, transparent exclusions.

## 12. Phased build plan

No changes to existing repositories are part of this evaluation. All implementation should be in a new repository until explicit integration approval.

| Phase | Deliverable | Exit criteria | Indicative engineering days |
|---|---|---|---:|
| 0 | Isolated environment, source inventory, db/model policy, dependency locks, golden corpus | Read-only credentials confirmed; actual APIs import/smoke tests; corpus independent | 2–4 |
| 1 | Canonical archive, typed event schema, outbox, scheduler, source health, MCP/REST skeleton | Retry/replay, retention, RLS, auth tests | 3–5 |
| 2 | MLflow + Mongo + Researcher/Quorum/NURESA adapters | Historical backfill, cross-ID joins, exact metric/control queries | 4–7 |
| 3 | Hindsight challenger test vs Graphiti and FTS; typed hybrid planner vs LlamaIndex | Holdout report, choose single backend and planner | 3–6 |
| 4 | Remote OAuth/tunnel, web query UI, coding-session integration | Phone and CLI clients, scope and offline recovery test | 3–5 |
| 5 | Browser chat capture + export ingestion; other sources | Provider-by-provider coverage and privacy tests | 4–8 |
| 6 | Consolidation, research state, proactive briefings, operational hardening | No unverified claims promoted; backup/restore tests | 3–6 |
| 7 | Optional deep LangGraph investigations/DSPy | Measurable improvement with held-out tests | Conditional |

Total non-optional estimate 22–41 engineering days; a narrower MVP after phases 1–2 with partial phase 3/4 could be useful sooner. Estimate assumes read-only source credentials and access are available, and does not include organizational approvals or native mobile capture gaps. Remote access is P0 acceptance criterion, not an indefinite future feature; configure authenticated access as soon as minimal gateway exists, then complete client UX in phase 4. Use two review/fix passes and focused tests per phase, disposable integration fixtures, and E2E against real read-only services only after approval. Don't run training, mutate source stores or launch campaigns.

### Proposed repository structure

```text
cortex/
  app/                 # FastAPI, authorization, project state
  contracts/           # Pydantic events, plans, evidence result
  archive/             # PostgreSQL migrations, queries, outbox
  connectors/          # source adapters with read-only clients
  collectors/          # local spool, coding hooks, browser plugin
  semantic/            # Hindsight/Graphiti adapters, FTS baseline
  planner/             # planner, validated tool registry, evidence gates
  mcp/                 # protocol server, capabilities and scope checks
  workers/             # ingestion, projection, reconciliation, consolidation
  ui/                  # mobile-friendly web app
  evals/               # sanitized fixtures, independent benchmark
  deploy/              # compose, migration/backup/restore runbooks
  docs/                # ADRs, source manifests, contracts
```

## 13. First implementation gate / unresolved decisions

1. Determine actual MLflow endpoints and versions (NURESA Databricks plus any local instances), read grants, experiment names and metrics; Mongo topology, approved DB/collections and deletion policy.
2. Determine installed Researcher/Quorum versions, external plugins, storage adapter endpoints and exact read contract; current main may be newer than live deployment. No source writes needed.
3. Confirm which corporate/research workspaces may be ingested and which LLM providers may process them. NURESA's license and organizational data restrictions need explicit authorization for moving code/evidence to a new system.
4. Verify pinned Hindsight session hook behavior including redaction, tool transcript fields, ability to route capture through gateway, platform support and offline spool. Do not allow hooks to bypass raw archive.
5. Verify Graphiti 1.0 group scoping, Hindsight 1.4.1 complete bank/delete semantics, actual LlamaIndex import compatibility and all model/DB image licenses. Produce dependency lock/SBOM and run offline compatibility/security tests.
6. Confirm exact Grokbot product, desktop/browser and native mobile platform support; no complete automatic native iOS capture promise.
7. Verify Cloudflare/Tailscale and auth provider/client OAuth compatibility, actual Z440 resource usage, backup target/credentials and outage requirements.
8. Build independent evaluation corpus with actual source evidence, not just remembered research numbers.

**Final recommendation:** Start with a thin independent integration gateway, PostgreSQL, Hindsight candidate, the existing Researcher/Quorum/NURESA read contracts and an auditable typed query executor. Test LlamaIndex against a simpler planner before committing; add LangGraph only where durable investigation workflow is necessary; reserve Graphiti as a real challenger and DSPy for offline optimization. The differentiating work is automatic capture and evidence-safe joins, not rebuilding retrieval frameworks.

