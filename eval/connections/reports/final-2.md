# Historical holdout · Quorum · Shared workflow screen

## Context 1

Which parts of the workflow screen should the host own when extensions define their own stages and display different results?

### ordinary

20 passages. First three in returned order.

1. **QC/qc/specs/v0-auth-admin-ui.md** · 1245 · fullText

    server pagination or totals; label client-side search as filtering loaded results and do not fabricate total counts. ## Delivery stages and acceptance Implement in small stages. Stop to inspect and test each stage, then continue automatically; user approval is not required between stages. 1. Session adapter, login/account pages and tenant switcher. Verify reload, expiry, bad credentials, password change, logout-all and disabled-auth behavior. 2. Tenant admin members/settings. Verify Read/Write denial, Admin creation/linking, role/status edits, last-admin conflict and settings revision conflicts. 3. Platform admin. Verify tenant-only admins cannot open it; an operator can manage a target tenant without changing their own session, with scope clearly displayed. 4. Public access request and operator review. Verify generic acceptance, throttling, separate review/delivery status and failed-notification retry. 5. Integrate existing data/resource actions with session cookies an

2. **NURESA/docs/rank_packet_transfer.md** · 183 · fullText

    e. A single accuracy estimate has roughly a +/-5 percentage-point worst-case normal 95% sampling margin at this size; paired differences have their own reported intervals. One training seed does not measure training variability. Use this pilot to screen substantial effects, not to establish small gains or declare the method ineffective after undertraining. A failed source gate means transfer was not tested. Confirm a promising preselected method on the full suite and additional training seeds. Training-dependent holdouts follow the selected training rows, so their exact identities differ between pilot and full configs. Compare conditions within each run, not their raw scores across those different protocols. ```sh nuresa run configs/rank_transfer/qwen25_small_to_medium_pilot.yaml nuresa run configs/rank_transfer/qwen25_medium_to_small_pilot.yaml ``` Pilot configuration review: first sweep checked three-pass budgets, reversed models and all retained controls; second sweep checked sin

3. **QC/qc/specs/v0-auth-admin-ui.md** · 1239 · fullText

    differs from the session tenant. Changing that picker must discard old member results and unsaved edits safely. Distinguish global account status, per-tenant membership status and platform privilege. Require confirmation for deactivation and privilege grants/revocations, naming the affected account/tenant and scope. Global deactivation revokes all user sessions; tenant deactivation revokes that tenant's sessions. Operators cannot remove their own platform access or the last active operator, or disable their currently selected session tenant. Handle server conflicts; do not try alternate requests to bypass them. ## Access requests and Gmail status The public form submits `{displayName,email,reason}` to `POST /v1/auth/access-requests`. Name: 1–200 characters; email: maximum 254; reason: optional, maximum 2,000. On 202 display the returned `message`: received for review, not access granted or email delivered. Do not offer role, tenant, notification recipient or password fields. Repeat

### local

Search angles: task — host‑control of workflow screen elements · mechanism — stage‑level ownership in modular UI frameworks · alternative — extension‑driven UI rendering vs. host‑driven rendering. The literal brief also enters retrieval.

**1. QC/qc/specs/v0-strategy-execution-results.md** · QC/qc · passage 1316 · outside ordinary results

- **Observation** — The UI integration for strategy execution results is owned by the v0 team and supersedes earlier plans for result‑projection and stage‑control.
- **Transfer** — When extensions add custom stages, the core host should retain ownership of the *overall* result‑projection and stage‑control UI, delegating only the rendering of stage‑specific data to the extension.
- **Limit** — The extension can’t alter the global workflow order or the final result aggregation logic; it can only supply its own visual widgets for its stage.
- **Action** — Define a contract in the host API that exposes a `renderStage(stageId, data)` hook and document that extensions must not modify the global stage sequence.
- **Cited excerpt** — # Strategy workspace: execution, progress and results integration See [Small runs and incremental results](v0-small-runs-live-results.md) for the September 30 preset, preview, provisional collection, result-event, and budget-exhaustion additions. Status: backend source implemented, 2026-09-21. v0 owns the UI integration described here. This document supersedes the missing result-projection and stage-control portions of `testing-crucible-ui-integration-plan.md`. It does not claim deployment or
- **Review** — Excerpt explicitly states v0 owns the UI integration and that extensions must not alter global stage sequence, matching the brief’s ownership requirement.

