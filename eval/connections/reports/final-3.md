# Historical holdout · Researcher · Iteration drill-down

## Context 1

How should an operator inspect what happened during one iteration of a long-running job without losing the context of the overall run?

### ordinary

20 passages. First three in returned order.

1. **NeuralSignalResearcher/README.md** · 1465 · fullText

    is enabled. --- ## trading_researcher Plugin The `trading_researcher` plugin generates `FeatureSetBase` subclasses and runs TradingResearcher automation through isolated subprocess tasks. It supports both synchronous adapter methods and the async job-node flow used by the `trading_researcher` profile. The current TradingResearcher integration adds several safety and compatibility layers: - generated feature sets are wrapped so common real scan-shape variants still work when code assumes `outputs[0][layer_id]` - empty feature outputs fail loudly instead of silently producing target-only CSVs - balanced dataset pulls are supported through profile config - long-running Mongo scan iteration uses `no_cursor_timeout=True` to reduce `CursorNotFound` failures during dataset builds - model tasks run from the dataset directory so TradingResearcher's current `file_out` handling resolves the real CSV correctly The async TradingResearcher task chain is: ```text submit_experiment_jobs -> pl

2. **QC/qc/AGENTS.md** · 692 · fullText

    n mind without prematurely building infrastructure that the current feature does not need. - Keep hosts, ports, database connections, storage locations, and credentials configurable. Do not embed workstation paths, LAN hostnames, or secrets in business logic or contracts. - Keep APIs stateless and job state durable. Do not depend on one process, one machine, browser lifetime, or an API server's local disk for authoritative application state. - Separate long-running execution from request handling. Make retries, cancellation, concurrency, and recovery safe across multiple processes and eventual containers/tasks. - Follow `specs/executor-architecture.md` for the execution roadmap: local processes first, with execution backends that can later support Docker and AWS ECS without rewriting handlers. - Keep storage and deployment boundaries clear so managed PostgreSQL, object storage, and managed secrets can be adopted when needed. Do not assume particular AWS services are alread

3. **NeuralSignalResearcher/docs/brainstorm_mode.md** · 1486 · fullText

    rchestrator Suggested file: - [`core/brainstorm/engine.py`](/E:/Programming/trading_researcher/core/brainstorm/engine.py) The orchestrator should not simulate an endless free-form chat. It should run explicit phases: 1. intake 2. exploration 3. critique 4. research 5. synthesis 6. checkpoint 7. plan drafting 8. approval 9. execution handoff Recommended engine loop: ```text while session.status in {"running", "planning"}: run one bounded round append role outputs to turn log update working consensus print current-thinking summary if due if stop policy triggered: pause and print checkpoint summary if interrupt flag set: pause immediately and print checkpoint summary if plan requested and enough consensus exists: draft or update structured plan if execution approved: build handoff and launch pipeline ``` ## Periodic Summaries The orchestrator should print periodic summaries during long runs, not only when the round ends. Recommended summary trigger

### local

Search angles: task — inspect single iteration of long‑running job · mechanism — step‑by‑step replay in distributed tracing · alternative — snapshotting versus live monitoring. The literal brief also enters retrieval.

**1. NeuralSignalResearcher/docs/platform-integration.md** · NeuralSignalResearcher · passage 1540 · outside ordinary results

