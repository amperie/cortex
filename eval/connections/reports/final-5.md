# Historical holdout · Researcher · Promotion after screening

## Context 1

When should a cheap screening result earn a more expensive follow-up?

### ordinary

6 passages. First three in returned order.

1. **NeuralSignalResearcher/README.md** · 1459 · fullText

    ain prompts, datasets, tools, base classes, and thresholds, then point `experiment_adapter` at a new `plugins/<domain>/adapter.py`. If the adapter implements the same small prepare/execute or async submit/check interface, the existing graph can run the new domain without structural changes. ## Example Prior Run The current stored `trading_researcher` runs include a strong prior result for `per_projection_residual_entropy`: - `test_auc`: `0.8787` - `test_f1`: `0.8023` - dataset size: `500` rows - feature count: `1009` - MLflow run id: `05e5f6d617614a3bacd5e38fc5ac68d6` That run produced more than a metric. It also generated an implementation, experiment metadata, evaluation analysis, and follow-up directions. The stored analysis concluded that per-head claim-ratio features carried the strongest hallucination signal, while the paired weaker proposal in the same batch overfit badly and did not generalize. That is the intended output shape of the framework: code, experiments, evaluatio

2. **AGI to ASI Google DeepMind.pdf** · 1667 · fullText

    I is available, base model progress plateaus but effective compute continues to grow at 10× for a bit longer. Even if AGI were initially expensive to run, and only 1000 instances could be run, after a year it would be 10, 000, and after five years it would be 100 million instances; or 1 million instances a hundred times faster. Would this form of scaling give us ASI? If not after 5 years, what about 10 years, or 15? There is one final significant factor to consider: If AI systems can speed up AI research progress, that progress enables running faster and potentially more capable AI systems, and running a greater number of them, which may accelerate research progress even further. The result of such a recursive improvement loop could be super-exponential growth dynamics, such as hyperbolic growth, where growth rates are not constant (as they are in exponential growth) but increase as a function of the quantity that grows. The characteristic theoretical property of hyperbolic growth is t

3. **NURESA/reports/qwen3_lora_nuresa_experiment_summary_2026-07-02.md** · 612 · fullText

    # Qwen3 LoRA/NURESA Experiment Summary - Updated 2026-07-03 ## Most Interesting Findings 1. The clearest result is still negative: plain NURESA did not beat the matched standard baselines in any promotion-quality way. Where comparisons are clean, NURESA is either tied, worse, or materially slower. 2. The standard LoRA r32 math run is still the best completed MATH500 adaptation result: 57.3% on MATH500 and 87.3% on GSM8K. It improves MATH500 slightly over base, but damages GSM8K retention. 3. The best completed code result is still the 4B base model: 75.0% HumanEval and 68.6% MBPP-Qwen. Most trained variants reduce HumanEval and often reduce MBPP. 4. The only interesting positive signal is m-boost overlay at scale -0.03: 74.39% HumanEval and 69.2% MBPP-Qwen. It slightly beats base on MBPP-Qwen by 0.6 percentage points, but still trails base on HumanEval by 0.61 points. This is worth follow-up, but it is not a win yet. 5. Math m-boost now has real results. The p01/p03/p05 overlays pres

### local

Search angles: task — screening‑follow‑up decision · mechanism — cost‑benefit trade‑off in diagnostic testing · alternative — risk‑based versus threshold‑based screening. The literal brief also enters retrieval.

**1. QC/qc/specs/small-runs-and-live-results.md** · QC/qc · passage 1043 · outside ordinary results

- **Observation** — Small runs are always screening‑only; stage promotion is suppressed and the decision API rejects promotion even if all reduced checks succeed.
- **Transfer** — Use a two‑tier testing pipeline: a lightweight “screening” run that flags only high‑risk cases, followed by a full‑cost run only when the screening flags a problem.
- **Limit** — The analogy assumes every screening failure warrants a full run; in practice some failures can be resolved with cheaper fixes (e.g., re‑training a subset of models).
- **Action** — Define a rule set that maps specific screening‑only error codes to the cost of the follow‑up run, and implement a scheduler that triggers the full run only when the cost‑benefit ratio exceeds a threshold.
- **Cited excerpt** — lete"`; exceeding the target during new execution does not produce that error or outcome. Already-running old worker processes must be restarted/deployed before they pick up this behavior. Small runs are always screening-only. Stage promotion eligibility is suppressed and the decision API rejects promotion, even if all reduced checks succeed. The UI disables Promote accordingly. Preview duration uses successful full-run stage timings from the same owner, strategy version, run kind, and engine
- **Review** — The excerpt explicitly states that small runs are always screening‑only and that promotion is suppressed, establishing the observation. The transfer proposes a two‑tier pipeline that directly addresses when to run a full‑cost follow‑up, which is a concrete, actionable strategy tied to the brief.