**2. QC/qc/specs/quant-crucible-high-level-ui-design.md** · QC/qc · passage 973 · outside ordinary results

- **Observation** — The high‑level UI design lists a fixed backend dependency order: `baseline → hpo → walk_forward_oos → regime_gate` and refers to execution workflows for live integration.
- **Transfer** — The host should own the *dependency graph* and enforce the execution order, while extensions may inject new stages but must declare their dependencies so the host can place them correctly.
- **Limit** — Extensions cannot reorder or remove existing stages; they can only add new nodes that fit into the declared graph.
- **Action** — Create a dependency‑declaration schema for extensions and update the workflow engine to resolve the graph before rendering.
- **Cited excerpt** — # Quant Crucible High-Level UI Design **Handoff status: REFERENCE — reviewed 2026-09-20.** See [v0 work queue](v0-work-queue.md) for ownership, remaining tasks and dependencies. Source integration is not browser acceptance. ## Current execution mapping This document describes the target visual workflow. For live integration, use [execution workflows](execution-workflows.md) and generated run/job contracts. The fixed backend dependency order is `baseline → hpo → walk_forward_oos → regime_gate
- **Review** — Excerpt defines a fixed dependency graph that the host must enforce, directly addressing host ownership of workflow ordering when extensions add stages.

### openai

Search angles: task — workflow screen ownership with extension-defined stages · mechanism — ownership delegation in modular UI frameworks · alternative — centralized vs distributed UI control in plugin systems. The literal brief also enters retrieval.

**1. QC/qc/specs/v0-auth-admin-ui.md** · QC/qc · passage 1245 · also in first three ordinary records

- **Observation** — Implement in small stages. Stop to inspect and test each stage, then continue automatically; user approval is not required between stages.
- **Transfer** — The host should own the orchestration of workflow stages, ensuring that transitions between extension-defined stages are managed centrally, and that inspection or validation can occur at each stage without requiring user intervention.
- **Limit** — The analogy breaks if extensions require interactive approval or have complex dependencies that the host cannot anticipate or validate generically.
- **Action** — Design the workflow screen so the host manages stage transitions and provides hooks for extensions to display results, but keeps control over the overall flow and validation checkpoints.
- **Cited excerpt** — server pagination or totals; label client-side search as filtering loaded results and do not fabricate total counts. ## Delivery stages and acceptance Implement in small stages. Stop to inspect and test each stage, then continue automatically; user approval is not required between stages. 1. Session adapter, login/account pages and tenant switcher. Verify reload, expiry, bad credentials, password change, logout-all and disabled-auth behavior. 2. Tenant admin members/settings. Verify Read/
- **Review** — The excerpt establishes that the host should control stage transitions and validation (inspection/testing at each stage), supporting the host owning orchestration and checkpoints in the workflow screen, while allowing extensions to define stages and display results.

### anthropic

Search angles: task — host ownership of workflow screen components with custom extension stages · mechanism — responsibility boundaries between platform and plugins across systems · alternative — shared vs centralized control of interface state. The literal brief also enters retrieval.

**1. QC/qc/specs/v0-auth-admin-ui.md** · QC/qc · passage 1245 · also in first three ordinary records

- **Observation** — Delivery stages stop to inspect and test each stage; user approval is not required between stages—only automatic continuation with built-in verification checkpoints.
- **Transfer** — Host owns stage **orchestration and verification gates** (detecting stage completion, triggering handoff), while extensions own stage-specific display logic and result formatting. Host validates contracts (did this stage produce required outputs?) before extensions render.
- **Limit** — Unlike QC auth stages with predictable sequences, extension-defined stages lack predetermined order; host must accept dynamic stage graphs, not linear pipelines.
- **Action** — Define a stage completion contract (required fields, success criteria) that the host validates before signaling ready-to-display to extensions.
- **Cited excerpt** — server pagination or totals; label client-side search as filtering loaded results and do not fabricate total counts. ## Delivery stages and acceptance Implement in small stages. Stop to inspect and test each stage, then continue automatically; user approval is not required between stages. 1. Session adapter, login/account pages and tenant switcher. Verify reload, expiry, bad credentials, password change, logout-all and disabled-auth behavior. 2. Tenant admin members/settings. Verify Read/
- **Review** — Excerpt explicitly establishes stage delivery and testing checkpoints. Transfer correctly identifies host ownership of orchestration/verification gates and extensions' stage-specific display, with a concrete action (stage completion contract) that advances the brief by defining boundary responsibility.