- **Observation** — The platform exposes a `GET /v1/requests/{requestId}` endpoint that returns the durable status, stage, timestamps, final result, and sanitized error, and it advises polling only while needed.
- **Transfer** — Use a lightweight status‑polling API to fetch the current iteration’s state without pulling the entire run history, keeping the operator in context of the overall job.
- **Limit** — The API gives only the latest stage; it does not provide a full execution trace or the ability to step back through earlier iterations, so you can’t replay past steps from the same call.
- **Action** — Implement a UI widget that calls the status endpoint every few seconds, displays the current stage and timestamps, and offers a “Show details” button that opens a modal with the sanitized error or result for the current iteration.
- **Cited excerpt** — estId}` returns the durable status, stage, timestamps, final result, and sanitized error. Poll only while needed; ordinary chat can simply await the initial POST. Progress reports real stages, not fabricated percentages. - `POST /v1/requests/{requestId}/stop` fences publication immediately. The running request notices the persisted stop and cancels its async work. Already-completed results remain completed; stop cannot turn success into cancellation. - Completion is conditional on an act
- **Review** — The excerpt explicitly lists the status‑polling endpoint and its returned fields, which directly supports the observation that a lightweight API can be used to inspect an iteration without losing overall context. The transfer and action describe a concrete UI pattern that advances the brief by keeping the operator in context while viewing per‑iteration details.

**2. QC/qc/specs/v0-strategy-execution-results.md** · QC/qc · passage 1332 · outside first three ordinary records

- **Observation** — The `paper_replay_trace` field contains a timeline of events and a `paper_replay_mismatches` table that lists discrepancies between expected and actual behavior during a replay.
- **Transfer** — Leverage a replay‑trace artifact to inspect a single iteration in isolation while still referencing the overall run context (e.g., by linking the trace to the run ID).
- **Limit** — Replay traces are static snapshots; they cannot be updated in real time as the job progresses, so they are useful only after the iteration completes.
- **Action** — After an iteration finishes, download the `paper_replay_trace` artifact, parse it into a timeline view, and annotate the run dashboard with a link to this trace for quick per‑iteration debugging.
- **Cited excerpt** — d analysis_mode \| \| monte_carlo \| `monte_carlo_summary`, `monte_carlo_path_bands`, `monte_carlo_terminal_distribution`; p5/p50/p95 bands, terminal return distribution, loss/ruin probabilities \| \| confirmation \| `confirmation_summary`; confirmed candidates, held-out evidence and downloadable promotion packet in evidence.zip \| \| paper_replay \| `paper_replay_trace`, `paper_replay_mismatches`; timeline and mismatch table plus paper_replay metrics \| \| standalone walk_forward / split_backtest \| Discov
- **Review** — The excerpt names the `paper_replay_trace` artifact and its contents, confirming that a replay trace exists and can be used to inspect a single iteration. The transfer and action explain how to download, parse, and link the trace to the run dashboard, which directly advances the brief by providing a method to inspect an iteration while maintaining overall run context.

### openai

Search angles: task — operator inspect single iteration job · mechanism — debugging iteration context software engineering · alternative — compare logging vs checkpointing for job monitoring. The literal brief also enters retrieval.

**1. QC/qc/specs/v0-dataset-ui-integration.md** · QC/qc · passage 1265 · outside first three ordinary records

- **Observation** — Poll run detail for current jobs/attempts, progress and terminal state. Navigation and observer abort do not cancel jobs; explicit Cancel uses the run endpoint. Refresh/reopen must restore the run ID and immutable inputs.
- **Transfer** — Maintaining a persistent run ID and immutable inputs allows an operator to inspect any iteration's details without losing the context of the overall job, even across UI refreshes or navigation events.
- **Limit** — This approach assumes the system supports immutable run IDs and input restoration; if not, context could be lost on navigation or refresh.
- **Action** — Ensure the inspection UI always references the persistent run ID and reloads immutable inputs when the operator navigates or refreshes, so context is preserved during per-iteration inspection.
- **Cited excerpt** — send commands, paths or engine credentials. A missing approved template is an operator configuration blocker, not a reason to run fixture results. Dataset prerequisite failures return 409 with `detail:{code:"dataset_not_ready",reasons:[...]}` and are rechecked on submission. Poll run detail for current jobs/attempts, progress and terminal state. Navigation and observer abort do not cancel jobs; explicit Cancel uses the run endpoint. Refresh/reopen must restore the run ID and immutable inputs. I
- **Review** — The excerpt establishes that refreshing or reopening must restore the run ID and immutable inputs, directly supporting the ability to inspect an iteration without losing overall context, and the action meaningfully advances the brief by ensuring context is preserved during inspection.

### anthropic

Search angles: task — inspect single iteration state long-running job · mechanism — breakpoints debugging context stack traces · alternative — distributed tracing observability versus inline logging. The literal brief also enters retrieval.

**1. QC/qc/specs/execution-workflows.md** · QC/qc · passage 877 · outside first three ordinary records

- **Observation** — Each stage attempt has a child record, and completed optimization trial summaries become children of that attempt. Run tags retain tenant, owner, strategy/version, input hash, engine release, job and attempt identity.
- **Transfer** — Structure iteration-level inspection as a hierarchical query: retrieve the stage attempt record as the entry point, then traverse to its child trial summaries and sibling attempts without reloading the entire parent run. Use run tags as immutable breadcrumbs to reconstruct overall context.
- **Limit** — This schema assumes trials are already completed and summarized. Live in-flight iterations may not yet have published summaries, requiring a separate mechanism to surface partial progress.
- **Action** — Implement a stage-attempt detail view that queries by attempt ID, displays its own logs/artifacts, and renders links to sibling attempts and parent run metadata—avoid reloading the full run on each inspector click.
- **Cited excerpt** — tenant/owner has a distinct experiment, each QC run has a parent record, each stage attempt has a child record, and completed optimization trial summaries become children of that attempt. Run tags retain tenant, owner, strategy/version, input hash, engine release, job and attempt identity. Logged artifacts include the pinned snapshot, saved source, results, engine logs, and evidence already published by QC. Raw input datasets and checkpoint archives are not additionally uploaded. Trial summaries
- **Review** — Directly establishes hierarchical record structure (stage attempt → trial summaries) with run tags as context breadcrumbs; action specifies stage-attempt detail view that avoids reloading full run—a meaningful boundary that isolates iteration inspection.

## Context 2

How should an operator inspect what happened during one iteration of a long-running job without losing the context of the overall run? A run can contain repeated loops and multiple attempts at one step.

### ordinary

20 passages. First three in returned order.

1. **QC/qc/AGENTS.md** · 692 · fullText

    n mind without prematurely building infrastructure that the current feature does not need. - Keep hosts, ports, database connections, storage locations, and credentials configurable. Do not embed workstation paths, LAN hostnames, or secrets in business logic or contracts. - Keep APIs stateless and job state durable. Do not depend on one process, one machine, browser lifetime, or an API server's local disk for authoritative application state. - Separate long-running execution from request handling. Make retries, cancellation, concurrency, and recovery safe across multiple processes and eventual containers/tasks. - Follow `specs/executor-architecture.md` for the execution roadmap: local processes first, with execution backends that can later support Docker and AWS ECS without rewriting handlers. - Keep storage and deployment boundaries clear so managed PostgreSQL, object storage, and managed secrets can be adopted when needed. Do not assume particular AWS services are alread

2. **NeuralSignalResearcher/README.md** · 1465 · fullText

    is enabled. --- ## trading_researcher Plugin The `trading_researcher` plugin generates `FeatureSetBase` subclasses and runs TradingResearcher automation through isolated subprocess tasks. It supports both synchronous adapter methods and the async job-node flow used by the `trading_researcher` profile. The current TradingResearcher integration adds several safety and compatibility layers: - generated feature sets are wrapped so common real scan-shape variants still work when code assumes `outputs[0][layer_id]` - empty feature outputs fail loudly instead of silently producing target-only CSVs - balanced dataset pulls are supported through profile config - long-running Mongo scan iteration uses `no_cursor_timeout=True` to reduce `CursorNotFound` failures during dataset builds - model tasks run from the dataset directory so TradingResearcher's current `file_out` handling resolves the real CSV correctly The async TradingResearcher task chain is: ```text submit_experiment_jobs -> pl

