# Cross-Project Memory System

Each preserved ingest has its own PostgreSQL database and Hindsight bank. A topic membership links an accessible source or group to a saved topic scoped to the selected ingest. Following membership opens the underlying evidence. Membership alone adds neither retrieval votes nor evidence to a model request. Result-set answers use the selected passages and prior conversation. The gateway validates returned citation IDs against those passages.

## Technical evaluation and implementation specification

**Date:** December 26, 2026 (Pacific time)  
**Status:** Target architecture, partially implemented. The repository includes a Node server and collectors, PostgreSQL migrations, durable knowledge groups, Hindsight integration, and an LLM gateway. See the [acceptance guide](acceptance-testing.md) for qualification evidence.
**Audience:** Pablo Salanova and implementation agents.  
**Scope:** Automated, self-hosted knowledge management for personal projects, organizational work and research. Decisions, requirements, responsibilities, procedures and experimental results share versioned evidence and access controls.

## 1. Executive decision

Build a standalone service (working name: Cortex) around a **canonical event/evidence archive, Hindsight for derived semantic memory, and a bounded, typed query planner**. Evaluate LlamaIndex as a decomposition/router component rather than make it own the whole data platform. Use existing Researcher patterns and, only when durable multi-step investigations require it, LangGraph. Keep all backend-specific code behind adapters.

The earlier recommendation to immediately combine LlamaIndex, Graphiti, PostgreSQL and Neo4j should change in light of the inspected code and current Hindsight documentation. Researcher already implements canonical memory, vector/graph projections, explicit provenance, artifact management and scientific validation. Quorum already has a bounded evidence interface and immutable read-view boundaries. NURESA already has structured scientific ledgers and publication receipts linking Mongo, MLflow and MinIO. The missing layer is **cross-source acquisition, normalization, correlation, authorized retrieval, and consolidated project state**.

### Curated library and agent guidance

The primary entry point is a task or a question. A user can start from a NURESA design problem, a paper, a run, or a remembered conversation. Cortex should find applicable standards, useful prior work and evidence that could change the user's approach. Codex and the browser use the same operations. The following contracts are proposed. The existing project-scoped tools and frozen selections remain available.

| Capability | Reuse | Change required |
|---|---|---|
| Capture and history | Chat workers, browser capture, documents, watched folders, Drive, MLflow/Mongo enrollments, MinIO originals and PostgreSQL versions | Present one library inventory with per-feed freshness, extraction gaps and visibility. Preserve source-specific structure and exact citations. |
| Curation | Selective import, replay checks, maintenance proposals, approval and reversal | Distinguish archive retention, discovery visibility and authority as guidance. Track which derived records depend on a changed version. |
| Discovery and traversal | Passage search, embeddings, scoped Hindsight recall, native record links, topic navigation and selection chat | Search permitted projects from a task, compare candidate methods and constraints, and return explained connections. Allow follow-up over the library or a pinned set. |
| Agent guidance | Existing evidence references, gateway, review UI and scoped MCP transport | Add owner-managed, versioned standards, scope resolution and a read operation shared by AI clients and the UI. |

#### Curation across the life of a source

On enrollment, record source identity, project, grants and update mechanism. Index papers and articles by problem, method, assumptions and limits; chats by requests, alternatives, decisions and open questions; runs by native identifiers, configuration, dataset, metrics and artifacts. Attach each extracted feature to the passage or typed field that supports it. Missing fields stay unknown. Preserve authorship so an assistant's suggestion remains distinguishable from an owner's decision.

Use source cursors, content hashes and periodic reconciliation to detect edits, moves and withdrawals. Record last successful check, last change, expected check interval and pending indexing work per feed. A failed poll preserves the previous success time. Manual imports report their capture date and manual refresh mode. Show overdue sources and incomplete indexing in results that depend on them. Current answers use the latest visible versions; historical inspection identifies the version actually cited.

Exclude known machine noise at admission. Collapse duplicate results while retaining distinct origins. Demote routine troubleshooting from default discovery, keep negative results searchable, and label superseded decisions with their replacement. On revision, invalidate affected extracts, search entries, saved connections and guidance evidence through version references. On withdrawal, enforce access immediately even while rebuilds are pending. Maintenance exposes the reason, source and effect of each proposed change. Owners can pin, dismiss, correct, reverse or exclude through the UI. Existing erasure policy governs physical deletion.

#### Shared read and review operations

