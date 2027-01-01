# Cortex staged implementation plan

The saved 51-chat ingest exercises real-source replay, grouped knowledge with exact citations, hybrid retrieval, persistent topics and navigation in both directions. Result-set synthesis now carries conversation history through bounded batches and reports evidence sufficiency. Migration 0042 adds document projects to maintenance scope discovery. The replicated GPU queue has automated tests. A successful local-GPU replay of the collusion question remains an open acceptance check. Use the [replay guide](acceptance-testing.md) for the baseline and keep historical stage results tied to their tested release.


The first release must support two journeys. A user who has a question can find relevant knowledge and open the evidence behind each claim. A user who has only a starting point can browse related records, understand why they are connected, and retrace their steps. Use **“What did we discuss, which experiment tested it, and what did that run actually report?”** as one end-to-end fixture. Include an ordinary project decision and its superseding document so the experience also works outside experiment tracking.

Keep the existing Node service, worker, PostgreSQL migrations, navigator, MinIO originals, and scoped Hindsight projection. Chat coverage remains the largest immediate uncertainty. The README records a Windows counts-only probe, macOS fixture coverage, manual cloud export paths, and no verified Codex cloud transcript feed. See the [implementation README](README.md) and [technical architecture](memory-system-technical-architecture.md).

See the [classification delivery stages](classification-delivery.md) for connector types, exchange attribution, historical backfill and the Find workflow.

## Next delivery sequence