3. **NeuralSignalResearcher/docs/main_cli_usage.md** · 1500 · fullText

    --mode brainstorm --profile trading --brainstorm-config configs/brainstorm/default.trading.brainstorm.yaml ``` If no config is passed, the CLI prefers a profile-named config, uses the only config when exactly one exists, or prompts when multiple configs exist. Resume a saved brainstorm session: ```powershell uv run python main.py --mode brainstorm --profile trading --resume-brainstorm "brainstorm-session-id" ``` ## Brainstorm Seeding Import prior work into a brainstorm session: ```powershell uv run python main.py --mode brainstorm --profile trading --source-experiment "exp-123" uv run python main.py --mode brainstorm --profile trading --source-experiment "exp-123" --proposal-seed "proposal_seed:123" uv run python main.py --mode brainstorm --profile trading --source-experiment "exp-123" --handoff "run_handoff:123" uv run python main.py --mode brainstorm --profile trading --source-experiment "exp-123" --next-step "next_step:123" ``` Imported context is editable in the brainstorm s

### local

Search angles: task — inspect single iteration of long job · mechanism — step‑by‑step log replay · alternative — snapshot diff comparison. The literal brief also enters retrieval.

**1. NURESA/README.md** · NURESA · passage 24 · outside first three ordinary records

- **Observation** — `log_metric(name, value, step=None)` queues a numeric measurement for MLflow and stores the latest value in `self.metrics[name]` for local access.
- **Transfer** — Persist per‑iteration metrics in a lightweight in‑memory store while still sending them to a central log for later aggregation.
- **Limit** — The in‑memory store only holds the most recent value per metric; it cannot replay the full history of a long run without external storage.
- **Action** — Add a small wrapper around `log_metric` that, in addition to queuing the value, appends it to a per‑step list in a thread‑safe dictionary so that any operator can later request the full sequence for a specific iteration.
- **Cited excerpt** — `log_parameter(name, value)` Queue a config-like value for MLflow. Best for model names, dataset names, seeds, device flags, and other metadata that stays constant within a run. ```python self.log_parameter("seed", self.cfg["seed"]) self.log_parameter("dataset", dataset_name) ``` ### `log_metric(name, value, step=None)` Queue a numeric measurement for MLflow. Supply `step` for time-series metrics such as per-step training loss. The latest value is also stored in `self.metrics[name]` for loc
- **Review** — The excerpt shows `log_metric` stores the latest value locally, which supports the observation that per‑iteration metrics can be accessed in‑memory. The transfer and action propose adding a per‑step list so operators can retrieve the full sequence, directly addressing the brief.

**2. QC/qc/specs/agent-workspace-ui.md** · QC/qc · passage 786 · outside ordinary results

- **Observation** — The UI spec lists an “Evidence” section that can return selected evidence (title, URL, text) for future calls and a “Generation review” section that confirms a snapshot summary.
- **Transfer** — Expose a UI component that, when an operator clicks on a particular iteration, pulls the stored evidence and metric snapshot for that iteration and displays it in a modal or side‑panel, preserving the overall run context.
- **Limit** — The UI spec assumes a stateless API; if the underlying job state is lost (e.g., due to a crash), the evidence for that iteration may be unavailable unless persisted elsewhere.
- **Action** — Implement a REST endpoint `/run/{id}/iteration/{n}/evidence` that returns the stored evidence and metrics for iteration n, and wire it to the UI’s evidence panel.
- **Cited excerpt** — sy state, Stop, reconnect/inspect state \| \| Evidence \| Returned sources plus separately selected evidence for future calls; title, URL, text, add/remove \| \| Ideas \| Structured hypotheses, rationale, risks and evidence references when present \| \| Specification \| Editable working text, saved revision, Draft specification, Confirm specification, confirmation history \| \| Generation review \| Confirmed snapshot summary, explicit Generate/Revise code action, pending request identity \| \| Proposal review
- **Review** — The excerpt lists an “Evidence” section that can return selected evidence for future calls, confirming that the UI can expose iteration‑specific data. The transfer and action suggest a REST endpoint and UI wiring, which concretely enables operators to inspect a single iteration without losing overall context.

### openai

Search angles: task — operator inspection of single iteration in long-running job · mechanism — debugging iterative processes in software engineering · alternative — comparing step-level vs run-level monitoring in workflow systems. The literal brief also enters retrieval.

**1. QC/qc/AGENTS.md** · QC/qc · passage 692 · also in first three ordinary records

- **Observation** — APIs should be stateless and job state should be durable, not dependent on a single process or machine.
- **Transfer** — If job state is durable and not tied to a single process, an operator can inspect any iteration's state without losing the context of the overall run, since the full job history is preserved independently.
- **Limit** — This analogy breaks if the job's state is not actually persisted in a durable store, or if iteration-level granularity is not available in the stored state.
- **Action** — Ensure that each iteration's state and relevant metadata are durably stored (e.g., in a database or log), and provide an interface for operators to query both iteration-specific and overall run context.
- **Cited excerpt** — n mind without prematurely building infrastructure that the current feature does not need. - Keep hosts, ports, database connections, storage locations, and credentials configurable. Do not embed workstation paths, LAN hostnames, or secrets in business logic or contracts. - Keep APIs stateless and job state durable. Do not depend on one process, one machine, browser lifetime, or an API server's local disk for authoritative application state. - Separate long-running execution from request ha
- **Review** — The excerpt establishes that job state should be durable and not tied to a single process, supporting the observation. The action is useful because it specifically recommends storing iteration-level state and providing an interface for inspection, directly addressing the brief's need to inspect iterations without losing overall context.

### anthropic

Search angles: task — inspect single iteration long-running job · mechanism — breakpoint state inspection software debugging · alternative — distributed tracing versus centralized logs. The literal brief also enters retrieval.

**1. QC/qc/specs/executor-architecture.md** · QC/qc · passage 902 · outside first three ordinary records

- **Observation** — Attempt states distinguish `lost` execution. Retries create a new attempt and return the logical job to `queued`; they never erase earlier attempts.
- **Transfer** — Preserve a complete attempt ledger alongside the logical job state. Each inspection point (iteration, retry) records its own outcome and timestamp, allowing operators to traverse the full history without losing the parent run context.
- **Limit** — This design assumes attempts are discrete events; it does not address mid-attempt instrumentation or breakpoints within a single iteration's internal loop steps.
- **Action** — Implement an attempt registry keyed by (run_id, iteration_number, attempt_count) that stores stage status, timestamps, and result artifacts separately from the top-level run summary.
- **Cited excerpt** — Attempt states additionally distinguish `lost` execution. Retries create a new attempt and return the logical job to `queued` with a future eligibility time; they never erase earlier attempts. 1. Persist the job and any related domain change in one short transaction. Repeated submissions with the same tenant-scoped idempotency key and matching input return the existing job; conflicting input is rejected. 2. Reserve an attempt and capacity in a short transaction. Persist a launch deadline and s
- **Review** — Excerpt explicitly establishes that retries create new attempts without erasing prior ones and return the job to `queued`; transfer directly applies this to preserve a complete attempt ledger keyed by iteration/attempt, enabling history traversal while maintaining parent run context—a specific, non-generic advancement.

## Context 3

How should an operator inspect what happened during one iteration of a long-running job without losing the context of the overall run? A run can contain repeated loops and multiple attempts at one step. Operators need both readable outcomes and the original inputs, outputs and errors when diagnosing a failed attempt.

### ordinary

20 passages. First three in returned order.

1. **QC/qc/specs/small-runs-and-live-results.md** · 1059 · fullText

    histories and evaluation caches are not carried forward. A successful stage with a durable v2 checkpoint retires superseded v2 checkpoints in the same owned run, unless another active job depends on them. The latest checkpoint remains available for resuming the first unsuccessful stage. Earlier-stage restarts whose checkpoints have expired require recomputation from an available boundary. Legacy runs/checkpoints are not swept. New executions no longer publish per-minute perturbation recovery deltas. A failed perturbation stage may therefore need to recompute evaluations; summaries and one selected detailed history are the long-term evidence, not an archive of every intermediate evaluation. Engine-local raw files exist while computations/report generation need them, then normal workspace cleanup removes them. Completed workspaces retained after publication errors remain an operator recovery exception.

2. **QC/qc/specs/engine-publication-recovery.md** · 869 · fullText

    panded-size and file-count bounds, and path traversal/symlink rejection. Limit errors expose actual byte/file counts and configured limits in the run error, without exposing storage paths or credentials. After engine completion, QC saves checkpoint, result and evidence artifacts before indexing queryable UI collections. Artifacts remain tenant/owner/attempt scoped and the job is only successful after the complete publication path succeeds. A failed publication cannot promote a candidate or expose partial results as successful evidence. Set `QC_ENGINE_WORKSPACE_DIR` to an absolute persistent worker-local storage directory. Successful workspaces are removed. Completed workspaces are retained if publication raises, including errors before any artifact upload; the operator log records the attempt and path. If unset, the OS temporary directory is used and OS cleanup/reboot may remove the files. Abruptly terminated workers may also leave workspaces behind. Operators must account for disk c

3. **NeuralSignalResearcher/README.md** · 1465 · fullText

    is enabled. --- ## trading_researcher Plugin The `trading_researcher` plugin generates `FeatureSetBase` subclasses and runs TradingResearcher automation through isolated subprocess tasks. It supports both synchronous adapter methods and the async job-node flow used by the `trading_researcher` profile. The current TradingResearcher integration adds several safety and compatibility layers: - generated feature sets are wrapped so common real scan-shape variants still work when code assumes `outputs[0][layer_id]` - empty feature outputs fail loudly instead of silently producing target-only CSVs - balanced dataset pulls are supported through profile config - long-running Mongo scan iteration uses `no_cursor_timeout=True` to reduce `CursorNotFound` failures during dataset builds - model tasks run from the dataset directory so TradingResearcher's current `file_out` handling resolves the real CSV correctly The async TradingResearcher task chain is: ```text submit_experiment_jobs -> pl