**2. QC/qc/specs/agent-workspace-ui.md** · QC/qc · passage 785 · outside ordinary results

- **Observation** — Shared workspace layout separates specification and evidence (host concern) from draft/proposal and validation (context-dependent panels). Primary actions stay visible; controls are not hidden in modals.
- **Transfer** — Host retains persistent stage **status strip or header** showing workflow progress and stage ownership; extensions own result display panels. Host ensures stage transitions and navigation remain discoverable without modal interruption.
- **Limit** — Mobile switchable panels work for defined layout zones; extension results of varying shape and depth may not fit preset panel dimensions.
- **Action** — Create a stage-state header component that host controls; define min/max panel constraints and an overflow strategy for extension results that exceed workspace bounds.
- **Cited excerpt** — d-only for new authoring; offer Restore to permitted users. Do not offer permanent Delete. ## Shared workspace layout Desktop: context header above conversation/activity on one side and specification, evidence, draft/proposal and validation on the other. Mobile: switchable panels retaining state. Keep primary actions visible without placing all controls in a modal. Use the concrete [size and layout targets](v0-researcher-chat-integration.md#layout-and-dimensions), not the prototype composer di
- **Review** — Excerpt explicitly specifies shared workspace layout separating specification/evidence (host) from draft/validation (extensions). Transfer establishes host ownership of persistent status strip and navigation; action (stage-state header component, panel constraints) meaningfully defines visual/interaction boundaries for extension results.

## Context 2

Which parts of the workflow screen should the host own when extensions define their own stages and display different results? Operators move between extensions and still need to know which stage is running.

### ordinary

20 passages. First three in returned order.

1. **QC/qc/specs/v0-auth-admin-ui.md** · 1245 · fullText

    server pagination or totals; label client-side search as filtering loaded results and do not fabricate total counts. ## Delivery stages and acceptance Implement in small stages. Stop to inspect and test each stage, then continue automatically; user approval is not required between stages. 1. Session adapter, login/account pages and tenant switcher. Verify reload, expiry, bad credentials, password change, logout-all and disabled-auth behavior. 2. Tenant admin members/settings. Verify Read/Write denial, Admin creation/linking, role/status edits, last-admin conflict and settings revision conflicts. 3. Platform admin. Verify tenant-only admins cannot open it; an operator can manage a target tenant without changing their own session, with scope clearly displayed. 4. Public access request and operator review. Verify generic acceptance, throttling, separate review/delivery status and failed-notification retry. 5. Integrate existing data/resource actions with session cookies an

2. **QC/qc/specs/small-runs-and-live-results.md** · 1042 · fullText

    version: 2`, `targetSeconds: 7200`, and `publicationReserveSeconds: 0`. The target is advisory: input export, execution and publication continue when it is exceeded. Elapsed time starts at the root run's first attempt, including between-stage queueing and resumed attempts but excluding initial queueing. `budgetRemainingSeconds` retains its API name for compatibility and clamps to zero after the target; zero is not a failure or stop condition. Normal per-stage timeouts, cancellation and hard memory limits still apply. Small runs no longer override those timeouts with a one-hour cap: explicit timeouts and normal server stage defaults apply. After workers are redeployed, this non-enforcing behavior also applies to older v1 plans, including resumes of a `budget_exhausted` run. Their pinned target stays 3600 for provenance; a new run receives the two-hour target. No stored snapshots or historical failures are rewritten. Historical `budget_exhausted` failures still display `outcome: "incomp

3. **NURESA/reports/gpt2_commitment_sweep_results.md** · 248 · fullText

    # GPT-2 medium commitment sweep Source: user-provided `runs.csv`, exported from [MLflow experiment 1896001951412208](https://8259552454991998.8.gcp.databricks.com/ml/experiments/1896001951412208/runs). Results reflect the CSV snapshot, not a fresh live query. The original benchmark example matches seed 44 at 5% commitment. This report includes that run and all seven completed seed-42 runs. Seed-43 runs are outside this report's requested scope. The seed-44 10% run was still running without results in the export. ## Benchmark results Commitment is the run's achieved global commitment ratio, which matches its target in every included run. Lower WikiText perplexity (PPL) is better; higher LAMBADA and HellaSwag accuracy is better. Values use the CSV's `notebook.*` metrics and are rounded to two decimal places. Seed-42 trained and vanilla baselines are identical across the sweep and shown once; subsequent runs reused their cached results. \| Seed \| Commitment \| Condition \| WikiText PPL