The next product increment is a curated library that both people and agents can consult. Use the existing stages below as infrastructure and qualification work. The proposed increments here set the order of new product work. Their [architecture and operation contracts](memory-system-technical-architecture.md#curated-library-and-agent-guidance) apply to both the UI and MCP. Apply this plan's logging, bug-sweep, end-to-end and performance gates to each increment.

| Order | Work and dependencies | Exit test |
|---|---|---|
| A. Qualify the usable library | Build on stages 1, 2 and 7. Inventory enrolled feeds and grants, add freshness and indexing watermarks where missing, track derived dependencies, and expose status and review through the shared service. Add type-specific extraction incrementally to existing importers. | Replay a chat, paper, article and run; repeat unchanged, edit one, disconnect a feed and withdraw a source. Verify zero duplicate versions, visible sync lag, selective reprocessing, reversible suppression and immediate withdrawal in both clients. A negative result stays discoverable. |
| B. Deliver guidance first | Use A's scope and version primitives. Add standards, evidence references, approval and supersession migrations, resolver, owner editing, guidance preview and MCP lookup. Configure two agent clients to consult it before project work. | Both agents and the UI return the same coding, architecture or scientific rule for the same task. Change a default and observe the next lookup. Exercise a project exception, equal-authority conflict, unapproved inferred preference, withdrawn evidence and a project with no applicable standard. |
| C. Deliver task-first discovery | Extend stage 3 retrieval with authorized cross-project candidate search, source-specific features and cited comparison. Implement shared connection lookup, UI task/seed entry, explained traversal and handoff to existing selection chat. | Ask a NURESA design question; recover a relevant older paper using different terminology and inspect its exact method and limiting assumption. Follow a related run, go Back, save or dismiss the connection, and revisit after a source revision. Test a tempting irrelevant paper, an inaccessible project and a project-scoped client. |
| D. Compare outcomes before expanding | Extend stage 5 with real design, recall and standards questions. Run the same tasks with Codex history plus a project note, Codex with direct access to the same sources, and Codex with Cortex. Keep model and prompts fixed and record corpus cutoff and permissions. | Blind-review accuracy, missed or stale evidence, irrelevant suggestions, time to a usable answer and whether a discovery changed a design, suggested a useful test or avoided repeat work. Verify cited evidence opens in UI and MCP. Expand ranking, extraction or specialized scientific checks only where the comparison identifies a failure. |

Existing experiment checks remain useful for claims with typed evidence. Tracking a named conclusion can later reuse saved evidence and dependency invalidation. The first library release can be evaluated without a general conclusion tracker.

### Stage B implementation sequence for contextual guidance

The checkout implements B1–B6 and includes a repeatable PostgreSQL, stdio MCP and browser drill. See the [reference briefs and stage checks](guidance-reference.md). Deployment on Z440, enrollment of its live project grants and activation in production agent clients remain separate operational steps.

Start B1 with the existing archive. B2 needs approved owner writes and scoped version reads. B3 needs A's authorized library reads and freshness information for the sources used in the pilot. Additional connectors and the general discovery UI can ship independently.

| Stage | Deliverable | Exit gate |
|---|---|---|
| B1. Establish a reference set | Freeze the MCP request and response examples. Collect original passages for the concise-code instruction, approved UI practices, the Quorum and Researcher designs, and a local exception. Record expected inclusions, exclusions and evidence for the four briefs below. Reserve additional unseen briefs for B6. | Every expected instruction has an owner-authorized scope. Each precedent opens at its supporting source. Record missing evidence explicitly. Run the briefs against the current project-note workflow to establish a baseline. |
| B2. Ship standing guidance through MCP | Add versioned standards, applicability, strength, approval state, provenance and scoped overrides in PostgreSQL. Implement owner writes with revision checks and a shared read service. Register the documented `get_guidance` schema in the project MCP profile. Return standing instructions even when inference is unavailable. | A fresh Codex session discovers the tool, submits a brief and receives concise-code guidance. A personal default, a local override and a conflict resolve as documented. Revision and withdrawal change the next lookup; a read-only client cannot promote a rule. |
| B3. Retrieve evidence for the calling project | Extract relevant traits from the brief, task and accessible references, distinguishing current behavior, proposed design and unknowns. Reuse passage search and source hydration to retrieve applicable task standards and comparable decisions across authorized projects. Preserve evidence versions, freshness and gaps. | An unnamed adapter-based dashboard retrieves the supporting Quorum or Researcher passage. The headless runner does not match on the word “plugin” alone. Restrict the client's grant and verify the excluded source leaves no citation, excerpt or metadata in the result. |
| B4. Assemble and explain recommendations | Use the existing model gateway to assess fit against hydrated evidence. Return applicable instructions separately from recommendations, with matching traits, limitations and citations. Validate citations server-side. Return available rules and coverage when retrieval or inference is degraded. | Change one material trait and the architectural advice changes while the coding default persists. A paper cannot become an owner instruction. A missing decisive fact yields conditional advice or a focused question. |
| B5. Deliver owner review and UI preview | Extend the maintenance and review surfaces to propose standards from prior discussions, confirm scope, revise or retire rules, and preview the result for a given brief. Route UI and MCP through the same service. Begin with uncached guidance assembly; add caching only if the performance sweep justifies it. | Promote a reusable UI principle, keep its Quorum exception local, then revise it. The same request in the UI and two MCP clients reflects each edit on the next read. A stale concurrent edit cannot overwrite the newer revision. |
| B6. Qualify real use | Configure client-level guidance lookup for Codex and a second MCP client. Exercise the held-out tasks with equivalent source access, model and prompts. Record which advice the agents actually applied, irrelevant recommendations, missed standards, citation validity, latency and model cost. | Pass the scope, freshness and four-project tests below. Compare task outputs with B1's note baseline. Record which improvements justify rollout and which failures require another iteration before enabling routine lookup. |

**B3–B4 model configuration.** Register a dedicated `guidance` task in the existing gateway catalog for model-assisted trait assessment and recommendation synthesis. Default its ordered routes to `[local, openai]` (direct OpenAI). Let the operator select catalog models, change fallback order or disable cloud fallback independently of other tasks. Use the existing configuration validation, per-task limits, cloud spend ledger and destination controls. Include effective route, model and profile revision in the execution receipt used by both clients.

**Routing exit test.** Exercise local success with zero cloud calls, an eligible local failure followed by direct OpenAI on synthetic evidence, and an alternate configured model taking effect without a code change. Repeat with remote inference disabled, a local-only source in the evidence, and the cloud budget exhausted. Verify zero external dispatch in each blocked case and that the user still receives applicable standing rules and a coverage explanation.

B2 is the first usable release. B4 is the first point at which to judge whether contextual reasoning earns its cost. Stages B5 and B6 qualify maintenance and use across clients.

### Stage B acceptance for contextual guidance

Register the proposed [get_guidance MCP contract](memory-system-technical-architecture.md#get_guidance-mcp-contract) with field descriptions visible in MCP tool discovery. Exercise it from a fresh client using only the advertised description. Submit the workbench example without naming Quorum or Researcher. Verify the answer cites an accessible precedent and explains the specific fit. Change only the brief to describe a fixed renderer and verify the recommendation changes. Keep the brief fixed, supersede a cited standard or add a stronger precedent, and verify the next lookup reflects the changed library. Repeat through the UI with the same inputs and grants.

Implement the applicability and strength fields, project-trait extraction from authorized design briefs and repository evidence, and the shared resolver described in [guidance selection](memory-system-technical-architecture.md#selecting-guidance-for-the-work-at-hand). Import cited UI principles from prior discussions, let Pablo confirm their reusable scope, and retain local exceptions. Preview the matched facts, precedent and recommendation in both MCP clients and the owner UI.

| Same coding request adapted to four projects | Expected guidance |
|---|---|
| New backend with no project history | Always include the concise-code instruction. |
| Fixed-purpose dashboard | Include concise code and applicable UI design instructions. Omit the plugin-rendering recommendation. |
| New dashboard whose plugins supply domain-specific views of shared workflows | Also recommend the generic shell and plugin-owned domain information, citing accessible Quorum and Researcher precedents. Explain the fit even when the new project uses different terminology. |
| Headless plugin runner | Include concise code and relevant backend guidance. Omit UI guidance despite the shared plugin vocabulary. |

Repeat with an ambiguous brief, an inaccessible precedent and a project switching from a single-purpose view to a plugin-hosted UI. Verify conditional advice, absence of restricted details and updated recommendations on the next lookup. Review the guidance against Pablo's expected inclusions and exclusions, not just agreement between clients.

## Logging gate for every stage and substage

Each stage must meet the [phase logging specification](memory-system-technical-architecture.md#logging-in-every-phase). Before closing a stage, exercise a representative operation and verify its INFO event reaches both the file and console by default. Set the file to DEBUG and the console to WARN, then reverse the levels and verify each destination independently filters the same events.

## Performance gate for every stage and substage

See the [native NURESA pilot report](nuresa-evidence-pilot.md) for the implemented path through Phase 4, measured results and outstanding exit gates.

Apply this gate to every numbered stage and every lettered substage, including work that changes only a worker, schema, or deployment. Include backend and UI performance tests during implementation. After the two bug sweeps and the end-to-end test, run a **separate performance sweep** against the final build. For previously qualified stages, record missing measurements as outstanding until the sweep is run.

**Store the smallest representation that preserves the required behavior.** Keep one authoritative copy of each source version within its access and retention boundary. Reference it by stable ID, version, hash, or passage offset where appropriate. Preserve distinct observations and the provenance, ordering, permissions, revision history, and exact citation targets needed to interpret them. Measure the extra bytes for indexes, embeddings, projections, and caches against the retrieval, latency, or recovery benefit they provide. Exercise lookup, correction, replay, and erasure after changing the representation.

**Measure the first pass, an unchanged replay, and one small edit.** Use a repeatable fixture at representative volume. Count source reads, rows and bytes written, jobs queued, external requests, model calls, and embeddings computed as applicable. An unchanged replay should add zero canonical versions or duplicate artifacts and trigger zero redundant analysis or embedding calls. A one-record change should update that record and its affected dependents. Track required policy checks, health receipts, and reconciliation separately so that necessary work stays visible.

| Sweep | What to test and record |
|---|---|
| Backend and storage | Compare before and after on the same workload and hardware. Record database, index, and object-store growth per retained item, operation counts, throughput, and p50/p95 latency for affected paths. Inspect expensive queries, repeated scans, lock waits, or queue growth when measurements regress. |
| UI | Exercise the affected user journey in a browser at representative data volume. Measure time to usable results and interaction latency, request count, transferred bytes, and growth in rendered elements during repeated navigation, expansion, or polling. For backend-only work, exercise the existing UI that consumes it. If no UI consumes it yet, run a representative existing UI regression check and identify the future integration measurement. |
| Stage closeout | Record fixture size, concurrency, cold or warm state, baseline, final measurements, and the budget or acceptance target used. Reuse existing plan targets where available. Fix avoidable regressions, rerun the affected checks, and document any accepted cost with its measured functional benefit. If the environment prevents a measurement, identify the missing evidence and leave the performance gate open. |

For example, Stage 1A should compare initial backfill with an unchanged export and a single new turn, counting bytes read, uploaded, and archived as well as catalog refresh requests. Stage 3C should expand a high-degree record, open one cited passage, and navigate Back, checking that the browser fetches only the needed page and restores the prior results without reissuing the search.

## 0. Build and qualify the local-first LLM gateway

### 0A. Configure routes and qualify dispatch

The [private dispatcher](../src/inference/llm-gateway.mjs) and [qualification probe](../src/llm-probe.mjs) can run directly under Node. The no-Docker fixture covers the shipping catalog with synthetic provider responses, real PostgreSQL transactions, and a separate CLI process. Live model and GPU handoff qualification remain in Stage 0B. See the [dispatch runbook](deploy/llm-gateway.md#run-the-stage-0a-probe).

Start from the validated [route catalog](../config.yaml), migration 0010, and [Z440 inventory and verification record](deploy/llm-phase1-inventory.md). The inventory verifies configuration and database constraints. It leaves live inference, quota reservation, allocation leasing, and operator controls to qualify. Develop the gateway and analysis worker locally with synthetic inputs before enabling real source data. Keep inference credentials on the server. See the [gateway specification](deploy/llm-gateway.md).

**Configure each model once.** A named route identifies the provider, exact model or deployment ID, context limit, supported output schemas, credential reference, and allowed downstream destinations. Probe the local model identity, revision, residency, and capabilities before admitting calls. The catalog selects Qwen2.5 7B Instruct as the local candidate. Qualify it on a dedicated RTX 3060 allocation and verify reservation coordination with experiment launchers before enabling it.

**Configure each usage independently.** Each task binds an output schema to an ordered route list, deadline, maximum attempts, input and output token limits, concurrency, and daily cloud spend ceiling. The table reflects the checked-in baseline. Operators can preview, activate, or revert versioned workspace/task overrides within deployment and source allowlists. Persist the effective revision and audit history. Give interactive queries priority over backfill.

| Task | Purpose and required output | Initial route order |
|---|---|---|
| `import_relevance` | Classify overlapping windows of selected turns as retain, skip, or review. Return evidence spans, reason codes, and candidate knowledge items in validated JSON. | Local → OpenRouter (OpenAI downstream only) → Claude |
| `chat_summary` | Turn accepted items into findings, decisions, methods, and open questions. Each summary claim links to its supporting turn and span. | Local → Claude → OpenAI |
| `query_plan` | Translate a question requiring multiple reads into a bounded JSON plan. The executor validates operations, scope, dependencies, and budget. | Local → OpenAI → Claude |
| `answer_synthesis` | Explain the retrieved evidence with claim-level citations, contradictions, and unresolved gaps. Exact values come from structured reads. | Local → Claude → OpenAI → OpenRouter |
| `memory_reflect` | Derive evidence-linked observations from an authorized Hindsight bank. Enable only after background jobs propagate task and bank scope. | Local only |

**Dispatch local first, with policy-controlled cloud fallback.** Use an already-resident, enabled, leased local model. Ordinary requests cannot load one. If it is busy, reserved, unloaded, or loses residency, try the task’s next eligible route within the original deadline. Before every attempt, intersect workspace, project, and all included source permissions, including overlapping context. Check destination, credentials, schema, context length, quota, and circuit health. Reserve cloud budget before dispatch. Honor retry delays and bound output repair. Preserve the evidence window across fallback. Pin embeddings separately and version their reindex when the embedding model changes.

**Handle incomplete work explicitly.** If no route qualifies, keep analysis pending with a reason and retry time. A query can still return ranked passages, exact records, and a partial status. Validate citations and source revisions before publishing. Key commits by job and source version to prevent duplicate output. Mark interrupted streamed answers for user retry. Record task, route, exact model, configuration revision, latency, usage, cost, and fallback reason while excluding prompts and source bodies from logs.

**Gateway gate.** Simulate local success, contention, residency loss at dispatch, throttling, outage, invalid JSON, exhausted quota, and conflicting source permissions. Assert the destination, attempt count, and durable outcome for each task. A mixed window containing local-only evidence must generate zero cloud calls.

### 0B. Qualify GPU handoff

The [native controller runbook](deploy/gpu-controller.md) covers the admin switch, reservation paths, and browser-to-GPU drill. A successful native Z440 run observed 7,476 MiB attributed to the cached Phi-4 qualification model, zero after Off, and 150 MiB attributed to the independent CUDA fixture while Cortex waited. Local inference resumed after release. The test used an isolated deployment and a simulated cloud provider.

**Qualify operator control of the GPU.** Add operator-only **Models & GPUs** controls showing desired and observed state, model revision, active requests, reservation, and the next eligible route and cloud exposure. Release fences new leases, drains or cancels active Cortex requests, and verifies unload with a fresh VRAM observation. Enable acquires a shared reservation before loading and probing the model. A private host controller operates only on enrolled allocations. Test stale and duplicate commands, controller restart, unrelated GPU processes, and enable during an experiment reservation. Keep admission closed when ownership is uncertain.

**Local inference switch.** In **Models & GPUs**, give operators a persistent **Local inference: On / Off** setting for each managed allocation. Identify all GPUs in the allocation and preview which tasks will fall back to cloud or wait. Switching Off immediately stops new local requests, drains active calls for the configured grace period (initially 30 seconds), then cancels remaining Cortex calls and unloads the model. Show **Releasing** until the runtime confirms unload and a fresh observation on every affected GPU confirms Cortex has relinquished its allocation. Only then acknowledge handoff to the experiment scheduler. On failure or stale telemetry, keep local admission closed and show the error with a retry action. Preserve Off across service restarts. Switching On waits for experiment reservations to clear, acquires the allocation, loads the configured model, and shows **Ready** after a successful probe.

**UI acceptance test.** Switch Off during active inference and verify the Cortex allocation disappears, unrelated GPU processes continue, and an experiment can acquire the released GPU. Restart the gateway while Off and verify that an incoming query cannot reload the model. Switch On during the experiment, finish the experiment, and verify the next eligible request runs locally.

**Stage 0 exit.** Run the gateway directly on the host. Demonstrate a real call on the resident local model, an authorized cloud fallback on synthetic input, and a local-only request staying pending while the GPU is released. Record the effective task profile, exact model, and route for each case. Device coverage probes can proceed in parallel. Enable model-backed features after this gate passes.



## 1. Qualify the existing import path

### 1A. Verify capture and policy enforcement

The [Stage 1A qualification report](stage-1a-capture.md) records the Windows-to-Z440 receipt and which device, export, and policy checks passed. Mac and live cloud-account coverage remain unverified.

Run the Node API and workers directly during development against configured PostgreSQL, MinIO, and Hindsight endpoints as needed. Docker is optional for development. Use the same configuration and migration paths that the release will use.

Run the feed and control exercises on the enrolled Windows PC, Mac, and authorized cloud accounts. Record historical backfill and new or resumed turns separately. Capture native IDs, archive receipts, snapshot cutoff, and manual steps. Include attachment visibility and Hindsight cleanup in the erase exercise.

**Exit gate.** Publish a per-surface coverage matrix. Demonstrate offline deselection, stale-batch rejection, replay without duplicates, and erase without resurrection. A cloud feed may be recorded as unverified if the report specifies what was observable.

### 1B. Shadow-test knowledge-focused ingestion

Apply selection, permissions, and erasure rules before staging any content. For selected chats, analyze bounded overlapping windows on the same branch with native turn revisions and project knowledge goals. Ask what a future reader would need to understand, reproduce, challenge, or continue the work. Keep the existing rules and extractive summaries as the baseline. See the [import analysis spec](memory-system-technical-architecture.md#43-llm-analysis-at-import-proposed) and [current import modes](README.md#research-focused-chat-imports).

| Example | Expected decision |
|---|---|
| Routine Git retries, UI debugging, or repeated setup chatter | Skip when the passage adds no durable information. |
| Debugging reveals that the wrong evaluation split was used | Retain the affected run, correction, and impact on the conclusion, with surrounding context. |
| Protocol, control, parameter change, negative result, or independent repeat | Retain the smallest self-contained evidence span, its native IDs and epistemic status. |
| Design rationale, decision, open question, or a short confirmation | Keep the context that establishes its meaning. Send ambiguous cases to review. A proposed experiment remains an open question until an outcome is observed. |

Run the five-chat NURESA canary in shadow mode, comparing local and authorized cloud results on identical labeled windows. Validate complete window coverage, revisions, and quoted spans. Measure false skips, low-value retention, unsupported claims, review volume, latency, and cost. Exit when all critical labeled evidence survives and every published fixture claim resolves to supporting text.

### 1C. Enable selective writes per project

After reviewing shadow errors, enable retain/skip/review decisions per project. Full-transcript mode archives selected turns and applies relevance to summaries and knowledge indexing. Research-focused mode archives retained spans and necessary context; skipped text and attachments stay out of the archive and projections. Record only identifiers and controlled reasons for skips. Show pending and review counts separately and allow corrections. Source replay is required to recover omitted text. Existing history requires opt-in reanalysis.

**Exit gate.** Recheck selection at commit. Simulate invalid model output, outage, overlapping windows, restart, source edit, and erasure during analysis. Pending work must survive without an accidental skip or duplicate claim. Rebuild dependent summaries and projections after a correction. Enable summary publication and optional reflection independently.

## 2. Make the archive a reliable integration boundary

### 2A. Qualify the versioned archive and coverage reports

Enforce PostgreSQL row-level security with a non-bypass application role and test it alongside service authorization. Link query coverage to a source dashboard showing inventory cutoff, pending batches, confirmed missing records, unknown intervals, and projection lag per partition. Test checkpoint recovery, stale-feed alert delivery, and reconciliation after an interrupted backfill.

Extend the existing schema with versioned source records, durable receipts, connector checkpoints, and a transactional outbox. Migrate one existing path end to end. Add scoped evidence lookup and source health showing inventory cutoff, outstanding work, and failures. Exercise backup and restore across PostgreSQL and MinIO, including reapplication of exclusions.

**Exit gate.** Kill the worker before and after acknowledgement, replay a batch, edit a source, and restore into a clean instance. Verify stable citations, correct current versions, recoverable queues, and continued enforcement of erasures and access scopes.

### 2B. Index passages and resolve citations

**Build the Cortex passage index.** Enable the PostgreSQL `vector` extension in the `cortex` database through a deployment prerequisite and verify it before applying the passage migration. Give each passage an immutable ID tied to a canonical source version, its native locator, and start/end offsets in that version’s stored text. Segment chats within turns, PDFs within pages, and web documents within captured revisions. Store the source’s workspace/project scope and an indexed full-text search vector. Keep passage embeddings in a pgvector index keyed by passage ID and embedding model revision. Hindsight continues to manage its own database and indexes.

Backfill retained sources and enqueue new versions through the archive outbox. Make indexing retry-safe and expose lexical and embedding coverage separately. On an edit, index the successor and exclude obsolete versions from current search. On erasure or access revocation, enforce visibility immediately at lookup, then purge erased index entries. Rebuild embeddings from archived passage text when the model changes and switch query embeddings and the index to the same revision together. An embedding rebuild must preserve passage IDs and citation URLs.

**Resolve a citation.** Use a stable Cortex evidence URL carrying the passage ID. The resolver checks current access, opens the cited source version, and highlights the stored offsets in context. For example, a PDF match opens the cited page in the captured version with the matching text highlighted in its extracted text; a chat match opens the exact turn and highlights the span. If a retained version has been superseded, label it and offer the current version. Erased or inaccessible evidence yields no excerpt. Preserve native locators for structured evidence such as an exact run/metric sample.

**Define the shared query contract.** Implement scoped search, ask, evidence lookup, neighbor expansion, and relationship inspection over a common authorization and evidence-resolution layer. Accept workspace/project scope, record types, event-time range, optional knowledge-time cutoff, result limit, and cursor. Return canonical record and version IDs, project, type, title, matching excerpt, timestamp, and a stable source locator (chat turn/span, PDF page, or run/metric sample). Answers additionally return claim-to-evidence links, coverage cutoffs, and unresolved gaps. Apply current permissions before ranking, counting, rendering snippets, or serving a deep link.

**Index gate.** Rebuild embeddings, edit a source, and erase a passage. Verify stable links for retained versions and immediate loss of erased content across every retrieval channel.

### 2C. Build hierarchy and relationships during ingestion

Implement [domain classification at ingestion](memory-system-technical-architecture.md#domain-classification-at-ingestion) for retained items. Qualify filing separately from relationship extraction. Verify a broad parent match, a cross-domain link and restricted-inbox review. Replay an unchanged item, edit its source after a human correction and revoke source access. Check that all authorized consumers see the same effective filing, the correction survives and revoked content is inaccessible through domain and source views.

On backfill and each committed source revision, enqueue relationship extraction in the same transaction as the archive write. A worker resolves references within the authorized scope using native IDs, explicit references, and unambiguous aliases. Keep ambiguous identities separate. Retry unresolved references when their targets arrive, so importing a chat before its referenced run gives the same result as importing the run first. See the [architecture’s relationship inference rules](memory-system-technical-architecture.md#53-continuous-reconciliation).

Build the hierarchy from direct containment records such as project → chat → turn and solicitation → document. Allow multiple valid memberships and reject containment cycles. Keep other relationships typed and directional: a turn can cite a run, a run can use a dataset, and an amendment can revise a document while belonging to the same package. Store each record once and reference it from its different contexts.

Publish a link automatically when the evidence supports that specific relationship. Record the source version, field or passage, and whether the basis is a native identifier, a sourced statement, or a verified check. Use pgvector, Hindsight, and the permitted model to propose weaker connections as **Suggested**. A mention of Quorum supports “mentions”; “builds on” requires stronger evidence. Suggestions can be reviewed later without blocking ingestion.

**Exit gate.** Ingest the DARPA solicitation, attachments, response plan, and Quorum fixture in different orders with no pre-seeded links. Verify the hierarchy and cited relationships appear automatically. Replay produces no duplicate edges or repeated extraction for unchanged versions. Move a document, remove a supporting passage, and revoke access: current navigation must reflect the change, preserve still-supported links, and reveal no restricted endpoints or counts.

## 3. Ship one chat-to-experiment investigation

### 3A. Plan user intent and evidence retrieval

Implement the [query execution workflow](query-execution.md) behind Search, Ask, and Investigate. Stage 3 ships direct reads and hybrid retrieval. Stage 4 adds the bounded follow-up loop and asynchronous investigation receipts. Run both worked investigations against fixtures before qualifying live connectors.

Produce a typed plan that records the user’s goal, referenced entities, project scope, event interval or knowledge cutoff, expected answer, and evidence needed for each subquestion. Distinguish finding a passage, explaining a decision, comparing runs, and verifying a claim. For each subquestion choose sources and retrieval operations, filters, dependencies, and a sufficiency check. Ask a focused clarification only when plausible interpretations would materially change the evidence or answer.

**Planner gate.** Inspect the plan before executing it on labeled questions. An exact run ID selects a structured lookup. “Why did onboarding change, and who owns it?” selects an approved rationale and an explicit ownership record. “Did we replicate it?” resolves the original claim and requests the protocol, candidate runs, metrics, and split manifests. Test ambiguous references and historical cutoffs. Verify the chosen sources can establish each requested fact within scope and budget.

### 3B. Execute and verify retrieval

Enable planning and synthesis under separate task flags. Exercise each with the other disabled. Exact lookups and navigator evidence panels must work during a total inference outage.

1. Route native IDs, dates, and metric requests to typed, parameterized archive reads. Preserve units, step, timestamp, and source version. Distinguish when something happened from what was known at the requested cutoff.
2. For discovery, query three channels in the same authorized project and time scope. PostgreSQL full-text search finds exact terms and identifiers. Cortex pgvector searches the original passages by meaning using the index’s embedding model. Hindsight recall searches permitted banks for related observations across passages. Expand each Hindsight candidate through its evidence dependencies to supporting archive versions and spans; admit it as evidence only when those spans resolve. Fuse channel ranks by passage ID using reciprocal rank fusion, preserving distinct supporting sources and match reasons. Build excerpts and claim citations from the resolved archive passages. If a channel is unavailable or behind, return the available matches and identify the coverage gap.
3. For multi-source questions, execute a validated sequence of allowlisted operations: resolve entities, retrieve passages, follow supported links, fetch exact records, then check evidence. Enforce scope, operation count, timeouts, and result limits before dispatch. Record operation outcomes under a trace ID. On timeout, return completed evidence and identify the gap.
4. Generate an answer from hydrated evidence. Attach citations to individual claims. Distinguish observations, reported assertions, and inferences; show conflicting findings with their sources. If a key link or control is missing, explain which part of the question remains unresolved. Offer ranked passages even when a complete answer is unavailable.

**Execution gate.** Replay a validated plan against fixtures and check source selection, exact citations, and the partial result when a required source is unavailable.

### 3C. Qualify the navigator on fixtures

Include **Review for cleanup** in Explore and **Delete from Cortex** in search-result and record-detail actions for users with deletion permission. Carry the current project, filters, and selected record into the Stage 7 review flow. Returning from cleanup restores the user's place in the list.

- **Start anywhere.** Offer search across authorized projects, project overviews, and direct entry from an answer citation. Show ranked results with project, record type, date, and matching text. Support project, type, and time filters. Empty results show the active scope and allow filters to be cleared.
- **Open the match.** Explore uses the query engine’s fused full-text, pgvector, and Hindsight results. Group matches under their source record while keeping each excerpt independently clickable. Both the result excerpt and an answer citation open the same highlighted passage. For related-record suggestions from pgvector or Hindsight, show the paired passages and retrieval basis in the relationship panel. A verified relationship requires a separate sourced assertion or deterministic check with its own evidence.
- **Follow one connection at a time.** Open a focused record with incoming and outgoing connections grouped under readable verbs such as “tested by” and “cites.” Expand, page, and collapse neighborhoods on demand. Show project changes explicitly. Provide a keyboard-operable list with the same actions as the map.
- **Inspect the basis.** Selecting a claim or connection opens an evidence panel with the exact passage, page, or metric and enough context to judge it. Label verified checks, source assertions, and suggestions separately. Show the basis of a suggestion and allow suggestions to be hidden.
- **Add a missing relationship.** From a record, choose **Add relationship**, find another authorized record, select type and direction, and preview the link in words before saving. No machine suggestion is required. Users can also correct a link or dismiss a suggestion. Store user assertions and dismissals separately from inferred evidence. Test creating a link across two record types, finding it from either endpoint, and replaying both sources. Preserve the user's choice and surface any later conflicting evidence.
- **Keep your place.** Support shareable record and evidence URLs, reload, and browser Back. Returning from an original or a neighboring record restores the search, filters, selection, and scroll position. Recheck permissions on every entry path.

Run a proposed usability gate with five representative users and no coaching. From a blank search, ask them to locate a current decision, inspect the superseded source, explain why two records are linked, and return to their results. Require at least four of five to complete each task and correctly distinguish a suggestion from a verified link. Record time, wrong turns, and failed tasks. Repeat the cross-project fixture with a restricted account and check that search, map, list, counts, and direct URLs reveal no restricted records.

### 3D. Qualify the live MLflow pilot

Pick one authorized project with a chat that explicitly references a real MLflow run. Implement read-only ingestion for that experiment, including native run IDs, parameters, status, and metric history with step and timestamp. Expose the joined evidence through the existing navigator and a narrow read-only REST/MCP interface.

**First release gate.** A user can open the source turn, follow it to the exact run, and verify the reported value against the source. An ambiguous reference stays unresolved. An incompatible comparison returns the reason. A corrected run record updates the current answer.

### 3E. Summarize and question selected results

Build record checkboxes, page selection, **Select all matching results**, and an inspectable selection count in Explore and experiment results. Add **Summarize** and **Ask about selection** beside the results. Implement server-side versioned membership, a selection-bound question thread, deterministic calculations, and bounded evidence synthesis as described in the [requirements](result-set-requirements.md) and [execution specification](query-execution.md#selected-result-sets).

**Exit gate.** Run the five-page experiment fixture through the UI: select all, exclude two runs, summarize, ask a quantitative question, then ask a qualitative follow-up about its failure subgroup. Repeat with individual records selected across pages. Verify exact scope, denominators, passage citations, and behavior after permission changes. In the performance sweep, measure selection storage, browser payload and interaction latency, evidence reads, model calls, and tokens for the first summary and follow-up. Selecting all must not download every record body to the browser.

## 4. Expand structured evidence and reconciliation

### 4A. Qualify one connector at a time

For the onboarding fixture, qualify authorized Jira, Confluence, and Google Docs reads and add Lucidchart where diagrams supply evidence. Verify backfill, incremental changes, moves, deletions, and grant revocation per source. Use fixture or export cutoffs until a live feed qualifies. In Explore, support adding, correcting, and dismissing relationships. Replay must preserve those choices and expose conflicts with later evidence.

Add Mongo and the Researcher, Quorum, and NURESA read contracts one source at a time. Prioritize the source that supplies missing controls or provenance for the pilot.

### 4B. Reconcile evidence and run bounded investigations

Track dependencies from source versions through relationships, verdicts, and summaries. Extend the navigator to show pending checks, corrections, and historical evidence.

**Exit gate.** Pass the architecture’s corrected-manifest and DARPA relationship fixtures. A correction immediately invalidates a stale verdict, discovers newly supported links, preserves user corrections, and leaves the earlier conclusion inspectable at its original cutoff.

## 5. Evaluate retrieval and planning on held-out questions

Evaluate planning separately from retrieval: freeze the corpus, retrievers, permissions, and model, then compare deterministic routing with bounded LLM decomposition on the same questions. Measure check completion, justified abstentions, temporal correctness, latency, and cost. Compare a framework planner only if the baseline leaves a measurable gap.

Run three paired retrieval evaluations on the same authorized corpus: full-text alone, full-text plus Cortex pgvector, and both plus Hindsight. Include rare exact terms, paraphrases with no shared keywords, and cross-project questions requiring multiple sources. Measure each channel’s incremental effect on ranking, recall, and latency. Test a passage found by all three channels: it appears once and opens the identical version and highlighted span from search, the navigator, and an answer citation. Repeat after an edit, embedding rebuild, access revocation, and erasure.

Create relevance judgments before tuning retrieval. Score the top five results for relevance and ordering (nDCG@5) alongside evidence recall@20, broken out by question type. Compare against lexical search on the same held-out questions. Review cases where the evidence was retrieved but buried. Apply the architecture’s independent claim-support target of at least 95% and measure p95 latency by route: direct reads within 2 seconds, hybrid questions within 15 seconds, and investigations within 60 seconds or an asynchronous receipt. Record corpus size, hardware, concurrency, and cold versus warm runs.

**Exit gate.** Require 100% exact-record fidelity, 100% authorized citation resolution, and at least 90% required-evidence recall in the top 20 results.

## 6. Package and qualify the production release

### 6A. Package and test the deployment

Package the private gateway and analysis worker with scoped secrets and the tested catalog revision. During simultaneous import and query traffic, release and re-enable the GPU. Verify per-task cloud routing, local-only queuing, continued evidence browsing, and resumption without duplicate output. Alert on sustained backlog and failed release. Rehearse rollback by disabling the affected task and restoring the prior route revision while preserving pending jobs and the operator’s GPU release state.

**Package the release.** Extend the existing [Compose definitions in the root configuration](../config.yaml) and [multi-stage Dockerfile](../Dockerfile). Publish pinned images and a single versioned Compose release for the API (serving the navigator and query endpoints), a background jobs worker (ingestion, reconciliation, and indexing), and Hindsight. The existing worker image runs a device collector; give central jobs a separate command and lifecycle. Use a private service network, a loopback gateway bind, readiness checks, restart policies, and per-service credentials. Mount validated application configuration read-only. Document image versions, secrets, migration commands, storage mounts, and rollback compatibility in the release.

Provide a self-contained Compose profile with persistent PostgreSQL and MinIO volumes for development and restore drills. The Z440 profile uses its existing PostgreSQL, MinIO, and inference endpoints, with distinct Cortex and Hindsight database roles. Package eligible collectors as containers with read-only approved source mounts and persistent spools. Retain per-user host collectors where desktop APIs or permissions require them. The browser extension remains installed in the browser.

**Deployment gate.** On a clean Docker host, start the documented profile, apply migrations, ingest a fixture, search it, and open its original. Recreate the containers with volumes retained and repeat the lookup. Stop Hindsight and verify direct evidence lookup still works and search reports reduced coverage. Exercise a tagged upgrade against a copy of the previous release’s data before promoting it.

### 6B. Qualify remote clients and project-state exports

Begin OAuth and client compatibility checks when Stage 2 exposes scoped reads. Qualify phone and CLI access, alerts, and clean restore before remote production use. Build project state, timelines, and Markdown exports on the versioned evidence path. Add briefings after corrections and erasures reliably propagate to generated outputs.

**Exit gate.** Demonstrate project isolation across UI, REST, and MCP, an off-host outage alert, and an export refresh that preserves authored notes. A briefing exposes missing or stale evidence and links factual claims to authorized records. Keep remote access in staging until Stage 8 passes.

## Sequencing and estimates

Start the independent evaluation corpus in Stage 1 while expected turns and source records can still be recorded independently of Cortex. Confirm source read grants and model-processing permissions alongside device qualification. The versioned archive is the dependency for the experiment pilot. Reliable invalidation is the dependency for publishing derived conclusions.

- [ ] [KC-01 · Evaluate knowledge classification on Pablo's personal corpus](knowledge-classification-evaluation.md). Measure incorrect and missing passage labels independently of retrieval ranking before relying on knowledge-type filters.

Defer a Python service until a specific integration justifies it. Treat LlamaIndex, Graphiti, LangGraph, and DSPy as conditional experiments. Re-estimate after Stage 3 using the observed costs of qualifying a real feed, integrating a deployed scientific source, and keeping an answer correct after its evidence changes.

## 7. Review and maintain stored knowledge

**Implemented in two phases.** The [scheduled maintenance process](memory-system-technical-architecture.md#scheduled-knowledge-maintenance) freezes its inventory and checkpoints assessments. The Maintenance queue supports individual decisions and reversible changes to Explore. The [acceptance tests](acceptance-testing.md#maintenance-review-acceptance) cover the scheduler, review API and browser workflow. Live-model relevance and production-scale performance still need qualification. The user-initiated cleanup and erasure flows below require their own qualification.

### 7A. Find cleanup candidates

Let a user type “Find all records in this project that are just OS or Git troubleshooting” in Explore or choose **Review for cleanup** with the same filters. Treat this as a read-only query. For “all,” scan the authorized inventory through a stated cutoff, page the results, and show scanned, remaining, and unavailable counts. Use the Stage 1B relevance decisions and source context. Reuse a decision when its source revision, project knowledge goals, and assessment criteria still match. Route any needed model analysis through the existing local-first gateway.

Show one row per candidate with its project, date, record type, matching passage, and a brief reason. Open surrounding turns and cited findings directly from the row. A routine Git retry can qualify; a Git bisect that identifies which commit invalidated an experiment carries durable evidence. Surface mixed cases separately and show exactly which record a matching passage belongs to. Let the user mark a candidate **Keep** and remember that decision for the reviewed revision. A saved cleanup query can be rerun from Explore, with new or changed records available for the next review.

**Exit gate.** On a labeled inventory containing OS chatter, Git retries, an experiment-invalidating fix, and a reproducible workaround, verify candidate reasons, durable exceptions, permissions, and completeness across pages. An interrupted scan resumes at its checkpoint. An unchanged rerun performs no duplicate model calls.

### 7B. Delete reviewed entries from everyday UI surfaces

Use the same deletion operation from a search result, a record detail, or a cleanup review. Let an authorized user select individual entries or an explicit batch. Preview the exact deletion units (for example, one chat turn), count, linked originals, and affected findings before confirmation. Bind the preview to the selected IDs and versions. Recheck permissions and versions at commit; return changed records for fresh review. Rerunning the query or receiving new matches cannot enlarge a confirmed batch.

Hide confirmed entries immediately from queries, citations, and navigation. Record minimal scoped exclusion markers so replaying an export, rebuilding an index, or restoring a backup cannot resurrect them. Purge affected full-text, pgvector, and Hindsight entries, invalidate dependent summaries, and retain shared originals while other authorized records reference them. Leave provider originals intact. Show per-entry completion or retry status, then return to the same filtered list.

**Exit gate.** From ordinary search delete one turn, then use cleanup review to delete a batch while keeping a mixed-purpose record. Test stale previews, permission changes, interrupted purge, retry, and reimport. Check that kept records, neighboring turns, and shared files remain usable. The final performance sweep measures backend scan and purge work, storage reclaimed after collection, and browser latency for reviewing and deleting a large paged result set.

## 8. Back up offsite and prove recovery from loss of the Z440

### 8A. Integrate Backblaze B2 and verify backup completeness

Use a private, encrypted **Backblaze B2 Pay-As-You-Go** bucket through its regional S3-compatible endpoint. Configure the endpoint, region, bucket, and repository prefix in the deployment bundle. Inject bucket-scoped application keys through the secret store, separate backup and restore credentials, and escrow decryption keys and instructions off the Z440. Exercise upload, read-back, version retention, and expiry in a test prefix before enabling the schedule. Follow the [architecture’s backup and restore specification](memory-system-technical-architecture.md#backup-destinations-and-restore-workflow).

Inventory the data permitted offsite first. A physical PostgreSQL backup includes every database in the cluster. If the entire cluster is eligible, configure pgBackRest with a B2 S3 repository, weekly full backups, daily differentials, and continuous write-ahead log (WAL) archiving. If eligibility differs, keep the physical chain at an approved destination and upload encrypted logical snapshots of eligible databases to B2. Measure the recovery window separately for each backup method.

Copy approved MinIO original versions incrementally. Record source version IDs, hashes, and B2 object versions so an older citation can recover the exact bytes it referenced. Preserve the release digest, configuration revision, PostgreSQL and extension versions, source cursors, receipt cutoffs, and policy state. At each checkpoint, write an encrypted offsite manifest linking the database recovery point to the required object versions. Mark it verified only after every dependency is present. Alert on missing objects, broken WAL continuity, credential failures, and aging checkpoints.

**Backup gate.** Interrupt an upload, retry it, and verify the last complete checkpoint remains recoverable. An unchanged original should incur zero repeat uploads. Measure compressed storage growth, WAL volume, transfer bytes, and estimated B2 cost across a full weekly cycle including a busy experiment day.

### 8B. Restore on a clean host and reopen verified scopes

Before remote production access and quarterly thereafter, run a timed drill with the Z440 unavailable. Fence the old writer. Using B2, escrowed keys, and the published release, restore the chosen checkpoint on an isolated host with external reads, collectors, and notifications paused. Verify database receipts and original-file hashes. Reapply current grants, erasures, and exclusions before exposing results. Replay permitted changes by native ID and version, then rebuild missing projections. In **Sources → Coverage**, show what came from backup, what replay recovered, what is missing or unknown, and what still needs indexing.

**Final release gate.** Seed a post-backup run update, an erased chat, an individually deleted troubleshooting turn in a retained chat, and an unavailable source revision. From the restored UI, run an authenticated query, open its exact passage and original, confirm both deletions remain enforced while neighboring turns still open, and inspect the reported gap. Target at most **one hour of canonical data loss** and **four hours from incident declaration to the first verified query and citation**. Record actual recovery points per source and time to full catch-up separately. After the two bug sweeps and end-to-end drill, run the performance sweep on transfer, WAL replay, verification, and restored UI latency. Use those measurements to decide whether a local NAS would materially improve recovery time while retaining B2 offsite.
## General investigation loop acceptance

Exercise the shared UI and MCP executor with number-free and project-name-free briefs. Include a direct lookup, a cross-project architecture analogy, a document-to-structured-record reference, a comparison across datasets with incompatible units, and an inaccessible or absent source. Verify both endpoints and relationship evidence, follow-up traversal, scope enforcement, and the stopping reason. Compare with single-pass retrieval using the same authorized sources. Score correct connections and false connections separately.

See the [investigation loop specification](investigation-loop.md) for the implementation stages and external-source acceptance cases.

## Investigation implementation stages

1. Configure and implement evidence-backed graph traversal. Test direction, cycles, scope, missing evidence and limits.
2. Wire the staged director and internal tools to the query service. Test tool selection, scope, stopping, deadlines, fallback and source handles.
3. Add arXiv discovery and explicit save. Test transient results, duplicate saves, project isolation and network failure.
4. Expose the shared workflow through guidance, MCP and the UI. Replay progressively richer briefs against a real model and database, inspect the returned evidence, and report scientific or relevance failures separately from transport success.

At each boundary run two sweeps: first check the normal entry point and result contract, then exercise failure, access and budget boundaries. Record actual suite and live-replay results.

## Personal knowledge base delivery

| Stage | Functional sweep | Boundary sweep |
|---|---|---|
| Account scope and optional project | Check projectless discovery and account-wide guidance ranking. | Preserve explicit access restrictions in older configurations, source visibility and cloud destination policy. |
| Search and citation reopening | Exercise ordinary search, guidance and citation reopening through stdio MCP and PostgreSQL. | Check a same-content paper under another account, an explicit project filter and an unrelated query. |
| Source layout | Group the browser, ingestion, search, investigation, guidance, inference and maintenance code by responsibility. Exercise server, worker and MCP entry points. | Check API binding parity, relative imports and browser assets; rerun the database and browser suites. |
| Saved-ingest acceptance | Ask from NURESA about attention state reuse without supplying a title, paper ID or project link. Reopen the first result by passage ID alone. | Repeat with the NURESA-only filter and a furnace calibration question. Require the paper to disappear from both. |

The real replay used saved ingest `ingest_20261228_195102_b230fb10`. NURESA's default search returned *Cross-Model KV Cache Transfer in LLM Families: A Closed-Form Linear Mapping for Prefill Reuse* in first place, from the unassigned Drive document's passage 12413. Both controls returned zero hits. The first implementation admitted incidental single-word matches on the unrelated query; the revised multi-term lexical search passed both controls. Run the [saved-ingest test](../test/personal-discovery.test.mjs) with `CORTEX_PERSONAL_DISCOVERY=1` and MCP credentials pointing to that snapshot. The regular regression run passed 78 tests with 26 environment-gated skips, and the saved-ingest replay passed separately.
