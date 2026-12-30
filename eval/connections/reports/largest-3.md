# Largest saved ingest · Researcher · Iteration drill-down

## Context 1

How should an operator inspect what happened during one iteration of a long-running job without losing the context of the overall run?

### ordinary

20 passages. First three in returned order.

1. **Modular Memory for Continual Learning Agents.pdf** · 12746 · semantic, hindsight

    hanges. 6. Alternative Views Infinite Context & Long Context + RAG. An alternative view might argue that extending context windows to in- clude past information is sufficient, either by architectural advances or retrieval-augmented generation (RAG) (Lewis et al., 2020). While the conceptual ease may be appeal- ing, this paradigm faces several limitations. First, process- ing extended contexts remains computationally expensive, with inference costs increasing as context length grows, despite recent advances in long-context architectures (Co- manici et al., 2025). Additionally, long-context reason- ing performance degrades as context grows and can unpre- dictably alter model behavior (Liu et al., 2024; Du et al., 2025; Geng et al., 2025). Additionally, RAG is sensitive to surface-level linguistic variation (Cao et al., 2025) and is susceptible to noise due to its static nature and the absence of mechanisms for selective forgetting. Finally, storage re- quirements are exacerbated in multi

2. **Assess real-time run streaming** · 381 · semantic, hindsight

    I’ll check how runs execute and how the UI receives results so I can assess the difficulty and risks against the current code.

3. **Compare timeline and event map** · 418 · semantic, hindsight

    For example, `deadline:C:7>3` now reads: “Job C finishes at task time 7, after its deadline of 3.” Strategy names are expanded, selection reasons are shown, and missing results or reasons are explicitly identified.

### local

Search angles: task — inspect single iteration of long‑running job · mechanism — step‑by‑step replay in distributed tracing · alternative — snapshotting versus live monitoring. The literal brief also enters retrieval.

**1. NURESA_Transformer_Experiment_v3_15.ipynb** · Unassigned · passage 8288 · outside ordinary results

- **Observation** — Checkpoints after each task are stored so a crash‑recovery can resume from the last successful iteration.
- **Transfer** — Persist a lightweight snapshot of the job state after every iteration; this lets you replay or inspect that iteration without re‑running the whole job.
- **Limit** — The snapshot may not capture transient in‑memory diagnostics (e.g., GPU memory usage) that only exist during execution.
- **Action** — Add a post‑iteration hook that writes a JSON log of key metrics (time, loss, resource usage) to a shared directory, and expose a CLI to load and display a chosen iteration’s log.
- **Cited excerpt** — ## Cell 11: Sequential fine-tuning loop Checkpoints after each task for crash recovery.
- **Review** — The excerpt explicitly mentions checkpoints after each task, and the transfer/action describe persisting a snapshot and logging metrics per iteration, directly addressing the brief.

**2. Diagnose NURESA experiment failure** · E:\Programming\NURESA · passage 167 · outside first three ordinary records

- **Observation** — Fetching recent runs and filtering status in Python can avoid re‑executing the entire pipeline.
- **Transfer** — Use a lightweight query layer (e.g., a REST endpoint or a local SQLite DB) to pull only the metadata of the most recent iteration and display it in context of the overall run.
- **Limit** — This approach only gives you high‑level status; it doesn’t let you step through the actual computation graph or see intermediate tensors.
- **Action** — Implement a small HTTP service that exposes the latest iteration’s checkpoint and metrics, and build a web UI that overlays this data on the global run timeline.
- **Cited excerpt** — I can avoid it entirely by fetching recent runs and filtering status in Python.
- **Review** — The excerpt talks about fetching recent runs; the transfer/action propose a lightweight query layer and UI to view the latest iteration, which satisfies the brief.

**3. NURESA_MC_Transfer_CIFAR_MultiLayer_fix(2).ipynb** · Unassigned · passage 3812 · outside first three ordinary records