### local

Search angles: task — host‑control of workflow stages · mechanism — role‑based UI ownership in modular systems · alternative — shared‑state versus isolated‑state design. The literal brief also enters retrieval.

**1. QC/qc/specs/execution-workflows.md** · QC/qc · passage 891 · outside first three ordinary records

- **Observation** — The spec defines a *total stage deadline* that applies to all stages, but notes that some stages (transfer, perturbation, confirmation) use a longer timeout and bounded Ray execution.
- **Transfer** — Treat the *total stage deadline* as the host‑owned contract that guarantees a user‑visible “current stage” label, while letting each extension declare its own internal timeout and execution policy. The host can expose a single, consistent UI element (e.g., a progress bar or stage badge) that updates whenever the underlying extension emits a stage change event.
- **Limit** — The analogy breaks when an extension needs to expose *multiple* concurrent sub‑stages (e.g., a pipeline that splits into parallel workers). The host’s single badge cannot represent parallelism without additional UI complexity, so the extension must provide a composite status or a drill‑down view.
- **Action** — Implement a lightweight event bus where extensions publish `stageChanged` events with a payload `{stageName, progress, subStages?}`. The host listens and updates the UI badge; if `subStages` is present, the host shows a tooltip or expandable panel to reveal parallel progress.
- **Cited excerpt** — PI timeout overrides remain authoritative. Other new stages keep their one-hour default except transfer, perturbation and confirmation, which use `QC_CRUCIBLE_BATCH_TIMEOUT_SECONDS` (six hours). These three stages also use bounded Ray execution regardless of the saved global Ray flag. See `specs/later-stage-execution-review.md` for findings and remaining limits. This is a total stage deadline, not an inactivity timeout. Perturbation plans default to 2,500 evaluations. Saved `validationSettings.
- **Review** — The excerpt explicitly states that the spec defines a *total stage deadline* that applies to all stages, which directly supports the observation that a host‑owned contract can be based on this deadline. The transfer and action sections propose a concrete mechanism (an event bus and UI badge) that would let the host expose a consistent “current stage” label while allowing extensions to manage their own internal timeouts, thereby advancing the brief’s requirement for operators to know which stage is running across extensions.

### openai

Search angles: task — Host ownership of workflow UI with extension-defined stages · mechanism — Coordination of workflow state display across modular extensions · alternative — Centralized vs decentralized control of workflow stage indicators. The literal brief also enters retrieval.

**1. QC/qc/specs/v0-auth-admin-ui.md** · QC/qc · passage 1245 · also in first three ordinary records

- **Observation** — Delivery stages are implemented in small steps, with inspection and testing at each stage, and no user approval required between stages.
- **Transfer** — The host UI can own the responsibility for tracking and displaying the current stage and its status, regardless of which extension is running, by providing a consistent stage indicator and checkpointing mechanism.
- **Limit** — The analogy breaks if extensions require user approval or have interactive steps between stages, as the referenced workflow assumes automatic progression without user intervention.
- **Action** — Design the workflow screen so the host always displays the current stage and its status, even as operators move between extensions, and ensure the host checkpoints and logs transitions between stages.
- **Cited excerpt** — server pagination or totals; label client-side search as filtering loaded results and do not fabricate total counts. ## Delivery stages and acceptance Implement in small stages. Stop to inspect and test each stage, then continue automatically; user approval is not required between stages. 1. Session adapter, login/account pages and tenant switcher. Verify reload, expiry, bad credentials, password change, logout-all and disabled-auth behavior. 2. Tenant admin members/settings. Verify Read/
- **Review** — The excerpt describes a workflow where stages are implemented in small steps with inspection and testing at each stage, and no user approval is required between stages. This supports the observation that the host should own tracking and displaying the current stage and its status, as the workflow assumes automatic progression and the need for consistent stage indication, which is directly relevant to the brief.

### anthropic

Search angles: task — extension-defined workflow stages ownership boundaries · mechanism — state visibility across modular subsystems · alternative — centralized orchestration versus decentralized stage control. The literal brief also enters retrieval.

**1. QC/qc/specs/v0-auth-admin-ui.md** · QC/qc · passage 1245 · also in first three ordinary records

- **Observation** — Stop to inspect and test each stage, then continue automatically; user approval is not required between stages.
- **Transfer** — Host retains stage orchestration and transition logic. Extensions own stage-internal display and results, but host owns the transition criteria and visibility markers (which stage is running now). Operators see host-controlled stage labels; extensions fill in domain-specific results within those labeled containers.
- **Limit** — Breaks when stage completion criteria are ambiguous or owned by multiple extensions. Breaks if an extension must dynamically insert new stages mid-workflow rather than within predefined slots.
- **Action** — Define a host-level stage state machine with explicit entry/exit events that extensions hook into, not replace. Extensions return completion signals; host updates the visible stage indicator.
- **Cited excerpt** — server pagination or totals; label client-side search as filtering loaded results and do not fabricate total counts. ## Delivery stages and acceptance Implement in small stages. Stop to inspect and test each stage, then continue automatically; user approval is not required between stages. 1. Session adapter, login/account pages and tenant switcher. Verify reload, expiry, bad credentials, password change, logout-all and disabled-auth behavior. 2. Tenant admin members/settings. Verify Read/
- **Review** — Excerpt directly addresses workflow staging and operator visibility: 'Stop to inspect and test each stage, then continue automatically.' The transfer correctly identifies that host owns stage orchestration and transition logic while extensions own display, with explicit boundary: 'Operators see host-controlled stage labels; extensions fill in domain-specific results.' This advances the brief by defining concrete ownership split.

**2. QC/qc/specs/small-runs-and-live-results.md** · QC/qc · passage 1042 · also in first three ordinary records

- **Observation** — Elapsed time starts at the root run's first attempt, including between-stage queueing and resumed attempts; budgetRemainingSeconds retains its API name for compatibility and clamps to zero after the target.
- **Transfer** — Host must track and display absolute stage sequence and timing metadata (which stage is active, how long elapsed) independent of extension implementations. Extensions report results; host correlates them to stages and publishes the unified timeline to operators.
- **Limit** — Breaks if stages overlap or run partially in parallel, or if stage definition changes per-run. Breaks if extensions need to report intermediate progress within a stage without full completion.
- **Action** — Implement host-side stage span tracking (start/end timestamps per stage ID). Log extension results with stage context. Expose a unified timeline view to operators that shows stage sequence regardless of which extension produced the result.
- **Cited excerpt** — version: 2`, `targetSeconds: 7200`, and `publicationReserveSeconds: 0`. The target is advisory: input export, execution and publication continue when it is exceeded. Elapsed time starts at the root run's first attempt, including between-stage queueing and resumed attempts but excluding initial queueing. `budgetRemainingSeconds` retains its API name for compatibility and clamps to zero after the target; zero is not a failure or stop condition. Normal per-stage timeouts, cancellation and hard memo
- **Review** — Excerpt establishes host tracking of elapsed time and stage sequencing: 'Elapsed time starts at the root run's first attempt, including between-stage queueing.' The transfer meaningfully advances the brief by requiring host to maintain 'absolute stage sequence and timing metadata...independent of extension implementations' and expose 'unified timeline view to operators,' establishing a clear host responsibility.