**2. QC/qc/specs/research-validity-v3.md** · QC/qc · passage 1014 · outside first three ordinary records

- **Observation** — Reports expose an annualized‑return table with source, candidate/window/scenario, measure, time basis, and available bounds; short windows can yield extreme CAGRs and must be interpreted alongside total return and duration.
- **Transfer** — When deciding whether to invest more resources in a follow‑up test, weigh the statistical confidence (window length) against the potential return (CAGR). A short, high‑variance window should trigger a more expensive, longer‑run test to reduce uncertainty.
- **Limit** — This breaks when the metric of interest is not return‑based (e.g., latency or memory usage); the same window‑length logic may not apply.
- **Action** — Implement a confidence‑interval calculator that, given a screening result and its window length, outputs the required follow‑up run length to achieve a target confidence level.
- **Cited excerpt** — of pooled/reset windows. Regime returns are attributed over the full measured window with zero exposure outside that regime. Missing or nonpositive duration yields null; very short windows can yield extreme CAGRs and must be interpreted alongside total return and duration. Reports expose an annualized-return table with source, candidate/window/scenario, measure, time basis, and available bounds. Continuous-return diagnostics preserve the source start timestamp. `StageResult.assessment` disting
- **Review** — The excerpt notes that very short windows can yield extreme CAGRs and must be interpreted with caution, supporting the observation about window length. The transfer recommends weighing statistical confidence against potential return to decide on a more expensive follow‑up, a specific, actionable rule that advances the brief.

**3. NeuralSignalResearcher/README.md** · NeuralSignalResearcher · passage 1459 · also in first three ordinary records

- **Observation** — The current stored `trading_researcher` runs include a strong prior result for `per_projection_residual_entropy` with test_auc 0.8787 and test_f1 0.8023 on a dataset of 500 rows.
- **Transfer** — Leverage prior run statistics to decide follow‑up cost: if a screening metric (e.g., residual entropy) is already above a high‑confidence threshold, skip the expensive full run; otherwise, trigger it.
- **Limit** — The analogy assumes the prior metric is directly comparable across runs; differences in data distribution or model version can invalidate the threshold.
- **Action** — Create a metadata store that records key metrics from each screening run and a decision engine that compares new results against historical thresholds before scheduling a full‑cost follow‑up.
- **Cited excerpt** — ain prompts, datasets, tools, base classes, and thresholds, then point `experiment_adapter` at a new `plugins/<domain>/adapter.py`. If the adapter implements the same small prepare/execute or async submit/check interface, the existing graph can run the new domain without structural changes. ## Example Prior Run The current stored `trading_researcher` runs include a strong prior result for `per_projection_residual_entropy`: - `test_auc`: `0.8787` - `test_f1`: `0.8023` - dataset size: `500` row
- **Review** — The excerpt provides concrete prior run metrics (test_auc, test_f1) that can be used as a baseline, supporting the observation. The transfer suggests using these thresholds to decide whether to skip or trigger a full run, giving a clear, actionable decision rule that directly addresses the brief.

### openai

Search angles: task — criteria for follow-up after positive screening · mechanism — signal detection theory in medical testing · alternative — cost-benefit analysis versus risk stratification. The literal brief also enters retrieval.

**1. QC/qc/specs/research-validity-v3.md** · QC/qc · passage 1014 · outside first three ordinary records