- **Observation** — The code explicitly iterates over a data loader, runs a forward pass, and then calls a consolidate routine per iteration.
- **Transfer** — Instrument the iteration loop to emit a structured trace (e.g., using Python’s `trace` module or a custom logger) that records entry/exit times, tensor shapes, and any side‑effects, then store this trace alongside the checkpoint.
- **Limit** — Tracing can introduce overhead and may miss asynchronous GPU events unless carefully synchronized.
- **Action** — Wrap the iteration body in a context manager that captures timestamps and tensor metadata, writes them to a per‑iteration log file, and verifies that the log size stays below a configurable threshold.
- **Cited excerpt** — Iteration: consol_iter = iter(task_train_loaders[task_idx]) data, _ = next(consol_iter) c4.eval() with torch.no_grad(): _ = c4(data.to(DEVICE), task_idx) c4.update_M() c4.consolidate() c4_times.append(time.time() - t0) # Cross-task evaluation # Recalibrate BatchNorm for vault mode before evaluating C4 recalibrate_batchnorm(c4, task_train_loaders, list(range(task_idx + 1)), use_vault=True) c1_accs = [eval
- **Review** — The excerpt shows the iteration loop; the transfer/action suggest instrumenting it with a context manager to log timestamps and tensor metadata, enabling inspection of a single iteration without losing overall context.

### openai

Search angles: task — operator inspect single iteration job · mechanism — debugging iteration context software engineering · alternative — compare logging vs checkpointing for job monitoring. The literal brief also enters retrieval.

**1. NURESA_Transformer_Experiment_v3_16.ipynb** · Unassigned · passage 8356 · outside ordinary results

- **Observation** — Checkpoints are saved after each task for crash recovery.
- **Transfer** — Saving checkpoints after each iteration allows inspection of the job's state at specific points without losing the overall context.
- **Limit** — Checkpoints capture state, but may not include all runtime logs or transient information needed for detailed inspection.
- **Action** — Implement or use per-iteration checkpoints to enable inspection of intermediate states during long-running jobs.
- **Cited excerpt** — ## Cell 11: Sequential fine-tuning loop Checkpoints after each task for crash recovery.
- **Review** — The excerpt shows checkpoints are saved after each task, supporting inspection of intermediate states without losing overall context.

**2. Frozen_NURESA_Transformer_v5_FFN_Attention_5.ipynb** · Unassigned · passage 6090 · outside ordinary results

- **Observation** — The code saves detailed logs and metrics (e.g., 'commitment_log', 'loss_nuresa', 'time_nuresa') as part of the checkpointing process.
- **Transfer** — Persisting detailed metrics and logs alongside checkpoints enables both granular inspection of a single iteration and retention of the overall run context.
- **Limit** — If logs are too granular or voluminous, they may be hard to interpret or store efficiently.
- **Action** — Ensure that each checkpoint includes relevant logs and metrics for later inspection of specific iterations.
- **Cited excerpt** — a), 'perplexity_baseline': stringify_keys(self.perplexity_baseline), 'commitment_log': stringify_keys(self.commitment_log), 'loss_nuresa': self.loss_nuresa, 'loss_baseline': self.loss_baseline, 'time_nuresa': self.time_nuresa, 'time_baseline': self.time_baseline, } def save_checkpoint(self, task_idx, path_prefix='nuresa_checkpoint'): fname = f'{path_prefix}_task{task_idx}
- **Review** — The excerpt demonstrates that detailed logs and metrics are saved with each checkpoint, enabling granular inspection of iterations while preserving run context.

### anthropic

Search angles: task — inspect single job iteration context · mechanism — state preservation across function calls · alternative — debugging techniques versus monitoring practices. The literal brief also enters retrieval.

**1. Create MLflow interaction skill** · E:\Programming\NURESA · passage 185 · outside ordinary results

- **Observation** — The system should be able to pull all runs from an experiment, pull artifacts and all other data for specific runs, and analyze runs while preserving access to the broader experiment context.
- **Transfer** — Implement a hierarchical inspection interface where iteration-level detail views (logs, metrics, artifacts for a single job step) remain nested within experiment-level aggregates—do not flatten into a single view. Use artifact retrieval as the bridge between local and global context.
- **Limit** — This describes *what* data to collect, not *how* to present causality or sequencing across iterations; you still need a timeline or dependency graph to show how one iteration's output affected subsequent ones.
- **Action** — Design a two-pane UI: left pane shows job timeline with iteration checkpoints; right pane loads full iteration details (logs, metrics, intermediate artifacts) on selection. Verify this preserves scroll position and filter state when switching iterations.
- **Cited excerpt** — It should be able to pull all the runs from an experiment, pull artifacts and all other data for specific runs, analyze runs as well as upload artifacts to runs or change names, metrics, parameter values
- **Review** — Directly establishes hierarchical nesting of iteration-level detail within experiment-level aggregates, with concrete UI guidance (two-pane layout, artifact bridge) that operationally advances inspection without losing broader run context.