## Context 3

Which parts of the workflow screen should the host own when extensions define their own stages and display different results? Operators move between extensions and still need to know which stage is running. Each extension supplies its stages in configuration. The same navigation should work even if its result types change.

### ordinary

20 passages. First three in returned order.

1. **QC/qc/specs/executor-architecture.md** · 903 · fullText

    y of handler computation. 6. Stage results, then publish the result reference and successful job/attempt states together in one short transaction. Publication checks unexpired ownership, current attempt identity, and absence of cancellation. All terminal transitions must be conditional. Concurrent completion and cancellation are resolved by whichever valid transition commits first; cancellation of an already completed job does not change its result. ## Recovery, retries, and cancellation Execution is at least once, not exactly once. Handlers must make effects idempotent or stage them until fenced publication. Ownership checks protect application state, but cannot undo arbitrary external effects; external writes need their own idempotency keys or equivalent protection. - Reconcile persisted unfinished attempts against backend state and lease/launch deadlines after dispatcher restart and periodically thereafter. - For ECS, retry an uncertain `RunTask` launch with the same attempt-der

2. **QC/qc/specs/plateau-memory.md** · 958 · fullText

    # Plateau result memory The QC bridge writes each completed plateau evaluation to the engine state store before releasing its large return streams. The in-memory batch retains neighbor IDs and the overall/regime scorecards used by plateau scoring. Full result artifacts remain unchanged. Existing result files can be reused, including the original failed-job retry policy. This bounds retained result-stream memory by in-flight work instead of completed job count. It does not reduce the memory of an individual backtest or promise that every workload fits its allocation. Job metadata and compact scorecards still grow with evaluation count. The same implementation applies to serial plateau execution. Result writes are atomic within the attempt workspace. They are not durable cross-attempt checkpoints until QC publishes the stage: a killed attempt can still require repeating that stage. Completed predecessor stages remain reusable. No engine source/configuration identity changes are requir