- **Observation** — Very short measurement windows can yield extreme CAGRs and must be interpreted alongside total return and duration.
- **Transfer** — A cheap screening result (analogous to a short window) may produce extreme or misleading signals; its interpretation should be contextualized with additional metrics before triggering expensive follow-up.
- **Limit** — Financial return windows are not diagnostic tests; the analogy breaks if the screening test's false positive/negative rates are not well characterized.
- **Action** — Require that a cheap screening result be accompanied by contextual metrics (e.g., duration, confidence) before approving a costly follow-up test.
- **Cited excerpt** — of pooled/reset windows. Regime returns are attributed over the full measured window with zero exposure outside that regime. Missing or nonpositive duration yields null; very short windows can yield extreme CAGRs and must be interpreted alongside total return and duration. Reports expose an annualized-return table with source, candidate/window/scenario, measure, time basis, and available bounds. Continuous-return diagnostics preserve the source start timestamp. `StageResult.assessment` disting
- **Review** — The excerpt establishes that very short measurement windows can yield extreme results and must be interpreted with additional context (total return and duration), supporting the observation and justifying the action to require contextual metrics before expensive follow-up.

### anthropic

Search angles: task — cheap screening results require expensive follow-up testing decisions · mechanism — signal sensitivity tradeoff across detection systems · alternative — false positive costs versus disease progression risk. The literal brief also enters retrieval.

**1. Cross-Model KV Cache Transfer.pdf** · Unassigned · passage 1935 · outside first three ordinary records

- **Observation** — Attention-output cosine acts as a post-hoc diagnostic since it requires fitting the mapper. A signal that estimates transferability before fitting would accelerate deployment.
- **Transfer** — Pre-fit diagnostic signals enable faster screening decisions—test the cheap signal's predictive power on a holdout set before committing to expensive follow-up analysis.
- **Limit** — Transfer works for model coupling only if the cheap signal's cost-benefit ratio and false-negative rate are known; domain-specific calibration required.
- **Action** — Measure correlation between pre-fit proxy metric and post-fit ground truth on 10–20% holdout; set a decision threshold that caps acceptable false-negative rate below business tolerance.
- **Cited excerpt** — pagation, which made it the practical starting point. The MLP results in §4.4 show that nonlinear variants can recover the matched-KV pairs where ridge falls short, so systematic comparison across MLP, MoE, and attention-aligned objectives that directly optimize cosine is a natural follow-up. (2) Predictive transferability. Attention-output cosine acts as a post-hoc diagnostic since it requires fitting the mapper. A signal that estimates transferability before fitting would accelerate deployment
- **Review** — Excerpt directly establishes pre-fit diagnostic as accelerant for deployment decisions; action specifies measurable holdout-based threshold calibration that operationalizes the screening-to-follow-up boundary.

**2. QC/qc/specs/quant-crucible-high-level-ui-design.md** · QC/qc · passage 978 · outside ordinary results

- **Observation** — Exploratory evidence is distinguished from proof of robustness; output includes caveats, dataset, tested period, and net versus gross metrics with explicit warning details.
- **Transfer** — Screen results should carry explicit caveats and confidence bounds; reserve expensive follow-up for findings that meet a minimum information completeness threshold, not just a signal threshold.
- **Limit** — Applies when expensive follow-up validates or refines, not when it answers a different question; dataset mismatch invalidates the screening model.
- **Action** — Define a checklist of required metadata (dataset size, period, benchmark, risk measure) for screening results; reject cheap signals that lack any item, triggering mandatory follow-up design clarification before expense.
- **Cited excerpt** — itting resources to the Crucible. It is exploratory evidence, not proof of robustness. - Summary: plain-language finding, caveats, dataset and tested period, benchmark, net return, risk-adjusted return, maximum drawdown, trade count, turnover, and estimated costs. Show gross versus net where available. - Charts: equity versus benchmark, drawdown over time, monthly returns, and trade-return distribution. Include a trade table and warning details. - States: queued, running, completed, failed, and
- **Review** — Excerpt distinguishes exploratory evidence from proof and mandates metadata completeness; action creates a gate mechanism—rejecting cheap signals missing required documentation forces clarification before expense, establishing a concrete decision rule.

## Context 2

When should a cheap screening result earn a more expensive follow-up? Many candidates share data and the initial measurement can be noisy.

### ordinary

20 passages. First three in returned order.

1. **Cross-Model KV Cache Transfer.pdf** · 1935 · fullText

    pagation, which made it the practical starting point. The MLP results in §4.4 show that nonlinear variants can recover the matched-KV pairs where ridge falls short, so systematic comparison across MLP, MoE, and attention-aligned objectives that directly optimize cosine is a natural follow-up. (2) Predictive transferability. Attention-output cosine acts as a post-hoc diagnostic since it requires fitting the mapper. A signal that estimates transferability before fitting would accelerate deployment screening, with downstream retention on representative workloads such as HellaSwag as one candidate proxy. (3) Cross-family transfer. Whether the closed-form approach extends across families such as Qwen3→Llama 3.1 is open. Different families may share enough representation structure to admit a similar mapping, or may require different machinery. (4) Hidden factors. Beyond architecture, training-data overlap, fine-tuning recipe, and other non- architectural factors may also influence transferab