**2. Modular Memory for Continual Learning Agents.pdf** · Unassigned · passage 12746 · also in first three ordinary records

- **Observation** — Extended context windows become computationally expensive as context length grows; retrieval-augmented generation (RAG) is proposed as an alternative to avoid storing and processing all history inline.
- **Transfer** — Rather than loading entire job run history into memory for inspection, use lazy-loaded summaries: store full details in an indexed artifact store, and retrieve only the slice relevant to the iteration under investigation, plus a lightweight summary of prior iterations.
- **Limit** — RAG mitigates cost but introduces retrieval latency and potential information loss—not all prior context is retrieved. For debugging, some operators need certainty that they are seeing *complete* history, not a summary.
- **Action** — Implement a 'details budget' toggle: by default show summaries of prior iterations (iteration ID, outcome status, duration, key metrics); offer a 'load full history' button for deep investigation, with a warning about latency.
- **Cited excerpt** — hanges. 6. Alternative Views Infinite Context & Long Context + RAG. An alternative view might argue that extending context windows to in- clude past information is sufficient, either by architectural advances or retrieval-augmented generation (RAG) (Lewis et al., 2020). While the conceptual ease may be appeal- ing, this paradigm faces several limitations. First, process- ing extended contexts remains computationally expensive, with inference costs increasing as context length grows, despite rece
- **Review** — Establishes cost-latency trade-off in context retrieval and proposes lazy-loaded summaries with full-history fallback—meaningfully bounds inspection scope while preserving access to complete history when needed for debugging.

## Context 2

How should an operator inspect what happened during one iteration of a long-running job without losing the context of the overall run? A run can contain repeated loops and multiple attempts at one step.

### ordinary

20 passages. First three in returned order.

1. **AGI to ASI Google DeepMind.pdf** · 12100 · fullText

    ween how much AI can contribute to said progress, and how much that is offset by requiring increasing amounts of research effort and economic inputs to maintain progress rates in a particular field or domain. In many cases both accelerating and decelerating exponential dynamics are simultaneously at play, with both dynamics “racing against each other”. In such cases the difference between the corresponding growth rates matters greatly in the long run (will the overall acceleration outpace the overall deceleration or vice versa?). This difference is hard to reliably measure during the onset phase, and growth rates may change over time (e.g., decelerating factors may increase with scale, and accelerating dynamics may intensify due to research breakthroughs). This makes it very challenging to produce reliable and accurate forecasts for technological progress, including AI progress itself, particularly recursive improvement loops. To tackle this uncertainty it is essential to entertain a r

2. **Find Qwen GSM8K zero-score run** · 363 · semantic

    \| Runs \| Finding \|

3. **Modular Memory for Continual Learning Agents.pdf** · 12746 · hindsight

    hanges. 6. Alternative Views Infinite Context & Long Context + RAG. An alternative view might argue that extending context windows to in- clude past information is sufficient, either by architectural advances or retrieval-augmented generation (RAG) (Lewis et al., 2020). While the conceptual ease may be appeal- ing, this paradigm faces several limitations. First, process- ing extended contexts remains computationally expensive, with inference costs increasing as context length grows, despite recent advances in long-context architectures (Co- manici et al., 2025). Additionally, long-context reason- ing performance degrades as context grows and can unpre- dictably alter model behavior (Liu et al., 2024; Du et al., 2025; Geng et al., 2025). Additionally, RAG is sensitive to surface-level linguistic variation (Cao et al., 2025) and is susceptible to noise due to its static nature and the absence of mechanisms for selective forgetting. Finally, storage re- quirements are exacerbated in multi

### local

Search angles: task — inspect single iteration of long job · mechanism — step‑by‑step log replay · alternative — snapshot diff comparison. The literal brief also enters retrieval.

**No published connection.** No useful connection found

### openai

Search angles: task — operator inspect iteration in long-running job · mechanism — debugging iterative processes in software engineering · alternative — comparing step-level vs run-level monitoring approaches. The literal brief also enters retrieval.

**No published connection.** No candidate passed evidence and usefulness review

### anthropic