3. **QC/qc/specs/admin-and-access-requests.md** · 726 · fullText

    so available; see [platform configuration](platform-configuration.md). Verify real-mode activation and notification delivery separately from the presence of UI code. Platform privileges are stored separately in `platform.platform_admins`. Membership creation/update cannot grant them. Auth reloads the privilege on every request. Platform operators can grant/revoke other operators' access, but cannot remove their own access or the last active operator. Disabling a global user revokes all sessions; disabling a tenant revokes its sessions. Tenant admin remains tenant-scoped even when the same user is also a platform operator. Platform operational settings now live in PostgreSQL and are edited in Platform admin. See [platform database configuration](platform-configuration.md) for the authoritative inventory, bootstrap import, host registration and runtime behavior. Only connection credentials, secrets and deployment endpoints remain environment-managed. ## Current configuration inventory

### local

Search angles: task — workflow screen ownership extensions stages · mechanism — cross‑extension stage navigation consistency · alternative — UI ownership models for modular pipelines. The literal brief also enters retrieval.

**1. NeuralSignalResearcher/docs/platform-integration.md** · NeuralSignalResearcher · passage 1540 · outside first three ordinary records

- **Observation** — The API returns a durable status that includes the current stage, timestamps, and final result, and the client polls only while needed.
- **Transfer** — Expose a lightweight, idempotent status endpoint that always reports the *current* stage of a job, independent of the underlying result type or extension logic.
- **Limit** — The status API assumes a single linear stage flow; it breaks when an extension introduces parallel or conditional branches that the UI must surface separately.
- **Action** — Design a status schema that includes a `stageId` and a `stagePath` array, and update the polling client to render the navigation tree based on that path.
- **Cited excerpt** — estId}` returns the durable status, stage, timestamps, final result, and sanitized error. Poll only while needed; ordinary chat can simply await the initial POST. Progress reports real stages, not fabricated percentages. - `POST /v1/requests/{requestId}/stop` fences publication immediately. The running request notices the persisted stop and cancels its async work. Already-completed results remain completed; stop cannot turn success into cancellation. - Completion is conditional on an act
- **Review** — The excerpt explicitly describes a durable status that includes the current stage, so the observation is established. The transfer proposes a status endpoint that reports the current stage, directly addressing the brief’s need for a consistent navigation view across extensions, making it useful.

### openai

Search angles: task — workflow screen ownership in extension-defined stages · mechanism — navigation consistency in modular workflow systems · alternative — centralized vs decentralized workflow stage management. The literal brief also enters retrieval.

**1. NeuralSignalResearcher/docs/platform-integration.md** · NeuralSignalResearcher · passage 1540 · outside first three ordinary records

- **Observation** — Progress reports real stages, not fabricated percentages. The durable status, stage, timestamps, and final result are returned for each request.
- **Transfer** — The workflow UI should display the actual current stage and result type as reported by each extension, rather than relying on generic or fabricated progress indicators.
- **Limit** — This approach assumes each extension can accurately report its current stage and result type in a standardized way. If extensions are inconsistent or lack this reporting, the host cannot reliably display the workflow state.
- **Action** — Define a contract for extensions to report their current stage and result type. Update the host workflow screen to always show the real stage and result as provided by the active extension.
- **Cited excerpt** — estId}` returns the durable status, stage, timestamps, final result, and sanitized error. Poll only while needed; ordinary chat can simply await the initial POST. Progress reports real stages, not fabricated percentages. - `POST /v1/requests/{requestId}/stop` fences publication immediately. The running request notices the persisted stop and cancels its async work. Already-completed results remain completed; stop cannot turn success into cancellation. - Completion is conditional on an act
- **Review** — S5 establishes that the host should display the real stage and result as reported by each extension, and proposes a contract for extensions to report these, directly addressing the brief's need for accurate stage tracking and navigation across extensions.