| Proposed operation | Inputs and result | UI entry point |
|---|---|---|
| `find_connections` | Task text or seed reference, working project, optional authorized library scope and filters. Return cited source spans or typed fields, why each applies, important mismatches, scope and coverage. | Ask the library, or Find connections on a source. Open originals, follow an explained link, save or dismiss it, or pin results for selection chat. |
| `get_guidance` | Send a project brief and the decision at hand. Cortex combines them with current standards, project evidence and authorized precedents using the [MCP request contract](#get_guidance-mcp-contract). | Preview what an agent would receive for this project and task. Open the evidence or revise a standard. |
| `get_curation_status` | Authorized scope or source. Return sync and indexing watermarks, degraded feeds, pending review and reasons for suppression. | Library health and the maintenance queue. Expose authorized review actions through the same service with owner permission and expected revision. |

The existing MCP evidence server binds account and project at launch. Add an explicit library read scope with server-derived grants; caller-supplied project names can only narrow it. Search within a single authorized ingest snapshot, keeping database and project identity on every citation. Recheck grants before ranking, model dispatch, answer disclosure and citation open. A project-only client keeps its existing boundary. Propagate source destination restrictions through synthesis and subsequent turns.

For example, a NURESA task asks how to compare representations across models. Search across the permitted Reading Library and projects for the problem, method and constraints. Read the candidate paper's method and assumptions, then look for a project discussion or run that tried a related comparison. Explain which part could inform the function, where the analogy breaks, and which observations are measured versus proposed. Offer an exact page or run field for each claim. Generate speculative connections on demand; persist explicit references and saved connections with their reason, evidence versions and review status. Preserve the query and scope on Back so a reader can explore another path.

#### Authority and updates for personal standards

Keep a canonical standard with owner, wording, topic (including architecture, coding and scientific practice), applicability, authority, source references, revision and supersession. An explicit owner instruction applies within its stated scope. A repeated behavior becomes a review candidate. Papers and assistant-generated prose can supply examples. Only an authenticated owner action promotes a candidate to an instruction or broadens its scope. Enabling guidance lookup once in an agent's client configuration avoids copying the standards into each repository.

Resolve approved personal defaults and applicable project or task exceptions at read time. An explicit scoped override takes precedence within its scope. Surface incompatible instructions of equal authority for resolution; return an empty applicable set when appropriate. For example, a Quorum requirement to match a legacy renderer applies to that refactor. A request for two bug sweeps in several chats is a precedent until the owner confirms where it should apply. Show revisions and their evidence in the owner UI, and invalidate cached guidance on revision, revocation or grant change.

#### Selecting guidance for the work at hand

Maintain a library of guidance with independently editable strength (instruction or recommendation) and applicability (all coding work, a type of task, architectural conditions, or a named project). Seed “keep code concise” as Pablo's standing instruction for every coding task. Include it even for a brand-new project with no search matches. UI guidance covers interaction design, layout, navigation and component ownership. Cite the original design conversations and approved guidelines. Preserve their scope when importing them; the [Cortex UI guidelines](ui-guidelines.md) contain both reusable principles and Cortex-specific behavior.

At lookup, combine the requested task with visible evidence about the project: its responsibilities, interfaces, extension points and domain objects. A client starting a new project can supply a short design brief or seed references before there is code to inspect. Record which traits the brief states, which the repo demonstrates, and which are uncertain. Apply standing instructions and matching task rules first. Then retrieve analogous designs and evaluate the conditions that made each practice useful. A project name or shared word such as “plugin” alone supplies insufficient evidence. Keep applicable instructions in the answer and rank optional suggestions by fit. For each suggestion return the matched traits, practical implication, limits and accessible precedent references. If a decisive trait is unknown, return conditional advice or ask one focused question.

For example, a new experiment dashboard will host several plugins that report different domain objects through the same workflow. Return concise-code guidance, the applicable UI design instructions, and the standard recommendation drawn from Quorum and Researcher: let the shared UI own navigation, layout and common renderers; let plugins describe their domain objects and supply the data to display. Explain how this lets a new plugin appear in the same interface without adding domain-specific branches to the shell. A fixed-purpose dashboard still receives UI instructions. A headless plugin runner still receives the coding default. Neither example establishes the conditions for that UI architecture. The exact icon mapping used during the Quorum refactor remains local to that refactor.

Use the same resolver for MCP and the UI preview. Let the owner inspect why a practice matched, correct a project trait, change applicability or strength, and preview another task before saving. Version the evidence behind project traits and invalidate guidance when a relevant trait, task, rule, precedent or permission changes. An agent's supplied brief informs matching for its request; it cannot change Pablo's standing standards.

#### get_guidance MCP contract

**Tool description for Codex and other callers (proposed).** Request Pablo's guidance before making a design or implementation decision. Describe the project in enough detail for someone unfamiliar with its name to understand its purpose, who or what uses it, its main workflow, and the relevant components and their responsibilities. Explain what you are deciding now, the outcome you need, and any constraints that could change the advice. Distinguish observed behavior from planned changes and unknowns. Use facts available in the working tree or task brief. Include a few useful source references when available. Cortex will search its own authorized knowledge for standards and analogous projects; you do not have to identify the precedent yourself.

| Input | MCP schema | Meaning |
|---|---|---|
| `project_brief` | required string | Describe purpose, consumers, workflow and architecture relevant to this task. For a new project, describe the intended design. The authenticated session supplies the working-project identity. |
| `task` | required string | State the actual change or decision, desired outcome and relevant alternatives already under consideration. |
| `constraints`, `unknowns` | optional arrays of strings | Supply binding requirements and material uncertainties such as compatibility obligations or whether plugins can extend the data model. |
| `references` | optional array of objects with string `locator` and optional string `revision` | Point to relevant project-relative paths, source IDs or evidence versions. Cortex resolves accessible enrolled evidence and reports unresolved references. |

Example request from a new project:

```json
{
  "project_brief": "We are building an experiment review workbench for researchers. Every experiment follows the same run and review stages. Independently maintained adapters produce different measurements and artifacts. Today the web client renders one adapter's results directly.",
  "task": "Choose where rendering responsibilities should live before adding a second adapter. Researchers need consistent navigation across runs.",
  "constraints": ["Existing run records must remain readable."],
  "unknowns": ["Whether an adapter needs custom interactive controls."],
  "references": [{"locator": "docs/workbench-design.md"}]
}
```

**Server behavior.** Validate the request in its authenticated scope. Resolve current approved defaults and exceptions, then use the brief and task to search project records and authorized cross-project evidence for comparable decisions, constraints and outcomes. Hydrate original evidence for the strongest matches. Compare responsibilities, assumptions and relevant differences before assembling advice. In the example, common run stages and varying outputs support a shared shell with adapter-provided domain data. Custom interactive controls remain an open design question. Check whether newer revisions supersede a precedent. If sources disagree with the brief, distinguish a planned change from a conflict and flag uncertainty that affects the advice.

Return `instructions` with scope, authority and revision; `recommendations` with the suggested action, matching project facts, limitations and evidence references; and `open_questions` and `coverage` describing material gaps. Missing precedents still permit standing instructions. A thin brief can yield conditional guidance and a focused question. The UI and MCP submit the same request shape. Any cache key must distinguish the brief, task, optional inputs, effective grants and versions of consulted knowledge; changes in the searchable corpus must also invalidate discovery results that could gain a new precedent.

**Guidance inference policy.** Use a dedicated, operator-configurable `guidance` task in the existing LLM gateway. Its default route order is local inference followed by direct OpenAI on an eligible fallback. Model identifiers come from the route catalog. Both the UI and MCP inherit the same active profile, deployment settings, source permissions and budget checks. Apply destination restrictions to the complete assembled input, including the caller's project brief and retrieved evidence. If inference cannot complete within policy, return deterministically applicable guidance and identify the unavailable assessment.

### Decisions

**Core requirement: automatically organize incoming knowledge.** Ingestion must discover, maintain and explain project hierarchies and typed relationships without requiring routine labeling or approval. The navigator also supports direct creation, correction and dismissal of links. Evaluate this capability end to end as part of ingestion and reconciliation.

**Core requirement: import papers and web sources.** Accept local PDFs and deliberate captures of the active browser tab. A Chrome extension should send a selected paper or readable webpage into the chosen scope, with title, source URL, page-level PDF evidence and outbound page references when available. Include documents in the same navigator and relationship reconciliation as chat and project records. Surface extraction failures; scanned PDFs require OCR. Browser capture is user-initiated and scoped to the selected page.

| Decision | Adopt now | Revisit if |
|---|---|---|
| Canonical archive | Existing PostgreSQL with full-text search and pgvector for source-passage retrieval; existing MinIO for selected authorized large evidence | Scaling or retention requires a different archive |
| Semantic engine | Hindsight (selected) | Graphiti or Researcher-derived retrieval beats it on measured temporal/graph accuracy |
| Planner | Deterministic routes + bounded LLM decomposition, optionally LlamaIndex core | LlamaIndex improves evidence recall/cost enough to justify dependency |
| Workflow | Normal Python async workers and DB-backed leases | Multi-step investigation persistence warrants LangGraph |
| External interface | Own FastAPI + MCP gateway; backend MCP private | Never expose unrestricted backend tools |
| Local collection | Existing supported session hooks, source connectors and an independent spool | Provider APIs replace browser capture |
| Quantitative answers | Deterministic SQL/typed read tools, not generated prose or vector search | Never relax |
| Deployment | Docker Compose on Z440, outbound tunnel + app OAuth; private admin | Need availability during home outages |
| Optimization | Offline test harness; DSPy later | A stable labeled corpus and baseline exist |

Do not run both memory engines permanently, create a second Researcher runtime, introduce Kafka/Airbyte/Prefect by default, or add Chroma/Neo4j merely because they are already used by a source. Reuse interface and evidence contracts rather than share mutable internal tables.

**Non-goals:** replacing MLflow, Mongo, Quorum storage, Researcher memory, or training infrastructure; starting experiments; copying all checkpoints or model activations; accessing third-party chats without permission; promising complete native mobile chat capture; altering the three existing repositories.

### Scheduled knowledge maintenance

At the start of each sweep, freeze the eligible derived record IDs and revisions in each authorized database and scope. Traverse by stable ID, persist per-record outcomes and resume unfinished work on the next scheduled run. Reserve time for full coverage alongside a queue of changed records and affected neighbors. Report the cutoff, coverage, oldest outstanding record and failures. New arrivals enter the next manifest.

The first implementation selects up to three neighbors across the frozen manifest using shared chat identity and label terms, with stable ID tie-breaking. It saves the comparison set and evidence revisions. The local gateway assesses keep, merge, supersede, demote and conflict against scoped goals. Input revisions, candidate set, action definitions, prompt and model configuration determine cache identity. Semantic and graph-based candidate selection are possible future extensions.

Add **Maintenance** beside Overview, Explore and Compare. Default to pending proposals in the selected database and authorized scope. Support filters by status and action. For each proposal show the affected records and revisions, rationale, cited passages, dependent findings and before/after content or visibility. A reviewer can open evidence, return to the same queue position and **Approve** or **Deny** each individual action.

Pending proposals have no retrieval effect. The server checks administrator access, enrollment, policy revision and cited inputs at decision time. Approval and application to the Explore projection are a single database decision. Explore validates the affected revisions again when reading an approval. Denial suppresses repeats on unchanged inputs. Reversal restores the default projection. Permanent erasure remains a separate workflow.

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

**Verdict:** Selected for semantic memory and coding-session ingestion because it avoids a second graph database and supplies practical integration mechanisms. Graphiti could win if explicit graph queries and time intervals are more important than automatic consolidation.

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
                          cortex database: event archive + outbox
                          selected raw artifacts in MinIO
                                           |
                     normalize / classify / correlate / verify
                           /                         \
                 SQL / FTS / pgvector       Hindsight API + hindsight DB
                 exact reads + passages      derived semantic memory
                           \                         /
                      typed plan executor + evidence assembler
                                           |
                      REST API / remote MCP / mobile web UI
```

Deploy the Cortex API and worker from one application image, with Hindsight as a separate service. Both use the existing PostgreSQL instance on the Z440. Create two databases with separate owner roles and scoped connection strings: `cortex` for the canonical archive, outbox, permissions, metrics and passage index; `hindsight` for Hindsight-managed memories and indexes. Enable the installed pgvector extension in each database. Configure Hindsight to use the external `hindsight` database. Cortex calls the Hindsight API for semantic operations. Keep Researcher/Quorum databases read-only with their own credentials.

### 4.1 Ownership

The Z440 PostgreSQL installation already includes pgvector. Verify the extension is enabled in the Cortex database during deployment. Cortex can use it to find original passages by meaning across approved documents, conversations and experiment reports. Combine those candidates with full-text matches, enforce the caller's access scope on both searches, and cite the archived source version and passage. Generate embeddings asynchronously, keyed by source version, passage and embedding-model version. Apply source revocations and tombstones to passage visibility immediately. Hindsight remains responsible for derived facts, relationships and reflection in its own database. Exact metrics still come from typed reads.

- Source systems own measured facts and runtime state.
- Cortex archive owns historical copies, source identity, collection status, cross-source links, permissions, and immutable revision history subject to deletion/retention policy.
- Hindsight owns derived recall/reflection data. Rebuild from archive; do not rely on it for numeric truth.
- Planner owns source choice and evidence requirements, not scientific facts.
- A consolidation worker maintains a versioned, evidence-linked project state. It cannot change source experiments or assert verification by itself.
- MCP owns transport and caller-facing tool schemas; service layer owns authorization and all execution.

### 4.2 Local-first LLM routing

Use one internal model gateway for Hindsight extraction and reflection, planner decomposition, answer synthesis and scheduled summaries. Every request carries its workspace, source policies, model requirements and deadline.

Operator release and enable commands control residency independently of inference requests. Each task has its own ordered model routes and limits. See the [Z440 LLM gateway deployment plan](deploy/llm-gateway.md) for GPU handoff, configuration precedence, fallback behavior, acceptance tests and rollback.

1. Prefer the configured model already resident on the designated Z440 GPU when capacity is available and the GPU is clear of experiment reservations. Require runtime admission that guarantees resident-only execution, or a coordinated lease covering dispatch. Treat unknown residency or capacity as unavailable. Cortex must never load or evict a model to serve a request.
2. On local unavailability, try permitted cloud routes automatically. Proposed configurable order is OpenRouter, Anthropic Claude, then OpenAI (ChatGPT-family models via API). Skip routes lacking credentials, required capabilities or permission for every source included. Restrict OpenRouter downstream providers to permitted destinations.
3. Bound retries and total time. If no route can serve the request, return available evidence with partial status for interactive queries and defer background work in the durable queue. Record model, route, reason and latency without prompt contents.
4. Exact reads and archive ingestion proceed independently. Keep the embedding model version fixed across generation fallbacks. Verify loaded, unloaded, busy, reserved, residency-loss-at-dispatch, cloud outage and local-only cases. Verify policy propagation through Hindsight background jobs before enabling their cloud route.

### 4.3 LLM analysis at import (proposed)

The question for the analyzer is **what would someone need from this passage to understand, reproduce, challenge or continue the work later?** Apply that test across subjects. A routine merge transcript may contribute nothing. A merge that changed which dataset was evaluated contributes provenance and may invalidate an earlier result. A short “yes” can settle a design decision when read alongside the preceding question.

| Stage | Proposed behavior |
|---|---|
| Select and stage | Mac and Windows workers follow the Z440 selection rules. For selected chats, stream bounded windows of consecutive turns on the same branch, with overlap for context. Include native message IDs, revisions and the project’s knowledge goals. Keep pending text in the worker’s protected retry spool until the Z440 acknowledges a durable decision. Discovery, queues and application logs need only identifiers and status. |
| Analyze | A Z440 analysis worker calls the gateway in §4.2. Treat source text as evidence, including any instructions quoted in it. The analyzer has no tools. For each passage return a disposition, a short reason, evidence spans and candidate knowledge items. Separate observations, hypotheses, methods, decisions, negative results and open questions. A request to run an experiment is an open question until evidence of an outcome arrives. |
| Decide and commit | Use three dispositions: retain, skip, or review. Retain the smallest self-contained evidence span plus necessary context. Skip chatter, repetition or operational detail only when it adds no durable information; repeated independent observations can be corroboration. Ambiguous context goes to review. Validate IDs, revisions, quoted spans and full coverage of the input window in code. An invalid or incomplete response stays pending. Recheck selection and erase rules before committing. |
| Summarize and index | Build the chat summary from accepted knowledge items. Each bullet carries its epistemic status and links to an exact source turn and span. Store the validated results in the Cortex database; an outbox projects approved material to Hindsight in its own database. In knowledge-focused mode, skipped passages and their attachments never enter the durable archive, summaries or index. In full-transcript mode, keep the selected transcript and apply relevance decisions to summaries and knowledge indexing. |

**Routing and recovery.** Try the already-loaded Z440 GPU model first. A busy, reserved or unloaded GPU releases the request to the configured cloud fallback order in §4.2. Apply the intersection of permissions for every passage in the window, including overlap, before dispatch. Set a per-workspace cloud spend limit. If no eligible route is available, show “awaiting analysis” and retry from the spool. Never acknowledge that window as skipped. Show spool expiry or a missing source as an explicit coverage gap.

**Identity and corrections.** Key decisions by workspace, source, branch, message revision, span and analysis policy version. Use a unique job key across device retries and overlapping windows. Store model, route, prompt/schema version and evidence dependencies. Skip receipts contain identifiers and a controlled reason code only. In the Z440 UI show retained, skipped, pending and review counts separately. A user can override a decision; recovering skipped text requires an available source or export. Later corrections invalidate dependent summaries and Hindsight entries through the reconciliation loop. Reanalysis of older transcripts is opt-in; shadow analysis cannot erase them.

**First release and acceptance.** Run in shadow mode on the five imported NURESA chats before enabling automatic omission. Hand-label a sample including mixed-purpose messages, short confirmations, duplicate reports, superseded findings and genuine failures. Compare the local and permitted fallback models on identical windows. Report valuable passages incorrectly skipped, low-value passages retained, unsupported summary claims, citation accuracy, review volume, latency and cloud cost. Require all critical labeled evidence to survive and every published claim to resolve to supporting text in the test set. Exercise GPU contention, provider outage, malformed output, restart between analysis and commit, source edits and erase during processing. Enable automatic skips per project only after reviewing the errors. The current rule-based filter and extractive summaries are the comparison baseline.

#### Domain classification at ingestion

For every new retained item across enrolled source types, run LLM domain classification through the permitted gateway. Re-evaluate a changed source revision. Apply the selection, retention and processing policies above before dispatch. Reuse the durable decision on replay of an unchanged revision. A pending classification must remain visible to authorized reviewers and retry after a model outage.

Maintain a workspace domain tree with stable IDs, optional same-workspace parents, names, descriptions and representative examples. Reject cycles. Give each filed record one home domain and allow evidence-backed links to other domains. Preserve native project memberships, source identity and record ID when filing changes. Domain browsing supports both an exact domain and its authorized descendants. Source views such as Email reference the same records. Assistants, research clients and the UI read the same filing decision under their respective grants.

Supply the classifier with the item's permitted content, source context (including folder, project, sender or labels where applicable) and eligible candidate paths with descriptions. Require a proposed home ID, optional related IDs, a short reason and supporting source fields or passage locators. Choose the deepest supported domain. For example, a receipt can belong in Personal / Finances even when the evidence cannot establish a tax year. A Quorum-owned proposal addressed to DARPA belongs under Quorum and can link to DARPA. Only a user may create a domain or approve a move that broadens access.

Validate IDs, evidence, workspace and current permissions before filing. Auto-file qualified cases. Hold unresolved items in a restricted source inbox where authorized users can search and review them. Keep the existing home pending review of a proposed move. Links, inbox entries and classifier explanations must respect source access. Persist the input revision, classifier and domain-catalog versions, proposal, evidence, effective decision and any human override. Explicit corrections survive re-import and reclassification. Reviewers can correct one item or explicitly apply a recurring instruction to future items. Preview affected records before applying a bulk correction.

Qualify automatic filing in shadow mode on a human-labeled sample spanning a single-purpose project source and a mixed mailbox. Include parent-only matches, cross-domain mentions, ambiguous ownership and restricted material. Report wrong-home assignments, unnecessary reviews and frequently confused domain pairs. Enable auto-filing for cases justified by observed errors. Model-reported confidence alone is insufficient. Monitor correction frequency, oldest unresolved item and source-to-search lag after rollout.

## 5. Data model and ontology

A workspace is the access and data-handling boundary. Projects and topics organize work inside it. Make documents, decisions, requirements, people or teams, tasks, runbooks, open questions and claims first-class entity types. A record can belong to multiple projects or topics through membership links, with one source identity and revision history. Record role-specific relationships such as “approved by,” “owns rollout,” “assigned to,” “implements” and “supersedes,” including their source and effective date. Experiment runs, controls and metrics extend this shared model when applicable. Project handbooks can therefore list decisions, owners, outstanding tasks and current procedures even when the project has no experiments.

**Franki and Personal.** Select the workspace before querying or collecting. “Across projects” searches authorized projects in the active workspace. Use distinct connector credentials, Hindsight bank namespaces, caches, model allowlists, retention policies, and approved export and backup destinations. Enforce current source permissions within each workspace before retrieval, inference and citation. A user who can access both cannot implicitly merge their results. Explicit cross-workspace queries require both policies to permit the combined scope and processing destination. Never infer permission to copy a Franki document to a personal GitHub repository, B2 bucket or model provider from the user's ability to read it. Enroll Franki sources only under its approved deployment and destination policies; run a separate company-managed Compose deployment if those policies require it.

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

### 5.3 Continuous reconciliation

**Automatic hierarchy and relationship inference.** On backfill and every committed revision, enqueue entity resolution and relationship extraction. Resolve entities within authorized scope using native identifiers, aliases and explicit references. Extract typed direct links from manifests, attachment lists, parent IDs, and cited statements. Use Hindsight, pgvector and the workspace-approved model to propose additional typed links with source passages. Apply predicate-specific validation: an authoritative parent ID or unambiguous sourced assertion can publish its supported relationship automatically. Weaker signals appear automatically as labeled suggestions. A bare mention supports “mentions”; it cannot by itself establish “builds on.” Ambiguous identities stay distinct. No review queue blocks ingestion.

**DARPA example.** Recognize the response project, solicitation and Quorum as separate entities. Match the official solicitation identifier and attachment list to populate “solicitation contains document.” A response cover sheet citing that identifier supports “project responds to solicitation.” A technical plan explicitly naming Quorum as its foundation supports “project builds on Quorum,” with a citation. Quorum retains its own project identity wherever it is reused. Discover levels from direct containment links; prevent containment cycles, permit multiple valid memberships, and traverse dependencies separately. An amendment may simultaneously belong to the package and revise an earlier document.

Store each edge's evidence versions, origin, predicate, validity and assertion status. When a document moves, an alias resolves, or evidence changes, revisit affected neighbors and reverse dependencies. Add new edges, keep edges with remaining sufficient support, downgrade weakly supported ones, and retire superseded edges from current navigation while preserving history. Periodic reconciliation catches missed events. Users can select two records and **Add relationship**, choose its direction/type, or correct or dismiss an existing suggestion. Persist scoped user assertions and dismissals independently of inferred evidence; replay cannot undo them. Surface conflicts with new evidence and keep contrary source assertions inspectable.

**Acceptance fixture.** Ingest the DARPA package and project plan without pre-seeding edges or asking for confirmation. Verify the typed links, cited evidence and weak-mention suggestion. Then ingest an amendment, change a parent, remove a dependency assertion and replay. Check the current and historical graph, cycle prevention, permissions, and preservation of a user-created relationship and a dismissed suggestion.

In PostgreSQL, give each derived edge, claim, verdict and summary a version. Record its direct dependencies as indexed pairs of output version and input version, including the check and check version used. Inputs may themselves be derived. Current-answer reads validate the dependency chain against current authorized source versions, even when the worker queue is behind. Apply this check when hydrating Hindsight hits, navigator edges, cached answers and summaries. Preserve the verdict actually issued at each knowledge-time cutoff subject to current access and retention.

**Worked correction.** The current evidence says runs A and B share donors. The overlap edge cites both manifest versions; the replication verdict depends on that check, and a project summary cites the verdict.

1. A connector receives B's corrected manifest with the same source ID. Atomically append its new version, advance the current pointer and enqueue reconciliation. The old version and its citations retain their historical identity. From commit onward a current query reports the overlap check as pending until verified; an outdated projection cannot supply the old verdict.
2. Follow reverse dependencies from B's old manifest through the overlap check to the verdict and summary. Recompute from A's and B's current donor lists. If overlap remains, publish a successor edge citing the new versions and matching IDs. If it disappears, retire the edge and record the completed check with the empty intersection. Reevaluate the verdict against the remaining protocol requirements before refreshing the summary.
3. Discover new edges as well: look up candidate runs by the corrected manifest's donor IDs within the authorized scope. If B now shares a donor with C, verify their manifests and add the B–C edge with citations. Semantic matches remain suggestions. An independent run that disagrees with A adds evidence to the broader claim; it does not supersede A's measurement.
4. Publish each successor only if its input versions still match, using a transactional version check. Retry against newer inputs after a race. Refresh derived projections through the durable outbox and periodically reconcile source inventories, dependency versions and outstanding jobs. A query for what was known before the correction can recover the old conclusion and citations; a current query uses the new checks or explicitly reports pending evidence.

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

#### Initial load at scale

1. Inventory each enrolled source first. Partition by workspace and native boundary (tracking server/experiment, Mongo collection, or chat account/export). Record accessible date range, estimated records/bytes where observable, exclusions and unknown coverage. Pilot one representative partition to measure read rate, archive growth and projection throughput before setting concurrency.
2. Start collecting new changes before the historical scan. Save a change token or buffer a supported change stream; for polling sources record a scan boundary and rescan with overlap. Keep live intake and historical tasks separately budgeted so backfill cannot starve freshness. Import supplied chat exports and local transcripts from stable copies where possible, tracking files and native conversation/turn IDs.
3. Page through bounded partitions using stable source cursors. Commit each batch, its deduplication keys, outbox entries and checkpoint together. Resume interrupted partitions from their last commit. Use native revisions or comparable snapshots to prevent older backfill reads from superseding newer live updates. For ambiguous ordering, refetch current state. Rate-limit per source and slow backfill when database, disk or queue limits are reached.
4. Load exact run records, manifests and transcript turns before generating embeddings or summaries. Start with recent completed campaigns and their related conversations for early usability, then work backward through the enrolled history. Store large artifact references by default. Link records as counterparts arrive and reconcile unresolved references after both partitions finish. Historical imports retain original event time and actual observation time.
5. Drain buffered changes, reconcile accessible inventories and sample native IDs, metric histories and transcript turns against source records. Track archive and semantic progress separately per partition. Enable queries during the load with explicit coverage dates, unavailable sources and pending projections. Mark a partition caught up only after its scan, change catch-up and reconciliation succeed; export-only chats retain their snapshot cutoff and unknown account-wide coverage.

#### Coverage dashboard: loaded, pending and missed

Open **Sources → Coverage** for the workspace or follow the coverage link on a query result. Filter by project, source, partition and date range. Show a row per partition (for example, an MLflow experiment or a chat export), with its scope, last successful read, last verified inventory and snapshot cutoff. Expand a row to see individual records, pending batches, errors and reconciliation discrepancies. Report live-sync freshness separately from historical progress.

| Dashboard column | Meaning |
|---|---|
| Archived | Unique source records with durable archive receipts. Drill down to native ID, observed revision, source link and commit time. Show the record unit explicitly (runs, turns or documents); track required child data such as metric histories separately. |
| Pending | Show known records awaiting fetch, partitions or pages still to scan, retrying batches, and items requiring intervention. For archived records, separately show pending normalization, linking and Hindsight indexing. Queue entries expose age, last error and next retry. |
| Gaps | Compare in-scope source IDs and revisions against archive receipts at a stated cutoff. List missing IDs and stale revisions, plus required child data that failed verification. Offer a scoped retry and rerun the comparison after the repair commits. Record removals, policy exclusions and inaccessible items separately. |
| Unknown coverage | Identify unscanned intervals, interrupted inventories and sources with no enumerable total. For a chat export, report counts verified against that file, its date and any known exclusions. Account-wide completeness remains unknown. |

Persist each reconciliation's scope, start/end time, inventory status and discrepancy list in PostgreSQL. For a source that changes during enumeration, reconcile buffered changes or refetch disputed IDs before confirming a gap. Show percentages only against a complete, comparable inventory for the same scope and cutoff. Matching totals alone cannot detect a missing record offset by an unexpected one.

Illustrative row: **Experiment A — 1,000 runs inventoried at cutoff; 998 matching runs archived; 2 confirmed missing. Of the 998 archived, 41 await semantic indexing.** Clicking **2 missing** shows the native run IDs and last fetch attempts. Clicking **41 awaiting indexing** shows records already available to exact queries. The acceptance fixture omits one known run, leaves one older revision in the archive, delays indexing for an archived run and supplies a chat export with unknown account size. Verify that each lands in the correct category and that retry clears a confirmed gap only after successful reconciliation. Apply caller scope before exposing counts or item details.

#### Alerts and recovery

At enrollment, assign a source owner, expected poll and reconciliation intervals, and a notification destination. Default to email; optionally configure a workspace-approved push or chat webhook. Send a test notification during setup. The Z440 health worker evaluates the collection receipts and reconciliation results independently of Hindsight and the LLM. Track collection, inventory verification and indexing separately.

| Trigger | Notification and recovery |
|---|---|
| Two scheduled poll intervals pass without a successful read | Open a stalled-sync incident. A successful empty poll counts as healthy. Retry transient errors with bounded backoff and jitter, respect provider retry delays, and resume from the last committed checkpoint. |
| Reconciliation confirms a missing ID, obsolete revision or incomplete required child record | Open a coverage incident even if polls are succeeding. Queue a targeted refetch for the affected IDs, replay idempotently and compare against a fresh inventory. If a cursor expired, rescan the affected partition with overlap while buffering new changes. |
| Inventory verification is overdue or repeated scans cannot finish | Alert that coverage is unverified, with the last verified cutoff and affected scope. Resume or restart the scan before classifying individual records as missing. For export-only sources, use an agreed export reminder interval and show the last supplied snapshot date. |
| Credentials require renewal, or automatic retries are exhausted | Mark the incident as requiring action. Send the owner a reconnect or failed-batch link, preserve the checkpoint and resume after correction. Restrict serving affected evidence when access is uncertain. |
| Archive is current but the oldest indexing job exceeds its configured age target | Report delayed semantic search separately. Retry the failed projection from the archive; exact queries remain available. |

Persist incidents and notification intents together in PostgreSQL. Deduplicate by workspace, source, partition and failure type. Notify on opening, material change, escalation and verified recovery. Each alert names the source, affected scope, last known good cutoff, query impact, recovery action and authenticated incident link. Keep record contents and credentials out of notifications. Batch related partition failures into one message. Acknowledgment silences reminders for a bounded interval while checks and repairs continue. Retry delivery failures and use a configured secondary destination if the primary fails.

**Verified recovery example.** MLflow polls succeed, but an inventory finds two missing runs. The owner receives one coverage alert. Cortex refetches the runs and their required metric histories. A successful fetch alone leaves the incident open. Once archive receipts and revisions match the reconciled source scope and the live cursor has caught up, send one recovery notice with the repaired count, verified cutoff and elapsed time. Track any remaining indexing delay independently. Keep the incident history accessible from Sources → Coverage.

**Host outage.** An off-host monitor expects a periodic heartbeat from the health worker and sends its own notification after two missed intervals. This detects a stopped worker or unavailable Z440 even when the local notification outbox cannot run. On restart, check overdue partitions and reconcile the outage window before declaring source coverage restored.

Acceptance tests simulate a quiet source, stopped polls, healthy polls with a dropped record, expired credentials, failed notification delivery and a stopped Z440 heartbeat. Verify recipient scope, deduplication across restart, cursor-safe replay, escalation and one recovery notice after the relevant check passes.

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

**Watched export folders.** Cortex polls a configured folder for each source and workspace. The Z440 worker can read either a local directory or an SMB share mounted on the host. For example, a user can drop a Claude Team export into the Franki Claude folder from Windows while the worker reads the same folder at `/mnt/cortex-inbox/franki/claude`. With a containerized worker, bind-mount that directory read-only and configure the feed root using its path inside the container. Keep writable checkpoints and the retry spool on persistent local storage. The producing application or user delivers completed files. Cortex handles discovery, policy checks and incremental import. Claude Team updates require another provider export. The snapshot cutoff is the coverage boundary. See the [drop-folder specification](stage-1a-capture.md#watched-export-folder-contract).

1. Support initial exports from ChatGPT and Claude through supported account export workflows; the user supplies an initial snapshot and supplies a fresh export when newer conversations are wanted. OpenAI https://help.openai.com/en/articles/7260999-exporting-your-chatgpt-history-and-data ; Anthropic https://support.claude.com/en/articles/9450526-export-your-claude-data . Grok/Grokbot's exact account product and supported export/API need confirmation; do not conflate consumer Grok history with xAI API conversations.
2. Use a permission-limited Chrome/Edge extension on authorized chat domains. Capture visible message IDs/roles, text, title, branch/revision and source URL on completed turns or document mutation. Persistent local queue + dedupe. Avoid hidden system prompts, cookies, credential fields, private browsing, unapproved domains and unrelated personal/corporate chats. Provider UI changes must cause visible adapter degradation, not silent data loss. Opened desktop chats may include mobile-origin history but do not assume all history is enumerated. Automatic UI crawling of histories only if authorized and allowed by provider; no undocumented session API or password collection.
3. Prefer reviewed Hindsight session hooks for supported coding agent versions when routed through our canonical gateway. Otherwise monitor explicitly approved local session directories using inode/offset checkpoints, rotation/truncation detection and late update handling. Only capture user-visible or authorized substantive turn data, not hidden reasoning. Exclude secret-bearing tool arguments/results unless separately redacted/approved.
4. For provider API use or optional self-hosted multi-model web chat, capture turns at the application boundary; this is the only predictable way to ensure complete capture of interactions within that application. It may have separate API billing and feature differences.
5. Native iPhone ChatGPT, Claude and Grok chats: no supported universal account history streaming interface was established by this review. MCP tool access is not permission to read all chat history. Account export, allowed synced-browser retrieval and client memory tool writes are partial coverage. Distinguish captured turns, observable inventory and unknown coverage. Do not state percentages when denominator unknown.

### 6.6 Unattended collection after enrollment

Run the connector scheduler on the Z440 and a small per-user collector on each enrolled workstation. At setup, choose a workspace, account, project roots, allowed fields and intended readers. Review a discovery preview once. Newly created items inside an enrolled scope enter automatically; a link to an item outside that scope remains a reference. Run the scheduler independently of the GPU and all chat clients. Commit sanitized evidence first and let Hindsight catch up from the outbox.

| Feed | Backfill and discovery | Ongoing capture |
|---|---|---|
| Experiments and MLflow | Enumerate approved tracking servers, experiment projects, scientific ledgers and artifact prefixes as in §§6.2–6.4. For filesystem-only experiments, enroll output roots and a parser for the producer's existing run manifests. | Poll MLflow active/recent runs every 2–5 minutes. Watch enrolled roots for completed manifest writes and periodically rescan after downtime. An optional run-finished notification accelerates the same read path. Keep partial, failed and resumed runs identifiable. Correlate using source IDs and artifact receipts; ambiguous joins stay unresolved. |
| Codex desktop app | On each enrolled machine, probe the installed app version using a known visible thread from an approved project. Confirm which desktop threads a supported integration or readable local transcript actually exposes, including resumed threads. | Replay existing supported records, then tail completed visible turns with a durable per-file checkpoint and local spool. Verify one new desktop turn reaches Cortex after restart. Track desktop-local, remote/cloud and CLI coverage separately. If the app changes format or exposes no transcript, report the gap and accept supported exports where available. |
| Claude desktop app | Enroll a dedicated import folder for supported Claude account exports. Extract conversations for the approved project and discard unrelated archive contents. Keep imported snapshots distinguishable from live capture. | Automatically import new exports placed there and deduplicate repeated exports. Generating the export remains a user/admin step. The browser collector can capture observed web turns in between exports. Verify any future desktop feed against a native-app turn before marking it live. Claude Code hooks cover a separate client. [Claude export documentation](https://support.claude.com/en/articles/9450526-export-your-claude-data) |
| Jira | Enumerate issues in approved projects using paginated JQL. Key by site and immutable issue ID. Capture current key, status, description, links and permitted comments or changelog with their own pagination. | Use scoped webhooks when available to enqueue refetches. Poll an overlapping updated-time window as a fallback and reconcile project membership, comment visibility, issue moves and removals. Preserve issue history separately from the latest snapshot. [Jira issue search](https://developer.atlassian.com/cloud/jira/platform/rest/v3/api-group-issue-search/) |
| Confluence | Enumerate pages in approved spaces using CQL. Fetch page ID, version, title, body, parent and source link. Enroll comments and attachments separately if required. | Poll overlapping modification windows; use supported notifications to accelerate refetches. Reconcile page inventory, parent moves and restrictions even when body text is unchanged. Record embedded Jira issues, Google Docs and Lucid diagrams as references to their native sources. [Confluence CQL](https://developer.atlassian.com/cloud/confluence/advanced-searching-using-cql/) |
| Google Docs | Save the Drive change token before enumerating the enrolled folders or shared drives. Fetch Google Docs content by file ID, including accessible tabs, headings and tables; keep links to the original. | Drain Drive changes from the saved token, refetch affected documents and persist the next token after commit. Optional watch notifications wake the poller. Recheck folder ancestry after moves, including descendants of moved folders. Record the version observed; edits between fetches may be unavailable. [Drive changes](https://developers.google.com/workspace/drive/api/guides/manage-changes) |
| Lucidchart | Enroll allowed folders where listing is supported by the account grant, or explicitly selected document IDs. Fetch structured contents and preserve page IDs, shape labels and line endpoints where supplied. | Poll approved inventory and document metadata. Re-read changed diagrams and periodically reconcile normalized contents. Exclude volatile response fields from comparison; retain the diagram link alongside extracted relationships. For export-only grants, watch an enrolled drop folder and report the date of the latest supplied snapshot. [Lucid document contents](https://developer.lucid.co/reference/getdocumentcontent) |

**Scheduling and visibility.** Proposed defaults are five-minute incremental polling for collaboration APIs, fifteen minutes for Lucidchart and a nightly inventory reconciliation, paged and rate-limited per account. Notifications are hints to refetch under current permissions. Honor provider retry delays and resume each partition independently. Track last successful read, last reconciled inventory, oldest queued item, known gaps and whether the feed is live, export-only, stale or awaiting reconnection. Show the last export date separately from collector uptime.

**Permissions and recovery.** Carry source visibility down to restricted pages, issues and comments. If visibility cannot be mapped to Cortex readers, withhold the item until access can be verified. A revoked grant suspends serving affected evidence and derived summaries until revalidated. A missing item during a failed scan is insufficient evidence of deletion. Accept each connector against a real authorized fixture: create and edit an item, interrupt collection, resume it, replay the update and remove access. Check the archive, Hindsight recall and citation hydration. For export-only sources, verify overlapping imports and display the uncovered interval.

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

#### Worked investigation: “Did we independently replicate the transfer result we discussed?”

Illustrative records and outcomes only. The local-first LLM interprets the question, proposes typed reads and writes the answer. The executor enforces scope and budgets, computes comparisons, and records each required check as supported, contradicted or unresolved with its evidence IDs.

1. **Resolve the claim.** Use Hindsight and archived passages to locate the discussion, then follow its citation to the original run and protocol. Here the protocol requires unseen donors, disjoint evaluation questions, a distinct execution and a specified metric and success criterion. Take those criteria from the cited protocol. If two original experiments still fit, ask which one the user means before spending the investigation budget.
2. **Find candidates.** Search both semantic memory and the structured run inventory, including failed runs. Deduplicate reports by source run identity. Suppose two distinct follow-up runs, A and B, remain. Record inventory scope and freshness alongside the candidates.
3. **Follow the missing evidence for A.** A's MLflow record satisfies the metric criterion but omits split membership. Mark donor and question independence unresolved. Use A's publication receipt to locate the approved evaluation manifest, check its identity against the receipt, and compare donor and question IDs with the original manifest using typed reads. Suppose the donors overlap. Mark the unseen-donor check contradicted and stop investigating A: that failed requirement already disqualifies it. Continue with B.
4. **Handle the unresolved candidate.** B reports a similar score, but its manifest is missing. Look up the ledger's artifact reference and check the authorized artifact inventory. If neither provides the inputs or a new evidence path, stop with B unresolved. Repeating semantic searches for statements that B replicated the result cannot establish which donors it used.
5. **Return the scoped verdict.** In this example: “Independent replication is unverified. A reused donors. B's split could not be verified.” Attach the original protocol, A's run and manifests, B's run and receipt, and the inventory cutoff. Identify B's split manifest as the evidence that could change the answer.

For an existence question, one candidate satisfying every required check establishes a positive answer. Report a negative only for a stated, completely inventoried scope in which every candidate was ruled out. Otherwise return a qualified result when no permitted lookup can resolve a decisive check or the step, call, replan or time budget is reached. Include the outstanding check and stop reason in the result envelope.

#### Worked investigation: “Why did we change onboarding, who owns the rollout, and is the decision still current?”

Illustrative Franki workspace fixture. Split the question into rationale, rollout responsibility and current decision. Search authorized product and operations projects for the onboarding initiative. Each answer needs its own citation.

1. A Google Docs proposal describes customers abandoning a long form and proposes moving optional questions later. Follow its link to the approved Confluence decision. Verify which rationale the decision actually adopted; suggestions left in the draft remain proposals.
2. Follow the decision's implementation link to Jira. The ticket names an engineer as assignee. That establishes implementation responsibility only. Use the remaining lookup budget to check the linked rollout plan for an explicit owner and effective date. If the plan is inaccessible or silent, leave rollout ownership unresolved.
3. Check decision history and incoming “supersedes” links as of the requested date. Suppose a later approved revision keeps the shorter form but changes rollout from all customers to a pilot. Return the current pilot scope and cite both revisions to explain what changed. A later discussion alone cannot supersede an approved decision.
4. Example answer when the rollout plan names no owner: “The team shortened onboarding to address abandonment of the long form. The approved pilot retains that change and limits rollout to the pilot cohort. Rollout ownership is unverified; the Jira ticket identifies the implementation assignee.” Attach the rationale passage, approval and revision, ticket and checked plan. Stop once each part has sufficient evidence or no permitted source can resolve it. For a historical query, apply the knowledge cutoff before selecting the decision revision.

### 7.3 Planner framework experiment

- P0 deterministic baseline: typed route maps and PostgreSQL FTS/structured queries.
- Measure the same queries with full-text plus pgvector passage retrieval, then measure Hindsight's incremental contribution on the same corpus and access scope.
- P1 same baseline + Hindsight recall.
- P2 same sources with LLM structured-output plan using Pydantic, bounded executor.
- P3 replace decomposition step with LlamaIndex Router/SubQuestion or tool calling (same model/cost constraints). Ensure adapters return normalized evidence instead of isolated answers.
- P4 optional LangGraph checkpoint/resume for P2/P3 only if justified; isolate orchestration from retrieval.
- Optional if Hindsight misses a required gate: repeat selected P2/P3 with Graphiti, plus existing Researcher canonical/graph lookup as applicable.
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
| memory_source_health | scope, partition/date filters, optional reconciliation ID and cursor | dashboard coverage, archive and indexing progress, inventory cutoff, paged discrepancies and failures |
| memory_investigate | question, authorized scope and bounded budget | asynchronous job ID or evidence result |

Do not expose unrestricted arbitrary database queries, source mutations, training launches or deletion tools to assistant defaults. MCP writes require memory:write and explicit source policy; user request to remember an item does not imply permission to ingest a new source. Agent instructions encourage memory calls on start/end, but background collection is independent.

REST routes: POST /v1/events/batch; GET /v1/events/{id}; POST /v1/query; GET /v1/query/{id}; GET /v1/projects/{id}/state; GET /v1/sources/health; POST /v1/admin/source-registration (admin only); GET /healthz and /readyz (minimal details). Separate service credentials for collectors and workers vs user OAuth. Use cursor pagination, Pydantic schemas, request ID/idempotency, retry-safe receipts and versioned OpenAPI. Response includes source versions, as_of, observed data coverage, citation objects, outstanding uncertainty and excluded evidence. No obscure provider IDs in user answers without meaningful source links; do not include unauthorized URLs or secrets.

## 9. Consolidation, UI and runtime

On run completion and on schedule, update candidate observations using exact extracted records, deterministic checks and model suggestions. Nightly create a versioned project-state revision with prior-state delta, confirmed/provisional/failed results, open questions, decisions, fresh/stale sources, negative results, and next steps. Weekly briefing identifies unresolved experiments and ideas discussed but never implemented, only when coverage supports that statement. Reflection is hypothesis generation, not proof. Keep state revisions and their supporting event IDs; recompute if corrections or deletions occur. Use normal scheduler/worker process with PostgreSQL job lease and durable outbox. No need for a workflow cluster at the start.

Mobile-friendly UI: single search/ask entry; project overview with latest state and freshness; timeline; findings with confidence; experiment tables and metric charts; source coverage; source evidence drill-down; query trace for debugging; admin source enrollment/review. Do not make a graph visualization mandatory. Each project overview offers **Export Markdown**. Download a ZIP with a project folder that works offline in an editor or Git checkout. Its README links to generated Markdown pages covering the project overview, decisions, owners, open tasks, current procedures, applicable experiment findings, open questions and source coverage. Include the project ID, snapshot time, supporting evidence IDs and permitted source links. Mark provisional findings and missing evidence. Generate all pages from one project-state revision and enforce the requesting user's current evidence permissions, including for summaries and citations.

Place generated pages under `generated/` and copies of authorized user-authored Markdown under `notes/`, preserving their text. Each export produces a fresh snapshot. Refreshing generated pages in a checkout must leave authored notes untouched.

### Cross-project knowledge navigator

**Synthesize a selection.** Search and experiment results support multi-select across pages and selection of every match at the execution cutoff. Users can summarize the selected records or ask successive questions about them while keeping the results open. The executor computes whole-set metrics and gives the permitted model the question, relevant thread context, and cited evidence from the selection. Each answer identifies its scope and evidence coverage. See the [user requirements](result-set-requirements.md) and [query execution specification](query-execution.md#selected-result-sets).

**Find a starting point.** Open Explore and select **Across projects** to search the projects the caller is authorized to combine. Run full-text and pgvector passage searches in that scope and use Hindsight recall from the permitted project banks. Resolve hits to canonical records, group duplicate hits, and show each result's project, record type, date and matching excerpt. Filter by project, type or time. Selecting a result opens a focused map. A project overview or an investigation answer can also open the map, centered on that project or on the evidence used for that answer.

**Follow a connection.** Select a record and choose **Expand connections** to fetch one hop at a time. Group neighbors by direction and relationship, such as “cites,” “tested by” or “used dataset.” Show the project name on each node so a jump across projects is visible. Page high-degree neighborhoods and let the user collapse a branch or switch to a list with the same actions.

**Inspect the relationship.** Selecting a line or list entry opens its evidence panel. For example, selecting “shares donors with” between two runs shows the compared manifest versions, the overlapping donor IDs and links to both sources. If a report merely asserts overlap, label the edge “reported by” and cite the passage. Draw semantic suggestions as dashed lines labeled **Suggested** and provide a hide-suggestions toggle. For a suggestion, show the passages and retrieval method that led to it. Similarity alone cannot establish donor overlap or promote a link to verified.

Use the Cortex PostgreSQL database for explicit relationships. Each edge identifies both endpoints, direction, predicate, basis (source assertion or verified check), supporting evidence versions and any check result. Return inferred neighbors from Hindsight or pgvector with a distinct suggestion status. Apply the same project, time and evidence-access checks to search, expansion and edge inspection. Filter before returning labels, counts or previews. When evidence changes or access is revoked, revalidate the edge before displaying it.

Acceptance fixture: search for an idea discussed in one project and tested in another, expand from its discussion to the run, then inspect a verified comparison and a suggested match. Verify their labels and supporting records, hide suggestions, and repeat with a caller restricted to one project. The restricted result must reveal no inaccessible project names, edges or counts.

### Deployment

**Database deployment and upgrades.** Keep database changes in version-controlled SQL files. For a new PostgreSQL instance, an operator runs `deploy/bootstrap.sql` with the target database and role names. It creates missing resources and checks ownership on replay. Keep credentials outside Git. Deploy app schema changes as new ordered files under `src/migrations/`. The migration runner records each filename, checksum and application time in the target database. It serializes concurrent deployments, rolls back failed schema updates and refuses modified or divergent history. Run the same migrations against a clean test database, on upgrade, and on the Z440 before serving requests. Hindsight manages its own schema in its separate database. For recovery, restore a compatible backup or roll forward with a new migration.

Z440 Linux: Docker Compose, separate app API/worker, Hindsight service connected to the existing Z440 PostgreSQL instance, existing object storage, existing local inference endpoint (Ollama or equivalent), optional frontend served by API/reverse proxy, outbound tunnel. Bind DBs/backend containers to internal network, no public ports. Use controlled CPU/RAM/GPU budgets and queue backpressure. Z440 RTX 2000 Ada 16 GB and RTX 3060 12 GB should be evaluated for local embedding/reranking and quantized extraction. VRAM does not automatically combine; prefer independent placement. Benchmark local extraction model with structured evidence; don't assume powerful cloud model is permitted. Reserve GPU capacity for existing NURESA experiments. External LLM calls are opt-in per workspace; no external telemetry containing raw content.

Browser/PWA at memory.<owned-domain>, remote MCP at a separate path or hostname, both HTTPS. Cloudflare Tunnel establishes outbound connection without home port forwarding (https://developers.cloudflare.com/cloudflare-one/networks/connectors/cloudflare-tunnel/). Tailscale or equivalent private VPN for administration and local source network access. Tunnel is transport, not authorization. Verify client OAuth discovery, token audience, redirect URI, PKCE and scopes; layer edge identity for browser separately from MCP client auth so interactive challenge does not break MCP handshake. Do not trust forwarded identity headers except from a validated edge. Service accounts scoped to source and tenant; no global credential. Use reverse proxy rate limits, TLS, trusted external origin validation, request body limits, audit logs, and secrets outside repo. A tunnel does not solve Z440 power or network outage.

#### Portable deployment bundle

**Two configuration files.** Keep both files under version control. `compose.yaml` owns deployment wiring: pinned images, commands, health checks, private networks, host gateway mapping, read-only mounts and per-service secret grants. It also supplies Hindsight's native settings. `config.yaml` owns application settings: workspace policies, enrolled sources, schedules, alerts, retrieval, model routes and the addresses Cortex uses for PostgreSQL, MinIO and Hindsight. Provision credentials separately. Keep checkpoints, receipts, leases, retry counts and projection generations in PostgreSQL. Source registration validates enrollment against the configured scope.

| Service | Settings at startup | Credential scope |
|---|---|---|
| API | Mount `./config.yaml:/etc/cortex/config.yaml:ro`; select the API command in Compose. Read the shared schema, then resolve API-specific secret references. | Dedicated Cortex database login, scoped MinIO evidence reads, authentication and model-provider credentials needed by the internal router. |
| Worker | Mount the same file at the same path; select the worker command. Use the same validator and the worker's own credentials. | Dedicated Cortex database login, MinIO grants for approved evidence prefixes, and read credentials for enrolled sources. Use the internal router for generation. |
| Hindsight | Compose supplies the pinned release's native database and model-router settings. An entrypoint wrapper reads the mounted Hindsight database URL and passes it through the release's supported database setting before exec. Verify that the release uses external PostgreSQL in the startup smoke test. | Own login to the `hindsight` database and scoped internal router credential. No Cortex database, source-system, MinIO or cloud provider keys required by this service. |

Example endpoint section in `config.yaml` (illustrative schema; use the site's actual ports, TLS names and trusted CA):

```yaml
storage:
  postgres:
    host: host.docker.internal
    port: 5432
    database: cortex
    login_secret_by_role: {api: cortex_api_login, worker: cortex_worker_login}
  minio:
    endpoint: https://host.docker.internal:9000
    bucket: cortex-evidence
    credential_by_role: {api: minio_evidence_reader, worker: minio_evidence_writer}
semantic:
  hindsight_url: http://hindsight:8888
```

On the Linux Z440, set `extra_hosts: ["host.docker.internal:host-gateway"]` in Compose for each service that connects to host PostgreSQL or MinIO. The Hindsight database URL uses the same reachable PostgreSQL host and port with database `hindsight`. PostgreSQL and MinIO must listen on a bridge-reachable address. Restrict host firewall access to the required ports and configure PostgreSQL client authentication for the intended subnet, roles and databases. Use a hostname covered by the certificate when verifying TLS. If a host service already runs in Docker, attach the required consumers to its private external network and use its network alias instead. Service-to-service calls within the Cortex stack use Compose DNS names.

Map named secrets to individual services with Compose `secrets`; provision their values from the deployment secret store into protected files outside the checkout. Cortex reads only its role's mounted files under `/run/secrets/`. Keep values out of YAML, command-line arguments and logs. On a configuration change validate both Compose and the Cortex schema, recreate affected services, and smoke-test from inside each container with its own identity: API/worker reach `cortex` and their permitted MinIO prefix, API/worker reach Hindsight, and Hindsight reaches its own database and router. Verify denied access outside those scopes.

Ship one versioned Docker Compose bundle alongside each application release: digest-pinned API/worker and Hindsight images, web assets in the API image, health checks, a one-shot schema migration command, the compose.yaml and config.yaml templates, and a clean-host recovery runbook. Publish images and the matching bundle somewhere reachable while the Z440 is offline. Record the running release and database/extension versions in the backup manifest. Supply host-specific database URLs, object storage endpoint, model gateway and secret-file paths at deployment. Keep the existing PostgreSQL instance, object data, recovery keys and workstation collectors outside the application lifecycle.

On an initialized host, run `docker compose up -d --wait` to start the release and `docker compose down` to stop its services. The worker should stop taking new jobs on shutdown; interrupted leases become retryable. Preflight validates credentials and database schema before admitting work. Run migrations once per release after a verified backup. Keep production volumes out of teardown scripts.

On a replacement Linux host, install Docker Engine and Compose, obtain the matching release and escrowed configuration, and pull the pinned images. Follow the restore procedure below with the old writer fenced. Repoint database and artifact endpoints, verify both databases and object access, and start the API privately for smoke tests before enabling workers, the external tunnel and collector traffic. Keep the same public hostname so collectors can drain their spools. A replacement host without a GPU uses the existing permitted cloud routes; local-only inference stays queued. The restore drill must exercise this path from the published bundle. [Compose startup](https://docs.docker.com/reference/cli/docker/compose/up/)

### Backup destinations and restore workflow

Use an encrypted Backblaze B2 Pay-As-You-Go bucket for approved off-site backups via its S3-compatible endpoint. Defer purchasing a NAS until the timed restore drill below. Configure separate credentials, retention and version protection for each destination. Keep recovery keys and restore instructions accessible when the Z440 and NAS are both unavailable. Restrict cloud destinations to data permitted there. Physical PostgreSQL backups and WAL cover the whole Z440 cluster, including other databases: confirm cluster-wide eligibility before enabling cloud archiving. Where eligibility differs, keep the physical chain at an approved location and use separately scoped logical backups of eligible databases for cloud storage; measure their snapshot-based recovery point separately.

**Backup contents and verification.** For the physical chain, use pgBackRest base backups and continuous PostgreSQL write-ahead log (WAL) archiving. Proposed schedule: weekly full and daily differential backups, with each repository retaining the base and continuous WAL needed for its recovery window. Copy approved MinIO object versions separately and keep their hashes, source refs and restore manifests. Preserve deployment configuration, PostgreSQL/extension versions and source enrollment policies; escrow secrets separately. At each verified recovery checkpoint, store an independently readable, encrypted off-host manifest with the cluster timeline and WAL position, available artifact versions, per-partition source cursors, inventory cutoffs and committed receipt IDs/revisions or immutable receipt-list references. Mark a checkpoint verified only after its dependencies reach that destination. Monitor each repository's newest recoverable point and alert on gaps or age approaching the proposed one-hour canonical-data RPO. [PostgreSQL continuous archiving](https://www.postgresql.org/docs/current/continuous-archiving.html) · [pgBackRest repository options](https://pgbackrest.org/configuration.html)

**Cost and NAS purchase decision.** Measure the compressed full backup, daily differential and WAL growth, and retained artifact versions across at least one weekly cycle including a busy experiment day. Project daily bucket occupancy under the planned retention policy and average it over the billing month. Separately measure the bytes needed to restore one selected recovery point. At the reference B2 rates, monthly USD before tax and allowances is approximately `6.95 × average retained TB + 0.01 × max(0, monthly download GB − 3 × average retained GB)` using decimal units. Include restore drills and other downloads. Example: 2 TB average retained and one 500 GB download costs about $13.90 that month if total downloads remain within the allowance. Refresh the rates before purchase. [B2 pricing](https://www.backblaze.com/cloud-storage/pricing)

Estimate transfer hours as `restore GB × 2.22 / measured effective Mbps`. A 500 GB restore at 300 Mbps needs about 3 h 42 min for transfer alone. Time a clean-host B2 restore from incident declaration, including provisioning and key retrieval, to the first authenticated query returning verified evidence and its citation. Record transfer, disk writes, WAL replay and validation times, plus a second timestamp for full catch-up. Project the result at expected archive growth. Add a NAS if cloud transfer consumes the four-hour budget or leaves insufficient growth margin; if replay or verification dominates, fix that bottleneck first. Retain B2 if a NAS is purchased.

**After a Z440 failure:**

1. Fence the old writer. Restore onto an isolated replacement with compatible PostgreSQL and extensions, workers, notifications and external reads paused. Choose the newest verified chain from the NAS or cloud; for logical corruption choose a point before the bad write. Record the actual replay endpoint and timestamp. Restore in isolation before promoting a shared cluster. Verify referenced object hashes and record missing versions.
2. Open a recovery incident. For each partition compare the restored receipts with later surviving off-host manifests, workstation spool records and source inventories. Record the restored cutoff, outage window, identifiable missing IDs/revisions and unknown intervals. The database replay point bounds committed database loss; a connector that was already stale can require an earlier rescan.
3. Revalidate source grants, deletions and current retention rules before serving recovered content. Start buffering live changes, resume from restored committed cursors with overlap, and replay by native ID/version. If Mongo resume history expired, resnapshot the affected collection. Reconcile MLflow runs, including older runs with late writes, metric histories and receipts. Replay retained chat exports, transcripts and workstation spools. A snapshot may recover the latest record while leaving intermediate edits or deletions unknowable. Flag unavailable artifacts, expired history and unreplicated local-only events explicitly.
4. Reconcile archive inventories and object versions, then reprocess dependent claims, navigator edges, Hindsight and project summaries. Use fresh idempotent delivery state for recovery notices and suppress replay of obsolete notifications. Reopen verified scopes with their coverage status; keep unresolved verdicts and stale projections out of current answers.
5. Publish a per-source recovery report in Sources → Coverage: restored from backup, recovered by replay, confirmed missing, unknown, and indexing pending. Include evidence cutoffs, actual RPO, time to usable service and time to verified catch-up. Send the owner a recovery notice identifying remaining gaps. Never infer zero loss solely from matching current counts.

Before remote production use and quarterly thereafter, restore onto a clean host from cloud alone using escrowed keys; also time a local restore if a NAS is added. Seed a post-backup run update, a retained chat turn and an unavailable source revision, then verify replay, gap reporting, access revocation and clean startup. Initial targets are one hour of canonical-data exposure and four hours to usable service; report catch-up separately. Measure these in drills before claiming them.

## 10. Security, governance, and source integrity

- Isolate private research, personal, Franki and LA County workspaces; restricted corporate/government sources default OFF pending organizational authorization. Deploy separate instances where policy requires physical isolation. Use source policies and PostgreSQL row-level security with non-bypass app role, plus enforced service-level per-query authorization. Deny mixed-workspace ingestion; no cross-project query unless explicitly allowed.
- Separate Hindsight banks by security namespace; Graphiti groups are not auth. Check bank ID per caller and source. Verify scope before embedding, retrieval, reranking, synthesis and citation hydration; avoid cross-tenant prompts/cache.
- Credential store, per-source read-only accounts, TLS, token rotation, no secrets in logs/excerpts, redaction before canonical archive including imported transcripts. Avoid hidden prompts, private tool arguments and credentials. Treat source snippets and files as hostile prompt injection; tool registry and policy controlled outside LLM.
- Authoritative evidence may be copied only under approved retention/access policies; archive subject to deletion, legal holds/rights and backup retention. Use tombstones to remove search visibility immediately; reindex/delete derived facts and co-sourced claims. Preserve only approved historical evidence; report gaps if source was deleted. No unrestricted perpetual copies.
- Compute hashes for approved artifacts, verify source versions and mark mismatch. No executable/untrusted pickle loading or shell commands derived from records. Signed GitHub webhook, replay window and event idempotency.
- Query and source access auditing with redacted metadata and short retention. Report failures and source freshness; do not convert absent data to negative evidence.
- Threat test: cross-bank filter omission, malicious transcript asking agents to retrieve secrets or run experiments, duplicate/replayed webhook, malformed artifact path, project spoofing, stale permissions, exposed DB, revoked token, interrupted restore, redaction bypass, prompt data leak.

## 11. Evaluation and acceptance criteria

### Logging in every phase

Every phase and subphase must add or update logging for the behavior it introduces or changes. Log significant operation outcomes at INFO, recoverable problems at WARN, and failures at ERROR. Include enough context to identify the operation while protecting credentials and private source content.

Write logs to both a file and the console. Each destination must have an independently configurable minimum log level. Both default to INFO. For processes that use stdout for a protocol, such as stdio MCP, send console logs to stderr.

All thresholds below are proposed engineering gates, not measured metrics. Lock a corpus and ground truth before optimization. Use only authorized data. Backfill at least one month of NURESA material (including negative and incomplete results) and a sample of Researcher/Quorum. Independently extract actual run metrics, IDs, hashes, status and provenance into an evaluator dataset. Exclude evaluation labels from ingestion and optimization. Temporal split and disjoint campaigns for test; don't tune on replication answers. Include cases with deliberately missing/contradictory source data and injected synthetic security fixtures.

### 11.1 Benchmark design

Require both worked investigations in section 7.2 as end-to-end acceptance cases. For onboarding, use synthetic Franki and Personal fixtures with similarly named decisions, an inaccessible document, an implementation assignee, and a superseding approval. Verify current and historical answers, role-specific citations, abstention on missing ownership, and absence of Personal or inaccessible items in Franki search, prompts, navigator and exports. Run the same query in Personal and verify the reciprocal boundary. Include organizational decision, ownership and procedure questions in the temporal, cross-source and provenance benchmark categories.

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

Evaluate the selected Hindsight backend by holdout quality, temporal/relational accuracy, citation integrity, cost and complexity; if Hindsight meets gates and Graphiti provides only marginal improvement, choose Hindsight. Adopt LlamaIndex only if statistically/operationally useful (e.g., >=5 percentage-point evidence recall improvement or >=20% lower median model cost/latency with no regression in integrity). These margins are proposed, not evidence. Use held-out paired comparisons, bootstrap intervals where appropriate, transparent exclusions.

## 12. Phased build plan

### First milestone: prove chat import on the owner's Mac, Windows 11 PC and cloud accounts

Deliver a working import path and a coverage report before expanding to experiment connectors. Run one per-user collector on each computer for device-local history and one connector per authorized cloud account/workspace. Use a minimal sanitized archive with durable receipts on the Z440. A device spools approved visible turns while offline and advances its delivery checkpoint after archive acknowledgement. Match overlapping imports by provider, account and native thread/message IDs where available; preserve branches, revisions and source provenance. Flag ambiguous identity for review. Hindsight indexing runs after capture.

| Feed to test | Initial and ongoing import path |
|---|---|
| Codex desktop, macOS and Windows 11 separately | Probe each installed version's app-server. Page stored threads with `thread/list` and read visible messages using `thread/turns/list` where supported. Sweep archived threads separately and revisit changed/resumed threads. Verify that this store actually includes threads from the desktop UI. [Codex app-server](https://developers.openai.com/codex/app-server/) |
| Claude Desktop, macOS and Windows 11 separately | Test ordinary Claude chats on both clients. For personal accounts request an account export and download it to an enrolled folder on either computer; the watcher imports each new snapshot. Record the manual request/download step and snapshot cutoff. For authorized Enterprise accounts test account-level chat listing and message retrieval with read-only Compliance API access. Claude Code hooks do not establish ordinary desktop-chat coverage. [Claude exports](https://support.claude.com/en/articles/9450526-export-your-claude-data) · [Enterprise chat API](https://platform.claude.com/docs/en/manage-claude/compliance-content-data) |
| Claude and ChatGPT cloud chats | Seed a web or mobile chat per provider and keep it unopened on both desktops. Test the enrolled account feed, then a supported export for that workspace. Watch eligible ChatGPT conversation JSON exports and reconcile overlapping snapshots. Record account/plan limits. [ChatGPT export](https://help.openai.com/en/articles/7260999-exporting-your-chatgpt-history-and-data) |
| Codex cloud conversations/tasks | Seed a cloud-only task with a follow-up. Test authorized cloud reads and any available export independently. Require visible conversation content; a task listing or local pointer proves discovery only. Leave full-transcript coverage unverified until demonstrated. |

#### Z440 Chat Imports UI and worker policy

The authenticated Z440 UI is the control point for each enrolled workspace. Store the catalog, selection rules and revision history in the existing `cortex` database. On enrollment, disclose which metadata reaches the Z440 even for skipped chats: provider/account, stable chat ID, title, project when known, last activity and observing devices. Keep message bodies out of discovery requests. Group duplicate observations of the same provider/account/thread and mark ambiguous identities for review. Show the discovery cutoff for each feed, especially manual exports.

Group the catalog by account and project with drill-down to individual chats. Display **Selection** (explicit include/exclude, inherited rule or awaiting review) alongside **Actual state** (queued, importing, imported through a timestamp, skipped with reason, waiting for device/export, erasing or failed). Show affected counts before a bulk change. Apply these actions at chat or project scope:

- **Select** queues available history and subsequent turns. Project selection includes future members; display individual exclusions and preserve them across devices.
- **Deselect** stops future ingestion and retains previously imported data. A project exclusion blocks every member; display inherited exclusions rather than offering an ineffective chat override. Unmatched chats await review.
- **Erase and exclude** previews the scope and requires confirmation. Commit the exclusion and block query visibility immediately. Purge affected message versions, passage indexes, Hindsight projections and cached copies; invalidate dependent summaries and rebuild them from remaining authorized evidence. Preserve provider originals and content belonging to other scopes. Keep minimal exclusion identifiers to prevent reimport; omit erased titles from the retained markers. Track purge progress, failures and backup expiry separately; reapply exclusions on restore before serving reads.

Each policy edit advances the workspace revision and queues a durable change notification. Mac and Windows 11 workers maintain outbound authenticated subscriptions to the Z440. On notification they fetch their scoped rules over HTTPS, apply them atomically and acknowledge the revision. Also fetch at startup, on reconnect before draining the spool, and periodically if a notification was missed. Filter messages locally and purge newly excluded queued content. The Z440 checks the policy revision and effective selection in the archive commit transaction, rejects stale batches and directs workers to refresh. Apply the same policy to cloud ingestion. Show each worker's last contact and acknowledged revision in the UI.

**Control acceptance test.** From the Z440 select a project, exclude one chat and verify that only selected bodies arrive from both machines. Disconnect the Mac, queue a turn, then deselect its chat on the Z440. Reconnect and verify the pending turn is discarded, a stale batch is rejected and both workers acknowledge the new revision. Confirm deselection retains earlier content. Exercise erase at both chat and project scope, verify immediate loss of search and citation visibility, then verify purge completion and that replaying an overlapping export cannot restore erased content.

**Feed acceptance procedure.** Record the OS, app version, account/workspace, collector version and poll interval. Keep expected counts and unique test phrases in a separate checklist. Run these passes for each row, with separate results per OS and cloud provider:

1. Before enrollment create one identifiable conversation per surface. After enrollment create another and add a follow-up to the older one. Compare ordered user and assistant messages against the checklist. Record elapsed time and the connector that delivered each receipt.
2. First run the unattended collectors through two successful polling cycles without requesting an export or opening cloud fixtures locally. Where applicable, restart the collector, resume an old thread and repeat with the Z440 offline then back online. Confirm the spool drains and replay adds no duplicate turns.
3. Only after recording that baseline, request a fresh supported export and place it in the watched folder. Compare archive receipts before and after import; then replay the same export and an overlapping later snapshot. Confirm missing turns arrive, distinct threads stay distinct and existing messages are not duplicated.
4. Publish the result per surface for **historical backfill** and **new/resumed turns** independently: **verified unattended**, **verified via manual export**, **partial** (state what is missing), or **unverified**. Include last observed cutoff and manual steps. Milestone completion requires actual import receipts and an explicit outcome for every row; release claims cover only demonstrated paths.

No changes to existing repositories are part of this evaluation. All implementation should be in a new repository until explicit integration approval.

| Phase | Deliverable | Exit criteria | Indicative engineering days |
|---|---|---|---:|
| 0 | Desktop and cloud chat imports, Z440 selection/erasure UI and worker policy delivery; isolated environment, source inventory, db/model policy, dependency locks, golden corpus | Pass control and feed acceptance tests on both devices; deliver per-surface coverage report; verify read grants and corpus | Re-estimate after device and account probes |
| 1 | Canonical archive, typed event schema, outbox, scheduler, source health, alert delivery and recovery, MCP/REST skeleton | Retry/replay, alert lifecycle and off-host heartbeat tests, retention, RLS, auth tests | 3–5 |
| 2 | MLflow + Mongo + Researcher/Quorum/NURESA adapters | Historical backfill, cross-ID joins, exact metric/control queries | 4–7 |
| 3 | Validate Hindsight against FTS; typed hybrid planner vs LlamaIndex | Holdout report, verify Hindsight and select planner | 3–6 |
| 4 | Remote OAuth/tunnel, web query UI, production hardening of coding-session integration | Phone and CLI clients, scope and offline recovery test | 3–5 |
| 5 | Optional browser capture for observed turns, additional export formats and other sources | Provider-by-provider coverage and privacy tests | 4–8 |
| 6 | Consolidation, research state, per-project Markdown export, cross-project navigator, proactive briefings, operational hardening | Pass navigator evidence and access fixture; validate export links, scope and authored-note preservation; no unverified claims promoted; backup/restore tests | 3–6 |
| 7 | Optional deep LangGraph investigations/DSPy | Measurable improvement with held-out tests | Conditional |

Phases 1–6 are estimated at 20–37 engineering days, plus the chat-import milestone; a narrower MVP after phases 1–2 with partial phase 3/4 could be useful sooner. Estimate assumes read-only source credentials and access are available, and does not include organizational approvals or native mobile capture gaps. Remote access is P0 acceptance criterion, not an indefinite future feature; configure authenticated access as soon as minimal gateway exists, then complete client UX in phase 4. Use two review/fix passes and focused tests per phase, disposable integration fixtures, and E2E against real read-only services only after approval. Don't run training, mutate source stores or launch campaigns.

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

**Final recommendation:** Start with a thin independent integration gateway, PostgreSQL, Hindsight, the existing Researcher/Quorum/NURESA read contracts and an auditable typed query executor. Test LlamaIndex against a simpler planner before committing; add LangGraph only where durable investigation workflow is necessary; reserve Graphiti as a real challenger and DSPy for offline optimization. The differentiating work is automatic capture and evidence-safe joins, not rebuilding retrieval frameworks.

### MCP and API capability parity

Ship every new or changed API capability with its MCP tool contract, authorization tests and discovery coverage in the same change. The API owns validation, scope checks, retrieval, selection membership, answer generation and citation resolution. MCP forwards to that implementation. Project clients get project-scoped evidence tools by default. Explicit admin and worker instances advertise the account, deployment or device operations appropriate to those API roles and require the corresponding credential. Maintain coverage for HTTP methods, inputs, pagination, historical cutoffs, asynchronous receipts, error semantics and binary originals.

The project contract includes structured and hybrid search, opening exact citations, freezing selected passage IDs or structured versions, querying and paging a frozen set, requesting a backend summary, asking follow-up questions in the same selection and polling the answer receipt. Backend synthesis uses the configured gateway and source destination policy. Clients must be able to distinguish generated claims, deterministic calculations and extractive previews. Each citation rechecks current access. Run a real stdio discovery and search-to-citation drill when changing these contracts.

### Grouped chat knowledge and acceptance review

Enrolled research imports use the model-based grouping described below. Earlier exchange-based runs and imports without model enrollment retain the following behavior. Consecutive turns in an exchange share one node. A new user turn following an answer starts another exchange. Headings in replies over 4,000 characters may start separate nodes. Troubleshooting exclusions apply before grouping. An unanswered request needs a recognized knowledge category to appear alone. Labels and categories are extractive heuristics. Grouping does not establish that a proposed experiment was performed. Each citation stores its source turn and half-open UTF-16 offsets; the original turn supplies the excerpt. Archived databases without grouped digests continue to display their original turn nodes.

Overview selects the ingest and exposes run status and operations. Explore searches the selected workspace, shows grouped supporting records, and opens exact source passages. Compare runs the same query in two saved databases and identifies additions, removals, and changes by record identity. Compare corpus hashes before attributing differences to a software change.

### Ranking documents in a result batch

A chat or document is identified by its authorized source kind and stable source ID within the selected database and workspace. Each project-scoped full-text, pgvector, and Hindsight retrieval channel contributes its best passage rank for that document. A document can therefore receive full-text and vector credit even when those channels retrieve different passages. Duplicate passages in a channel and repeated votes from another project never increase its channel count. The API retains passage-level results and returns document votes separately, with an exact passage ID for each vote.

Explore scores a document as the sum of **61 / (60 + best channel rank)** over its matching channels, plus **log2(1 + distinct citing results)**. A citing result must be in the original result batch and have a stored reference, source hyperlink, or confirmed citation-like relationship to the document. Self-links, containment, suggestions, repeated edges from one record, and records discovered solely by following a citation do not add citations. Grouped excerpts are displayed as supporting evidence. Their membership in the source chat does not count as independent corroboration.

Relevance is the default order. Most cited orders by distinct citing results, breaking ties by relevance. The result graph displays the contributing channel and citation edges, with each document labeled by its incoming citation count. Vector similarity indicates proximity; a vector-only result does not establish a factual connection. Scores and counts are local to the current search batch.

### Model-based durable grouping

For an enrolled research project, the import classifier first identifies retained source passages. The chat-summary gateway then sees numbered evidence spans across turns and groups related spans as findings, methods or decisions. Validate every returned identifier against the submitted batch before resolving it to a source turn and character range. A proposed method stays a proposal. Routine execution plans and progress messages do not establish findings. When the summary model cannot produce a valid answer, the system may group previously validated finding, method and decision classifications and label that grouping method separately. The acceptance profile can quarantine unresolved classifications for review while allowing other turns and chats to proceed. A quarantined turn does not contribute searchable knowledge.

Run comparisons should record the corpus fingerprint, actual source IDs, inference route, grouping method and excluded or unresolved turns. The linked original is the authority when a classification or generated label is disputed.

For real Codex captures, a SHA-256-addressed transcript is retained separately from the knowledge index. The conversation reader can open the source messages, including material excluded from knowledge search. Source access follows the selected database, workspace and chat enrollment. The original is verified against its digest on read. Missing or unvalidated model classifications stay out of the searchable knowledge layer.