Search angles: task — long-running job iteration inspection context · mechanism — state preservation across nested loops · alternative — debugging breakpoints versus execution logs. The literal brief also enters retrieval.

**1. dream-rsi.pdf** · Unassigned · passage 13153 · outside first three ordinary records

- **Observation** — Rank failures and unexplored frontiers using prefix-derived signals: failure recoverability, prior repair outcomes, remaining depth, and cross-branch comparison
- **Transfer** — Inspect a single iteration by ranking its diagnostic signals—recoverability (can this iteration be re-run?), prior attempt outcomes (what succeeded last time this step ran?), depth remaining (how many retries are left?), and cross-loop patterns (how does this failure compare to the same step in earlier loops?)
- **Limit** — This assumes iteration boundaries are cleanly separable; long-running jobs with entangled state across loops may not support independent recoverability ranking
- **Action** — Build a failure-inspection index that records for each step: recoverability flag, prior outcomes on that step across all prior loops, attempt depth, and anomaly signature. Query it to surface the current iteration's context without full replay
- **Cited excerpt** — g hard-unrecoverable or repeatedly unpromising. 80 2. Rank legal roots and legal branch frontiers using only prefix-derived signals: 81 successful anchor, parent→child gain, complete branch trajectory, actual success 82 versus failure evidence, 83 failure recoverability, prior repair outcomes, remaining depth, and cross-branch 84 comparison. 85 3. Rank actual repairable failures and underexplored frontiers in deterministic 86 queues using trajectory, recoverability, remaining depth, repeated fai
- **Review** — Directly addresses iteration inspection via prefix-derived ranking signals (recoverability, prior outcomes, depth, cross-loop patterns) that surface current iteration context without full replay, maintaining overall run awareness through cross-branch comparison.

## Context 3

How should an operator inspect what happened during one iteration of a long-running job without losing the context of the overall run? A run can contain repeated loops and multiple attempts at one step. Operators need both readable outcomes and the original inputs, outputs and errors when diagnosing a failed attempt.

### ordinary

20 passages. First three in returned order.

1. **dream-rsi.pdf** · 13145 · fullText, hindsight

    Variables enclosed by dollar signs or braces are instantiated by the runtime system before execution. B.1. Exploration Prompt The following prompt is used to guide the discovery agent during online exploration. It requires the agent to inspect the complete available discovery history before proposing a new solution, explicitly reason about both successful and failed attempts, and avoid repeatedly exploiting a locally saturated direction. Listing 1\| Prompt used for online exploration. 1 You must read every historical proposal before proposing or implementing a new solution. 2 3 $direction_guidance 4 5 Variables (‘$node_dir‘, ‘$history_dir‘, ‘$baseline_dir‘, ‘$eval_program‘, ‘$problem_file‘) are filled in by the calling system. ‘$node_dir‘ is your own attempt directory –- exclude it when scanning sibling ‘attempt_*/‘ dirs. 6 7 ## 1. Read the complete history first 8 18

2. **dream-rsi.pdf** · 13146 · fullText, hindsight

    Dream-RSI: Recursive Self-Improvement through Evolving Worlds 9 Before proposing anything, read every ‘proposal.md‘ under sibling ‘attempt_*/‘ dirs, ‘$history_dir ‘, and ‘$baseline_dir‘ in full –- not a sample, not just recent cycles or the current branch. For each, read its matching ‘eval/score.json‘ (and ‘error.txt‘ if it failed). Trust the measured result over what the proposal claims about itself. 10 11 ## 2. Learn from both successes and failures 12 13 For every past attempt, note the mechanism and how it did. For failures, figure out *why*: a flawed core idea, or a good idea let down by a bug, bad parameters, or an implementation slip ? Don’t repeat the former. The latter is worth retrying –- but only once you’ve actually located the bug in the code (not just guessed from the proposal), and only with a specific fix in hand. 14 15 ## 3. Don’t converge into a local optimum 16 17 Look at the shape of what’s been tried. If most attempts cluster around small variations of one mechanis