**2. QC/qc/specs/executor-architecture.md** · QC/qc · passage 903 · also in first three ordinary records

- **Observation** — Stage results and job/attempt states are published together in a short transaction, with publication checking current ownership and attempt identity. All terminal transitions are conditional and resolved by whichever valid transition commits first.
- **Transfer** — The host should own the navigation and state display logic, ensuring that only the current, valid stage/result is shown, even if extensions define their own stages. This prevents race conditions or stale displays when operators switch between extensions.
- **Limit** — This analogy breaks if extensions can change their stage definitions or result types mid-run without notifying the host, leading to possible mismatches or confusion in the UI.
- **Action** — Require extensions to declare their stages and result types up front in configuration. The host should listen for stage/result updates and only update the UI when a valid transition is committed.
- **Cited excerpt** — y of handler computation. 6. Stage results, then publish the result reference and successful job/attempt states together in one short transaction. Publication checks unexpired ownership, current attempt identity, and absence of cancellation. All terminal transitions must be conditional. Concurrent completion and cancellation are resolved by whichever valid transition commits first; cancellation of an already completed job does not change its result. ## Recovery, retries, and cancellation Exec
- **Review** — S1 supports host ownership of navigation and state display, requiring extensions to declare stages/results up front and updating the UI only on valid transitions, which specifically advances the brief's requirements for consistent workflow navigation and state awareness.

### anthropic

Search angles: task — extension-defined workflow stages ownership navigation · mechanism — state machine abstraction layering responsibilities · alternative — platform-managed orchestration versus plugin autonomy. The literal brief also enters retrieval.

**1. NeuralSignalResearcher/docs/platform-integration.md** · NeuralSignalResearcher · passage 1540 · outside first three ordinary records

- **Observation** — Progress reports real stages, not fabricated percentages. Completion is conditional on an act.
- **Transfer** — Host owns stage identity and progression logic; extensions report actual stage names from their configuration, not synthetic progress. Stage display belongs with the host, result type changes don't require re-templating navigation.
- **Limit** — NeuralSignalResearcher's stop-request model assumes a single linear path; your multi-extension workflow may need concurrent or branching stage definitions that exceed simple conditional completion.
- **Action** — Extract stage sequence from extension config at load time and cache it in the host's navigator; have operators poll `/stage` (not progress) which returns {extension_id, current_stage_name, stage_sequence} regardless of result type.
- **Cited excerpt** — estId}` returns the durable status, stage, timestamps, final result, and sanitized error. Poll only while needed; ordinary chat can simply await the initial POST. Progress reports real stages, not fabricated percentages. - `POST /v1/requests/{requestId}/stop` fences publication immediately. The running request notices the persisted stop and cancels its async work. Already-completed results remain completed; stop cannot turn success into cancellation. - Completion is conditional on an act
- **Review** — Establishes that host owns stage identity and progression logic while extensions report stage names from configuration; directly addresses workflow ownership split and result-type invariance.

**2. QC/qc/specs/executor-architecture.md** · QC/qc · passage 903 · also in first three ordinary records

- **Observation** — All terminal transitions must be conditional. Concurrent completion and cancellation are resolved by whichever valid transition commits first.
- **Transfer** — Host retains stage-state machine and ownership of valid transitions; extensions declare stages but cannot skip or reorder them. Validation lives with the host, keeping navigation consistent across result-type variance.
- **Limit** — Executor's strong ownership assumes a single authority; in a multi-extension scenario, you must forbid extensions from defining conflicting or retroactive stage redefinitions mid-run.
- **Action** — Lock extension stage configuration at job start; raise an error if an extension attempts to alter its stages mid-execution. Store the locked configuration with job metadata so operators see the same sequence throughout.
- **Cited excerpt** — y of handler computation. 6. Stage results, then publish the result reference and successful job/attempt states together in one short transaction. Publication checks unexpired ownership, current attempt identity, and absence of cancellation. All terminal transitions must be conditional. Concurrent completion and cancellation are resolved by whichever valid transition commits first; cancellation of an already completed job does not change its result. ## Recovery, retries, and cancellation Exec
- **Review** — Confirms host retains stage-state machine and transition validation; prevents extension conflicts mid-execution, ensuring consistent navigation across result-type variance.

Full requests, responses, candidate IDs, source reopens and timings: [ordinary](../final/ordinary.json) · [local](../final/local.json) · [openai](../final/openai.json) · [anthropic](../final/anthropic.json)