2. **AGI to ASI Google DeepMind.pdf** · 1762 · fullText

    open problems, like continual learning (beyond a context-length) and reliable reasoning and decision-making (according to some controllable rationality principles) are very active areas of research with many researchers trying to address them within the current paradigm. It may thus be the case that today’s paradigm evolves relatively smoothly towards AGI and beyond, perhaps more through the addition of components (such as different training and tuning stages, more scaffolding, etc.) than replacement, meaning this factor would be at best a friction but not a fundamental blocker. Having said that, it cannot be ruled out that some issues observed in today’s AI systems and agents require major changes, particularly issues that would invalidate training on large pre-collected datasets. Some candidates are: hallucinations (since training data is not labelled with ground-truth aleatoric uncertainty), vulnerability to prompt injections and system prompt overrides (which may be a necessary pro

3. **QC/qc/specs/research-validity-v3.md** · 1016 · fullText

    units, annualization, empty-stage reporting, and representative report selection. Real-engine baseline, full pipeline, and paper replay were exercised with synthetic data. The backend suite checks API/contract and existing tenant behavior. These checks verify implementation behavior, not profitability of the historical run. Follow-up verification: 565 backend tests passed (131 optional tests skipped), 38 engine regression tests passed, and the real-engine full pipeline passed. Its perturbation plan recorded 60 proposed evaluations, 20 boundary exclusions, and 40 completed evaluations out of 40 valid planned evaluations. Execution remained proxy-only with zero accepted candidates and zero validated scenario pass rate. The external engine checkout is unchanged. Reproduction requires pinning both QC and the engine versions. This patch does not deploy workers, rerun the historical experiment, implement realistic exchange execution, or establish strategy readiness.

### local

Search angles: task — cheap screening → costly follow‑up decision · mechanism — signal‑to‑noise trade‑off in quality control · alternative — risk‑based versus cost‑based triage. The literal brief also enters retrieval.

**1. QC/qc/specs/small-runs-and-live-results.md** · QC/qc · passage 1043 · outside first three ordinary records

- **Observation** — Small runs are always screening‑only; stage promotion eligibility is suppressed and the decision API rejects promotion even if all reduced checks succeed.
- **Transfer** — Treat a low‑cost, noisy screening run as a *pre‑filter* that never triggers downstream actions unless a higher‑confidence signal is present.
- **Limit** — The policy in S1 is hard‑coded to block promotion; in many domains you may want a probabilistic trigger rather than a binary block.
- **Action** — Define a threshold‑based rule that, when a cheap screening result exceeds a confidence bound, automatically queues a more expensive follow‑up run.
- **Cited excerpt** — lete"`; exceeding the target during new execution does not produce that error or outcome. Already-running old worker processes must be restarted/deployed before they pick up this behavior. Small runs are always screening-only. Stage promotion eligibility is suppressed and the decision API rejects promotion, even if all reduced checks succeed. The UI disables Promote accordingly. Preview duration uses successful full-run stage timings from the same owner, strategy version, run kind, and engine
- **Review** — Excerpt explicitly states that cheap screening runs are blocked from promotion, implying a need for a rule that only triggers follow‑ups when confidence is high.

**2. Cross-Model KV Cache Transfer.pdf** · Unassigned · passage 1935 · also in first three ordinary records

- **Observation** — Attention‑output cosine acts as a post‑hoc diagnostic; a predictive signal that estimates transferability before fitting would accelerate deployment.
- **Transfer** — Develop a lightweight *predictive score* that estimates whether a cheap screening result is likely to be reliable, allowing you to decide upfront whether to invest in a costly follow‑up.
- **Limit** — The cosine metric is specific to attention models; a generic predictive score may need domain‑specific features and may not generalize across all screening methods.
- **Action** — Design and train a small auxiliary model (or use a simple heuristic) that takes the cheap screening output and outputs a confidence estimate, then use that to gate expensive follow‑ups.
- **Cited excerpt** — pagation, which made it the practical starting point. The MLP results in §4.4 show that nonlinear variants can recover the matched-KV pairs where ridge falls short, so systematic comparison across MLP, MoE, and attention-aligned objectives that directly optimize cosine is a natural follow-up. (2) Predictive transferability. Attention-output cosine acts as a post-hoc diagnostic since it requires fitting the mapper. A signal that estimates transferability before fitting would accelerate deployment
- **Review** — Excerpt notes that a predictive signal (attention‑output cosine) can estimate transferability before fitting, directly supporting a confidence‑based trigger for expensive follow‑ups.

### openai

Search angles: task — criteria for follow-up after cheap screening · mechanism — signal detection theory in medical diagnostics · alternative — cost-benefit analysis versus risk-based triage. The literal brief also enters retrieval.

**1. QC/qc/specs/research-validity-v3.md** · QC/qc · passage 1014 · also in first three ordinary records

- **Observation** — Very short measurement windows can yield extreme results and must be interpreted alongside total return and duration; missing or nonpositive duration yields null.
- **Transfer** — Initial cheap screening results (analogous to short windows) may be unreliable or misleading if not contextualized with additional metrics or duration, suggesting that follow-up should be triggered not just by the result but by its context and reliability.
- **Limit** — The analogy breaks if the screening test's noise is not due to short duration or if the follow-up cost structure is fundamentally different from the financial measurement context.
- **Action** — Augment screening protocols to flag not only positive results but also those with low reliability (e.g., short duration, high variance) for follow-up, rather than relying solely on threshold crossing.
- **Cited excerpt** — of pooled/reset windows. Regime returns are attributed over the full measured window with zero exposure outside that regime. Missing or nonpositive duration yields null; very short windows can yield extreme CAGRs and must be interpreted alongside total return and duration. Reports expose an annualized-return table with source, candidate/window/scenario, measure, time basis, and available bounds. Continuous-return diagnostics preserve the source start timestamp. `StageResult.assessment` disting
- **Review** — The excerpt establishes that short measurement windows can yield extreme (potentially unreliable) results and must be interpreted with context, supporting the observation and justifying follow-up based on reliability, not just result magnitude.

### anthropic

Search angles: task — cheap screening result follow-up decision · mechanism — signal detection noisy measurements · alternative — false positive rates screening thresholds. The literal brief also enters retrieval.

**1. NURESA/docs/single_domain_distillation.md** · NURESA · passage 233 · outside ordinary results

- **Observation** — Use the small config as the smoke/integration test. Use the directional config when the goal is to decide whether the result is strong enough to justify a larger promotion-quality run. If one domain shows a real signal, replicate that domain with additional seeds before scaling the whole sweep.
- **Transfer** — Tiered validation strategy: cheap screening identifies candidate signals; conditional escalation (additional seeds on promising domain) confirms before full-cost commitment. Noisy initial measurement filtered by domain-specific replication rather than blanket follow-up.
- **Limit** — Applies when signal is domain-specific; breaks if noise is uncorrelated across domains or if replication cost approaches promotion cost.
- **Action** — Implement selective-seed replication: after screening sweep, identify top-K domains by effect size, run N additional seeds only on those, set promotion gate at effect-size threshold (not raw result).
- **Cited excerpt** — acher_records` - Progress logging every 10 teacher prompts during teacher generation Use the small config as the smoke/integration test. Use the directional config when the goal is to decide whether the result is strong enough to justify a larger promotion-quality run. If one domain shows a real signal, replicate that domain with additional seeds before scaling the whole sweep. The initial NURESA run uses `consolidation_beta: 1.0`. This makes consolidated weights exact snapshots for committed
- **Review** — Excerpt directly prescribes tiered validation: cheap smoke test → directional config to decide escalation → selective-seed replication on strong domains before full promotion run. Clear boundary between screening, conditional confirmation, and commitment.

**2. NURESA/reports/nuresa_memory_locality_experiment_proposal_2026-07-02.md** · NURESA · passage 600 · outside ordinary results

- **Observation** — If runtime is limited, run the smallest experiment that can falsify the current overlay story. Identify whether useful signal lives in specific parts of the network or whether the effect is diffuse and destructive using per-layer contribution and logit KL divergence.
- **Transfer** — Use cheap layered diagnostics to triage noisy candidates: measure per-layer contribution and logit KL on screening winners; structured signal (localized contribution) warrants promotion; diffuse or destructive pattern (high KL, spread effect) does not.
- **Limit** — Requires model structure amenable to per-layer measurement; does not apply to opaque or homogeneous architectures.
- **Action** — Add layer-wise logit KL divergence measurement to screening pipeline; set minimum localization threshold (e.g., top-3 layers account for >60% of effect); only promote if threshold met.
- **Cited excerpt** — Low-confidence committed directions only. Measurements: - Target benchmark movement. - General retention drop. - Logit KL divergence. - Per-layer contribution to effect. This identifies whether useful memory signal lives in specific parts of the network or whether the effect is diffuse and destructive. ## Minimal First Version If runtime is limited, run the smallest experiment that can falsify the current overlay story. Use: - One base model. - One math bundle. - One code bundle. - One ra
- **Review** — Excerpt prescribes minimal falsification experiment with per-layer logit KL and contribution measurement to discriminate localized signal from diffuse noise. Directly operationalizes follow-up gate: promote only if effect concentrates in specific layers, rejecting generic scaling.

## Context 3

When should a cheap screening result earn a more expensive follow-up? Many candidates share data and the initial measurement can be noisy. We need an independent confirmation, a fixed compute budget and a record of candidates that failed to reproduce.

### ordinary

20 passages. First three in returned order.

1. **AGI to ASI Google DeepMind.pdf** · 1767 · fullText

    chers still need to run experiments and collect data; whether this benefits from having more compute or whether it is largely independent is a separate question that depends on the particular field of research. Overall it seems very plausible that research progress in a field eventually slows down because it becomes too resource intensive. But what is unclear today is whether we are already facing this slowdown in AI research, or whether the (partial) automation of research will first bump up research productivity (in terms of outputs per economic input) dramatically. Having said this, it seems to be a strong assumption that hundreds of thousands or even millions of artificial research assistants or researchers would have negligible impact on research progress. Running these numbers of instances seems plausible, if not initially, then after a few years of technological progress. So unless AI progress stops (or is stopped) before AI systems become useful research assistants or researche

2. **AGI to ASI Google DeepMind.pdf** · 1785 · fullText

    a relatively narrow set of tasks that can be tackled effectively by groups of agents, or can the majority of tasks in, e.g., research and development be facilitated by groups? To summarize, in theory quantitative scaling of compute suffices to go to ASI and beyond, but the rate at which compute would need to grow for naive AI algorithms very rapidly becomes prohibitive. In practice, this is overcome by building in more sophisticated inductive biases and priors into models, training processes, and scaffolding—either explicitly, e.g., through architectures, or implicitly through general datasets from which general inductive biases can be learned. AI models of this latter kind do benefit from more compute through scaling (larger models, more data, better optimisation, etc.), but only up to a certain point where returns start to diminish, and qualitative innovations become necessary (to overcome the limitations of inductive biases that were initially helpful). The latest generation of AI

3. **AGI to ASI Google DeepMind.pdf** · 1666 · fullText

    aling laws (Kaplan et al., 2020) have been highly predictive of how capabilities improve with more compute (showing a super-linear phase followed by an eventual plateau), though there are also examples where simple scaling laws break down (Caballero et al., 2023). More recently benchmark stitching (Ho et al., 2025) offers a sound framework for capability extrapolations based on heterogeneous models and benchmarks. But even if we assume that progress w.r.t. achieving novel capabilities of individual frontier models stalls completely, continued growth in effective compute could mean continued overall capability growth since it enables many more instances of AI models to be run, and that these instances could be run faster, or “think” (or search and plan) for longer. “Mere” quantitative scaling could thus unlock capabilities and applications that seem as if they would need qualitative advances, making it complex to draw a sharp line between the two. Suppose that by the time human-level AG

### local

Search angles: task — cheap screening to expensive follow‑up decision · mechanism — noisy initial measurement independent confirmation · alternative — fixed compute budget candidate failure record. The literal brief also enters retrieval.

**1. QC/qc/specs/research-validity-v2.md** · QC/qc · passage 1004 · outside ordinary results

- **Observation** — Candidates must pass every required prior gate and no fallback dates; missing drawdown fails
- **Transfer** — Use a two‑stage gating system: first a cheap, noisy screen, then a stricter, compute‑heavy confirmation that rejects any candidate failing a defined statistical threshold (e.g., drawdown or variance)
- **Limit** — The gate logic in S2 is tied to financial back‑testing; in other domains the “drawdown” metric may not exist or be meaningful, so the exact thresholding rule must be adapted
- **Action** — Define a generic statistical failure criterion (e.g., 95th‑percentile error) and implement it as a mandatory second‑stage filter in the screening pipeline
- **Cited excerpt** — us baseline returns; p95 drawdown is the severe magnitude tail; includes initial loss; candidate seed is independent of other candidates \| Tail quantile, initial capital, candidate seed \| \| Confirmation \| Candidate must pass every required prior gate; no fallback dates; missing drawdown fails \| Each missing gate, intersection identity, held-out bounds \| \| Paper replay \| Requires confirmed candidate selection and held-out dates; empty or duplicate traces cannot pass \| Empty/duplicate trace reject
- **Review** — The excerpt explicitly states that a candidate must pass every required prior gate and that missing drawdown fails, which directly supports the observation that a cheap screening result should be followed by a stricter, compute‑heavy confirmation that rejects any candidate failing a defined statistical threshold.

**2. QC/qc/specs/trading-guy-api-integration.md** · QC/qc · passage 1142 · outside ordinary results

- **Observation** — Walk‑forward OOS selects the highest finite scored trials up to a max‑candidates limit and evaluates fixed candidates in validation windows
- **Transfer** — Adopt a walk‑forward validation window to confirm that a cheap screening result holds under unseen data, ensuring the follow‑up test is truly independent
- **Limit** — Walk‑forward assumes a temporal ordering of data; for non‑time‑series problems you would need a different hold‑out strategy (e.g., random k‑fold)
- **Action** — Implement a configurable validation window (or k‑fold) that runs after the initial screen and records any failures for audit
- **Cited excerpt** — rial_id`, `status`, `failure_reason`. #### Walk-forward OOS Inputs: HPO trial summary if present; otherwise the configured fixed candidate. Existing but unselectable HPO results raise `RuntimeError`. Selects the highest finite scored trials up to `walk_forward.max_candidates` (default 1). Window config: `optimization_window_days` (30), `validation_window_days` (10), `embargo_days` (0), optional `step_days`, `min_windows` (1). It evaluates fixed candidates in validation windows; it does not ref
- **Review** — The excerpt describes a walk‑forward validation window that evaluates fixed candidates in unseen data, providing a concrete method to confirm a cheap screening result under independent data, thereby advancing the brief.

### openai

Search angles: task — criteria for follow-up after noisy screening · mechanism — statistical validation in high-throughput experiments · alternative — cost-benefit analysis versus reproducibility tracking. The literal brief also enters retrieval.

**1. NeuralSignalResearcher/docs/research_knowledge_graph.md** · NeuralSignalResearcher · passage 1555 · outside ordinary results

- **Observation** — Neo4j should remember what was learned, not everything that happened. Mongo remains the source of truth for complete audit/history records.
- **Transfer** — Maintain a lightweight, insight-focused record of which candidates failed to reproduce, while keeping full audit trails elsewhere. This supports efficient tracking of reproducibility without overwhelming the main workflow.
- **Limit** — The analogy breaks if the screening process requires detailed provenance for every candidate, not just a summary of outcomes.
- **Action** — Implement a dual-record system: log failed reproductions in a lightweight, queryable format for quick reference, and store full details in a separate, comprehensive database.
- **Cited excerpt** — # Research Knowledge Graph Direction This note captures the intended direction for the Neo4j memory graph: keep it small, research-oriented, and insight-focused. Mongo remains the source of truth for complete audit/history records. Neo4j should not mirror every graph node, pipeline step, artifact, validation, job, or run detail. ## Goal The graph should remember what was learned, not everything that happened. Use Neo4j as a distilled research knowledge graph that supports questions like: -
- **Review** — The excerpt establishes a system for recording failed reproductions in a lightweight, queryable format, directly supporting the brief's need for tracking reproducibility within a fixed compute budget.

**2. NeuralSignalResearcher/README.md** · NeuralSignalResearcher · passage 1454 · outside ordinary results

- **Observation** — The pipeline refines ideas against available datasets, constraints, and base-class APIs before proposing concrete experiments with datasets, hyperparameters, and success criteria.
- **Transfer** — Screening results should be filtered and refined against resource constraints and independent confirmation requirements before allocating expensive follow-up.
- **Limit** — The analogy breaks if the screening process cannot be modularized or if constraints are not explicit or programmable.
- **Action** — Add a refinement step after initial screening that checks each candidate against compute budget and confirmation criteria before scheduling follow-up experiments.
- **Cited excerpt** — ecialization"`, a brainstorm handoff, or a seed from a prior run, the structured pipeline can: 1. run profile-configured research tools and score returned artifacts 2. synthesise a research summary and generate experiment ideas 3. refine ideas against available datasets, constraints, and base-class APIs 4. propose concrete experiments with datasets, hyperparameters, and success criteria 5. generate implementation plans and Python subclasses from declared base classes 6. validate generated code
- **Review** — The excerpt describes refining candidates against constraints before proposing follow-up experiments, which aligns with the brief's requirement to filter screening results based on independent confirmation and resource limits.

### anthropic

Search angles: task — cheap screening result expensive follow-up confirmation · mechanism — signal detection noisy measurements cross-domain verification · alternative — false positive tradeoff candidate filtering efficiency. The literal brief also enters retrieval.

**1. NURESA/docs/single_domain_distillation.md** · NURESA · passage 233 · outside ordinary results

- **Observation** — Use the small config as smoke/integration test; use directional config to decide if result is strong enough to justify larger promotion-quality run; if one domain shows real signal, replicate with additional seeds before scaling.
- **Transfer** — When initial screening (small/cheap) yields promising but noisy results, intermediate validation via directional config (moderate cost, multiple seeds on the signal-bearing subset) gates full-scale follow-up, avoiding waste of fixed compute budget on false positives.
- **Limit** — Transfer assumes the signal domain is identifiable; breaks when noise is systematic across domains rather than stochastic within domains.
- **Action** — Implement a two-gate validation pipeline: (1) seed-replicate the best-performing domain from screening at modest scale; (2) measure variance reduction before authorizing full-sweep promotion-quality run.
- **Cited excerpt** — acher_records` - Progress logging every 10 teacher prompts during teacher generation Use the small config as the smoke/integration test. Use the directional config when the goal is to decide whether the result is strong enough to justify a larger promotion-quality run. If one domain shows a real signal, replicate that domain with additional seeds before scaling the whole sweep. The initial NURESA run uses `consolidation_beta: 1.0`. This makes consolidated weights exact snapshots for committed
- **Review** — Directly answers the question with a two-tier validation structure: cheap smoke test → intermediate directional validation (cost/seed trade-off) → full follow-up only if signal is confirmed. Establishes meaningful boundaries and deploy gates matching the brief's requirements.

**2. NURESA/docs/nuresa_small_model_rivalry_experiment.md** · NURESA · passage 143 · outside ordinary results

- **Observation** — Explicit list of what would NOT prove the claim includes: overlay gains with catastrophic unrelated-domain loss, improvements from only one noisy benchmark by tiny amount, fine-tune fails to learn.
- **Transfer** — Define rejection criteria upfront (e.g., minimum effect size, absence of collateral damage, reproducibility across multiple benchmarks) so that follow-up cost is not spent validating false positives or single-metric noise artifacts.
- **Limit** — Transfer assumes rejection criteria can be pre-specified; breaks when you don't yet know what constitutes acceptable collateral damage or when domain interactions are non-obvious.
- **Action** — Before authorizing follow-up, record which candidates from screening fail to meet pre-registered rejection criteria (e.g., multi-benchmark confirmation, no >X% performance drop on held-out domains); exclude those from the promotion budget.
- **Cited excerpt** — above noise matched standard vs NURESA comparisons clear cost/latency/storage advantage no identity-control drift no major cross-domain collapse ``` ## What Would Not Prove the Claim Weak or invalid evidence: ```text NURESA fine-tuned model improves, but overlay does not active overlay improves, but vault-disabled overlay also changes only one noisy benchmark improves by a tiny amount standard fine-tune fails to learn overlay gains come with catastrophic unrelated-domain loss only smoke or ti
- **Review** — Addresses the confirmation requirement by pre-defining rejection criteria (multi-benchmark validation, absence of collateral damage, reproducibility) that gate follow-up spend. Creates an explicit record (which candidates fail criteria) matching the brief's demand for tracked rejects.

Full requests, responses, candidate IDs, source reopens and timings: [ordinary](../final/ordinary.json) · [local](../final/local.json) · [openai](../final/openai.json) · [anthropic](../final/anthropic.json)