3. **Neural Turing Machines.pdf** · 13033 · fullText, hindsight

    (0, 1), the memory vectors Mt−1(i) from the previous time-step are modiﬁed as follows: ˜Mt(i) ←− Mt−1(i) [1 −wt(i)et] , (3) where 1 is a row-vector of all 1-s, and the multiplication against the memory location acts point-wise. Therefore, the elements of a memory location are reset to zero only if both the weighting at the location and the erase element are one; if either the weighting or the erase is zero, the memory is left unchanged. When multiple write heads are present, the erasures can be performed in any order, as multiplication is commutative. Each write head also produces a length M add vector at, which is added to the memory after the erase step has been performed: Mt(i) ←− ˜Mt(i) + wt(i) at. (4) Once again, the order in which the adds are performed by multiple heads is irrelevant. The combined erase and add operations of all the write heads produces the ﬁnal content of the memory at time t. Since both erase and add are differentiable, the composite write oper- ation is diff

### local

Search angles: task — inspect single iteration of long‑running job · mechanism — event‑driven logging and replay in workflow engines · alternative — state‑snapshot debugging vs. real‑time monitoring. The literal brief also enters retrieval.

**1. Explain experiment artifacts and records** · E:\Programming\agent_swarm · passage 392 · outside first three ordinary records

- **Observation** — The operator can audit storage by run‑type and identify unnecessary duplication while still preserving replay and UI functionality.
- **Transfer** — Maintain a per‑run, per‑record‑type index that tracks the first occurrence of each artifact and stores only a reference for subsequent duplicates. The UI can dereference these references on demand, keeping the overall run context intact.
- **Limit** — This works when artifacts are immutable and can be safely referenced; it breaks if an artifact is mutated after the first write (e.g., a log file that is appended during the run).
- **Action** — Implement a lightweight deduplication layer in the storage backend that records a hash for each artifact and replaces subsequent writes with a pointer to the original copy. Add a validation step that checks for mutation before dereferencing.
- **Cited excerpt** — Can you audit the storage breakdown by run and record type, identify unnecessary duplication, and propose how to consolidate it without losing replay or UI functionality?
- **Review** — The excerpt explicitly asks for auditing storage by run and record type, which the observation addresses. The transfer proposes a concrete deduplication scheme that preserves replay/UI, directly advancing the brief.

**2. the live console seems to be not very responsive and the layout is weird. Can you fix it and make it more informative and separate the three panes of it** · E:\Programming\NURESA · passage 74 · outside ordinary results

- **Observation** — Live progress bars that rewrite the same line with `\r` can appear frozen until a newline is printed, causing operators to miss intermediate states.
- **Transfer** — Buffer output until a newline or a flush interval, then emit a single consolidated line to the UI. This preserves the real‑time feel while ensuring that each iteration’s output is captured for later replay.
- **Limit** — The buffering strategy loses the ability to show truly real‑time character‑by‑character updates (e.g., a spinner), and it may introduce a slight delay that operators find unacceptable in very short iterations.
- **Action** — Wrap the stdout stream in a custom writer that buffers until a newline or a configurable timeout, then forwards the block to the UI. Add a configuration flag to toggle between buffered and raw streaming for debugging sessions.
- **Cited excerpt** — The configured refresh is `0.25s`, but the old stream capture only added output after a newline; progress bars usually rewrite the same line with `\r`, so the live view could look frozen until a library eventually printed a real newline.
- **Review** — The excerpt describes a frozen live view due to `\r` handling. The observation notes this problem, and the transfer offers a buffering strategy that captures each iteration’s output for later replay, satisfying the brief’s need for readable outcomes.

**3. NURESA_MC_Transfer_CIFAR_MultiLayer_fix(2).ipynb** · Unassigned · passage 3812 · outside ordinary results

- **Observation** — The iteration code shows a pattern of loading a batch, running inference, updating state, and consolidating, but it does not expose the original inputs or errors to the operator when a failure occurs.
- **Transfer** — Wrap each iteration in a try/except that logs the input batch, the exception stack trace, and any intermediate state before re‑raising. Store this log as a separate record type tied to the run ID so the operator can drill down without losing context.
- **Limit** — If the batch is large, logging the entire input may consume excessive storage and slow down the job; the approach also assumes that the exception is caught early enough to capture the state before it is corrupted.
- **Action** — Add a decorator around the iteration loop that captures `data`, `task_idx`, and any exception, writes them to a structured JSON record, and links the record to the current run. Verify that the storage deduplication layer can handle these logs efficiently.
- **Cited excerpt** — Iteration: consol_iter = iter(task_train_loaders[task_idx]) data, _ = next(consol_iter) c4.eval() with torch.no_grad(): _ = c4(data.to(DEVICE), task_idx) c4.update_M() c4.consolidate() c4_times.append(time.time() - t0) # Cross-task evaluation # Recalibrate BatchNorm for vault mode before evaluating C4 recalibrate_batchnorm(c4, task_train_loaders, list(range(task_idx + 1)), use_vault=True) c1_accs = [eval
- **Review** — The excerpt shows iteration code but lacks failure diagnostics. The observation points out this gap, and the transfer suggests wrapping the loop to log inputs, errors, and state, which gives operators the original inputs and errors needed for diagnosis.