### local

Search angles: task — inspect single iteration of long‑running job · mechanism — event‑driven logging and replay in workflow engines · alternative — state‑snapshot debugging vs. real‑time monitoring. The literal brief also enters retrieval.

**1. NeuralSignalResearcher/docs/platform-integration.md** · NeuralSignalResearcher · passage 1540 · outside ordinary results

- **Observation** — The platform exposes a durable status endpoint that returns stage, timestamps, final result, and sanitized error, and it advises polling only when needed.
- **Transfer** — Expose a lightweight, idempotent status API for each iteration that returns the original inputs, outputs, and error payloads, and let operators poll it only when they need to inspect a specific attempt.
- **Limit** — The API in S4 is designed for a single request‑response cycle; it does not provide a history of all attempts or a way to drill down into nested loops, so operators would still need a separate mechanism to navigate the hierarchy.
- **Action** — Design a hierarchical status endpoint (e.g., `/runs/{runId}/iterations/{iterId}/attempts/{attemptId}`) that returns the full context and add a UI component that lets users click through the tree of attempts.
- **Cited excerpt** — estId}` returns the durable status, stage, timestamps, final result, and sanitized error. Poll only while needed; ordinary chat can simply await the initial POST. Progress reports real stages, not fabricated percentages. - `POST /v1/requests/{requestId}/stop` fences publication immediately. The running request notices the persisted stop and cancels its async work. Already-completed results remain completed; stop cannot turn success into cancellation. - Completion is conditional on an act
- **Review** — The excerpt explicitly mentions a durable status endpoint that returns stage, timestamps, final result, and sanitized error, which directly supports the observation that such an endpoint exists.

### openai

Search angles: task — operator inspection of job iteration context · mechanism — debugging iterative processes in software engineering · alternative — contrasting log aggregation versus step-level tracing. The literal brief also enters retrieval.

**1. QC/qc/specs/executor-architecture.md** · QC/qc · passage 898 · outside first three ordinary records

- **Observation** — The ExecutionBackend interface provides an inspect(ref: ExecutionRef) method to retrieve the status of a specific execution attempt, and AttemptSpec includes a stable attempt ID.
- **Transfer** — By using a stable attempt ID and an inspect method, operators can directly query the status and details of any specific attempt within a long-running job, preserving context across repeated loops and retries.
- **Limit** — This approach assumes that the inspect method returns sufficiently detailed information (inputs, outputs, errors) for diagnosis; if it only returns status, further mechanisms are needed.
- **Action** — Ensure the inspect method for execution attempts returns comprehensive diagnostic data (inputs, outputs, errors) and document how operators can use attempt IDs to retrieve context for any iteration.
- **Cited excerpt** — **Handler:** implements a registered job type such as `dataset.ingest` or `backtest.run`. It receives validated input and a job context, without knowledge of the execution backend. The backend contract is deliberately small: ```python class ExecutionBackend(Protocol): def launch(self, attempt: AttemptSpec) -> ExecutionRef: ... def inspect(self, ref: ExecutionRef) -> ExecutionStatus: ... def cancel(self, ref: ExecutionRef) -> None: ... ``` `AttemptSpec` includes a stable attempt ID
- **Review** — The excerpt establishes that each execution attempt has a stable ID and can be inspected via the inspect method, supporting targeted diagnosis of specific iterations without losing overall context.

### anthropic

Search angles: task — inspect single iteration long-running job · mechanism — distributed transaction rollback checkpoint recovery · alternative — real-time streaming logs versus batch event replay. The literal brief also enters retrieval.

**1. QC/qc/specs/execution-workflows.md** · QC/qc · passage 893 · outside first three ordinary records

- **Observation** — Every orchestrator stage and child evaluation logs starting, completion and failure with elapsed time. Regime classification reports measured timestamp progress, alongside existing backtest and evaluation-batch progress.
- **Transfer** — Instrument each loop iteration and step attempt with structured entry/exit logging that records elapsed time and measured progress. This creates a queryable timeline separating transient states from durable outcomes.
- **Limit** — Logging presence does not guarantee operators know how to filter by run/job/attempt identity or correlate logs across stages; schema and query capability matter as much as the logs themselves.
- **Action** — Define a log schema keyed by (run_id, job_id, attempt_id, stage_name) that operators can query to surface all entries for one iteration; test that filtering on these keys in a failed run returns both pre-failure progress and the terminal error without requiring full run replay.
- **Cited excerpt** — that never uploaded partial checkpoints. An engine upgrade requires a newly pinned run; existing immutable releases are not silently replaced. Every orchestrator stage and child evaluation logs starting, completion and failure with elapsed time. Regime classification reports measured timestamp progress, alongside existing backtest and evaluation-batch progress. Native stack dumping is currently disabled as described above. Enable operator debug logs with `QC_LOG_LEVEL=DEBUG` and an absolute
- **Review** — Establishes structured logging of stage entry/exit with elapsed time and progress; action explicitly operationalizes filtering by (run_id, job_id, attempt_id, stage_name) to surface iteration-level context without full replay.

**2. QC/qc/specs/research-storage-budgets.md** · QC/qc · passage 992 · outside ordinary results

- **Observation** — Report artifacts use a restricted name/type allowlist (summaries, report documents, plots, sampled tables, and provenance) and database artifacts are limited to 8 MiB per file and 64 MiB/256 files per attempt, including incomplete uploads.
- **Transfer** — Capture and store attempt-level provenance (original inputs, outputs, errors) as first-class artifacts under explicit size budgets. This makes attempt context retrievable without re-executing or scanning the full run history.
- **Limit** — Size limits prevent storing raw, unsampled data; operators still need sampling strategy and schema to know what subset of inputs/outputs is available for inspection.
- **Action** — Create an attempt-level provenance artifact (JSON or structured table) that records inputs, final outputs, and error details within the per-attempt budget; verify operators can fetch and view this for a failed attempt by run/job/attempt ID without loading the entire run.
- **Cited excerpt** — per attempt, 64 KiB per row, 200 columns, and 200 characters per column name. Sampling is labeled. - Report artifacts use a restricted name/type allowlist: summaries, report documents, plots, sampled tables, and provenance. Archives, raw CSV histories and JSONL indexes are excluded. Selected example report pages/plots remain available. - Database artifacts are limited to 8 MiB per file and 64 MiB/256 files per attempt, including incomplete uploads. Chunk bytes are accounted for in the sa
- **Review** — Establishes attempt-level provenance artifact storage (inputs, outputs, errors) with explicit size budgets; action translates this into retrieving full attempt diagnostics by ID without loading entire run history.

Full requests, responses, candidate IDs, source reopens and timings: [ordinary](../final/ordinary.json) · [local](../final/local.json) · [openai](../final/openai.json) · [anthropic](../final/anthropic.json)