### openai

Search angles: task — operator inspection of job iteration context · mechanism — debugging iterative processes in software engineering · alternative — contrasting log aggregation versus step-level tracing. The literal brief also enters retrieval.

**1. NURESA_v6b_Phase2_FashionMNIST_2.ipynb** · Unassigned · passage 10952 · outside ordinary results

- **Observation** — The process involves replaying commitment logic and using memory snapshots saved during continual learning to reconstruct which neurons were newly committed at each task boundary.
- **Transfer** — Replaying the sequence of state changes using saved snapshots allows precise reconstruction of what happened at each step, preserving both the context and the details of each iteration.
- **Limit** — Neural commitment and memory snapshots are specific to machine learning models; in job operations, the relevant state may be more complex or distributed, and not all systems save such granular checkpoints.
- **Action** — Implement a mechanism to save detailed state snapshots (inputs, outputs, errors, and relevant context) at each iteration or step boundary, and provide a tool to replay or reconstruct the sequence for inspection.
- **Cited excerpt** — print('=' * 60) print('ENGRAM REACTIVATION TEST') print('=' * 60) # Step 1: Identify which neurons were NEW commits at each task boundary # We reconstruct exclusive sets by replaying the commitment logic: # After each task, top-k neurons by memory strength get added to committed set. # We use the memory snapshots saved during CL to figure out which neurons # were newly committed at each task boundary. # Replay commitment: simulate the sticky commitment process # We need the memory state at eac
- **Review** — The excerpt describes replaying state using saved snapshots to reconstruct what happened at each step, directly supporting the need for detailed inspection with context.

### anthropic

Search angles: task — inspect single job iteration context preservation · mechanism — trace isolation nested hierarchies systems · alternative — flat logs versus structured execution traces. The literal brief also enters retrieval.

**1. dream-rsi.pdf** · Unassigned · passage 13165 · also in first three ordinary records

- **Observation** — Each current-objective round archives 'proposal_results/policy_execution_traces.jsonl': one replay episode per '(frozen trace, beta)', used to diagnose general behavior—serial batches, premature stops—separate from baseline history.
- **Transfer** — Structure iteration-level diagnostics as immutable per-attempt replay traces (inputs, outputs, errors) that can be queried independently while maintaining a parallel baseline or prior-state reference for context without losing the loop history.
- **Limit** — Replay traces work for deterministic replay; long-running jobs with async side effects or external state changes may not fully re-execute identically, so the trace captures *what happened* but not full re-executability.
- **Action** — Create a trace schema (source data, forward outputs, error state, attempt metadata) appended per iteration; store alongside a run-level summary index keyed by (task_idx, attempt_number) to enable fast lookup of one failed iteration without scanning the entire run log.
- **Cited excerpt** — ‘pareto.reward‘‘, and make a concrete change when progress 249 stalls. A legacy AUC-only sweep is useful code history but is not numerically 250 comparable to the current reward. The baseline under ‘‘{history_dir}/baseline/‘‘ is 251 a parallel-refine floor to beat. 252 253 Each current-objective round also archives 254 ‘‘proposal_results/policy_execution_traces.jsonl‘‘: one replay episode per 255 ‘‘(frozen trace, beta)‘‘. Use it to diagnose general behavior –- serial batches, 256 premature stops
- **Review** — Excerpt directly instantiates the brief: per-iteration replay traces (inputs, outputs) archived as immutable records indexed by (trace, beta) for independent querying while maintaining baseline context, enabling fast lookup of failed attempts without losing run-level history.

Full requests, responses, candidate IDs, source reopens and timings: [ordinary](../largest/ordinary.json) · [local](../largest/local.json) · [openai](../largest/openai.json) · [anthropic](../largest/anthropic.json)
