# Five packet-transfer guidance calls

Saved ingest `ingest_20261228_195102_b230fb10`. The briefs below are cumulative. For each answer, the harness reopened every returned quote through MCP. Archive support, user-supplied measurements and model proposals are distinct sources of information.

## Call 1

We study transferring learned packets from one language-model family to another.

What single new research experiment should we run next? Give the hypothesis, decisive comparison, and outcome that would change our conclusion.

### claude-haiku-4-5-20251001

Considered passage IDs 11254, 13439, 13707, 11178, 9476.

Returned status `proposed`.

**hypothesis**

Composing M+C packets trained independently on distinct language-model families (e.g., one on GPT-2, one on Qwen) into a third model from a different family will preserve acquired gains on cross-family transfer, validating family-agnostic composability of learned packets.

**comparison**

Cross-family M+C composition (GPT-2 packet + Qwen packet → fresh Llama model) will retain ≥75% of the per-packet standalone transfer gain on each task, compared to single-packet controls and LoRA baselines. Scrambled packet pairs will show near-zero retention, confirming causality.

**decision**

If cross-family composition meets the retention threshold, it proves NURESA packets encode generalizable, architecture-agnostic learned structure. If retention drops below 60%, family-specific tuning or incompatible embedding spaces are limiting factors, redirecting focus to intra-family composition or vault refinement.

**limitation**

The brief specifies only within-Qwen composition (11178.8). Cross-family testing is not yet archived as a measured result. Current evidence covers single-packet transfer across families (13707.3–4) and intra-family composition hypothesis (11178.6), but not the interaction. A fourth model family and two independently trained packets (from two different source families) must be held out as test data to avoid overfitting conclusions to the composition mechanism.

- Passage 11178 · **Central question:** Can independently learned M+C packets be composed in a single recipient model, preserving the acquired gains of each, without recipient retraining?
- Passage 11178 · Train two M+C packets independently on distinct tasks (GSM8K, HumanEval), starting from the same Qwen base model.
- Passage 11178 · Confirm each packet transfers successfully into a fresh model on its own.
- Passage 11178 · Install both packets into a third fresh model without recipient training, and evaluate on both tasks.
- Passage 11178 · **Controls:**
- Passage 11178 · - Packet A alone and Packet B alone
- Passage 11178 · - Packet A + scrambled Packet B, and scrambled Packet A
- Passage 13707 · NURESA was tested on a simple classifier (MLP, 269K parameters), a mid-range language model (GPT-2, 345M), and a modern LLM (Qwen2.5, 1.5B).
- Passage 13707 · In every case, a memory packet extracted from a trained model and injected into a fresh one produced immediate capability gains with zero training.
- Passage 13707 · Random and shuffled packets degraded to chance, confirming the transferred information has neuron-specific structure.
- Passage 11254 · **Acquired-gain retention is high:** The composed model should retain a large fraction of each standalone gain.
- Passage 11254 · **Controls validate causality:** Scrambled controls should show near-zero retention, proving the signal comes from learned vault content.
- Passage 11254 · **Order insensitivity:** A+B and B+A retention should be similar (the averaging strategy is commutative).

### chat-latest

Considered passage IDs 11254, 13439, 13707, 11178, 9476.

Returned status `proposed`.

**hypothesis**

A learned NURESA M+C packet contains task-specific information that can improve a recipient from a different language-model family without recipient retraining, provided that the packet is correctly aligned and its learned C content is actually injected. The project brief identifies cross-family transfer as the research objective, but the archived measurements do not establish it.

**comparison**

Run a controlled, single-packet GPT-2-to-Qwen transfer experiment on WikiText. Train and export one GPT-2 packet using the corrected commitment threshold of approximately 0.3 and rank fraction of 0.3. Verify that the injection path uses the learned C content. Evaluate five conditions on identical held-out text: (1) unmodified GPT-2, (2) GPT-2 receiving the learned packet, (3) unmodified Qwen, (4) Qwen receiving the same packet through a fixed, training-free dimensional alignment, and (5) Qwen receiving an equivalently aligned scrambled packet with matched sparsity and magnitude. Freeze all recipient weights and alignment choices before evaluation. Measure within-family relative perplexity reduction rather than directly comparing raw perplexities across tokenizers. Keep the implementation concise by reusing the existing export, injection, and evaluation code.

**decision**

First require successful same-family transfer in GPT-2 as a positive control. Then calculate cross-family acquired-gain retention as Qwen's relative perplexity reduction divided by GPT-2's relative perplexity reduction. Adopt a prospective success criterion of at least 50% gain retention, with the learned Qwen packet outperforming both the unmodified Qwen model and the scrambled control under paired bootstrap confidence intervals. Meeting this criterion would support the new conclusion that meaningful learned capability can transfer across model families without recipient retraining. If the GPT-2 positive control succeeds but the learned Qwen packet does not outperform the scrambled control, conclude that cross-family transfer is unsupported by the tested alignment and injection method. These are proposed decision criteria, not measured outcomes.

**limitation**

The archived material reports GPT-2 perplexity decreasing from 254 to 57 and separately identifies a v5.2 baseline of 57.57. It also claims immediate packet-transfer gains across several architectures, but does not document a packet learned in one language-model family being successfully injected into another. The reported destructive overlay is attributed to an excessively low commitment threshold and failure to inject C; that diagnosis and its proposed correction are not experimentally validated in the supplied evidence. Most importantly, no cross-family alignment implementation is documented. Feasibility therefore depends on confirming that the existing packet representation supports a fixed, dimension-compatible mapping between GPT-2 and Qwen without learned recipient parameters. A failed mapping would make the experiment inconclusive about the broader transfer hypothesis. A successful result would establish evidence for one model pair and task, not universal cross-family portability.

- Passage 13707 · NURESA was tested on a simple classifier (MLP, 269K parameters), a mid-range language model (GPT-2, 345M), and a modern LLM (Qwen2.5, 1.5B).
- Passage 13707 · In every case, a memory packet extracted from a trained model and injected into a fresh one produced immediate capability gains with zero training.
- Passage 13707 · Random and shuffled packets degraded to chance, confirming the transferred information has neuron-specific structure.
- Passage 13707 · Perplexity dropped from 254 to 57 w
- Passage 9476 · **Model:** GPT-2 medium (345M)
- Passage 9476 · **Placement:** FFN + Attention c_proj
- Passage 9476 · **Primary outcome:** Transfer perplexity vs v5.2 baseline (57.57 PPL)
- Passage 13439 · - The catastrophic overlay result is a mis-specified experiment on two counts (threshold 300x too low, overlay that never injects C), not a property of the architecture.
- Passage 13439 · - The vault (C) exported correctly; the issue is the threshold it was built at and the overlay path that ignored it.
- Passage 13439 · Set `commit_threshold` to ~0.3 (from 0.001), keep `rank_fraction` at 0.3.
- Passage 11254 · **Individual transfer works:** Each packet alone should improve its task above the base model.
- Passage 11254 · If standalone transfer fails, composition is moot.
- Passage 11254 · **Acquired-gain retention is high:** The composed model should retain a large fraction of each standalone gain.
- Passage 11254 · **Controls validate causality:** Scrambled controls should show near-zero retention, proving the signal comes from learned vault content.
- Passage 11178 · Confirm each packet transfers successfully into a fresh model on its own.
- Passage 11178 · - Base model with no packets

### qwen2.5:latest

Considered passage IDs 11254, 13439, 13707, 11178, 9476.

Returned status `proposed`.

**hypothesis**

When independently learned M+C packets are composed in a single recipient model, the acquired gains from each packet will be preserved without recipient retraining.

**comparison**

The composed model should retain a large fraction of the gains from each standalone packet, compared to a model with only one packet or no packets.

**decision**

If the composed model retains a significant fraction of the gains from each packet, the hypothesis is supported. If not, the hypothesis is refuted.

**limitation**

The experiment does not account for the order of packet composition, which could affect the retention of acquired gains.

- Passage 11178 · **Central question:** Can independently learned M+C packets be composed in a single recipient model, preserving the acquired gains of each, without recipient retraining?
- Passage 11178 · Install both packets into a third fresh model without recipient training, and evaluate on both tasks.
- Passage 11178 · Repeat with independently trained LoRA adapters, using strong merging and multi-adapter baselines.
- Passage 11178 · **Controls:**
- Passage 11178 · - Base model with no packets
- Passage 11178 · - Packet A alone and Packet B alone
- Passage 11178 · - Packet A + scrambled Packet B, and scrambled Packet A

## Call 2

We study transferring learned packets from one language-model family to another. The task is arithmetic. A packet is a learned source weight update mapped into a frozen recipient.

What single new research experiment should we run next? Give the hypothesis, decisive comparison, and outcome that would change our conclusion.

### claude-haiku-4-5-20251001

Considered passage IDs 11254, 11178, 4030, 12800, 29.

Returned status `proposed`.

**hypothesis**

Cross-family packet transfer (trained on Qwen, injected into a structurally different base model such as Llama) will preserve acquired arithmetic gain at a measurable fraction comparable to within-family transfer, demonstrating that NURESA packets encode task-agnostic learned structure rather than model-family-specific artifacts.

**comparison**

Measure standalone within-family retention (Qwen→Qwen arithmetic packet, existing baseline) versus cross-family retention (Qwen-trained arithmetic packet→Llama recipient). Hypothesis is supported if cross-family acquired-gain retention ≥ 0.60 × within-family retention; rejected if cross-family retention < 0.30 × within-family retention.

**decision**

If cross-family transfer succeeds at ≥0.60 ratio, the brief's core claim—that learned packets transfer as reusable task-specific knowledge—extends beyond model-family boundaries, strengthening the case for practical generalization. If it fails below 0.30 ratio, focus future work on within-family composition and explore architectural constraints on packet portability.

**limitation**

This experiment requires that both donor (Qwen) and recipient (Llama) models have comparable parameter counts and vocabulary alignment; mismatches in embedding or output geometry may confound the result. Additionally, the experiment does not isolate whether failure is due to vault-content incompatibility or commitment-mask mismatch across architectures. A mechanistic follow-up (ablating commitment strategy across families) would be needed to debug negative outcomes.

- Passage 11178 · **Central question:** Can independently learned M+C packets be composed in a single recipient model, preserving the acquired gains of each, without recipient retraining?
- Passage 11178 · Train two M+C packets independently on distinct tasks (GSM8K, HumanEval), starting from the same Qwen base model.
- Passage 11178 · Confirm each packet transfers successfully into a fresh model on its own.
- Passage 11178 · Install both packets into a third fresh model without recipient training, and evaluate on both tasks.
- Passage 11254 · **Individual transfer works:** Each packet alone should improve its task above the base model.
- Passage 11254 · **Acquired-gain retention is high:** The composed model should retain a large fraction of each standalone gain.
- Passage 11254 · This is the primary metric.
- Passage 12800 · True	C-injection:	loading	the	exported	vault	content	(the	learned	configuration	in	C)	into	the	recipient.
- Passage 12800 · This	is	the	actual	transfer
- Passage 12800 · When	testing	transfer,	inject	C	directly.

### chat-latest

Considered passage IDs 11254, 11178, 4030, 12800, 29.

Returned status `proposed`.

**hypothesis**

A learned arithmetic weight-update packet contains transferable task-specific information that survives mapping between different language-model families. Direct injection of the learned packet into a frozen recipient should improve arithmetic accuracy beyond both the unmodified recipient and matched scrambled-packet controls. This is a proposed hypothesis, not an established result.

**comparison**

Run one controlled cross-family arithmetic transfer experiment using one source model and one architecturally different recipient model. Choose relatively small models to limit computational cost. Train three independent arithmetic packets on the source model and evaluate four recipient conditions: (1) frozen base model without a packet, (2) frozen model receiving the genuine mapped packet, (3) frozen model receiving a scrambled version of the mapped packet that preserves layerwise update norms and sparsity, and (4) frozen model receiving a magnitude-matched weight-scaling overlay. Use the same held-out arithmetic questions, prompts, decoding settings, and evaluation procedure across conditions. Fix the mapping procedure before testing and prohibit recipient retraining. Verify that each genuine packet improves source-model accuracy before attempting transfer. Directly inject learned weight updates rather than substituting weight scaling for packet injection. The primary endpoint is exact-match arithmetic accuracy; the decisive comparison is genuine transfer versus the strongest control.

**decision**

Use a preregistered acceptance criterion: genuine packet injection must outperform every control by at least 5 absolute percentage points in mean arithmetic accuracy, produce a positive gain across all three independently trained packets, and have a paired 95% bootstrap confidence interval excluding zero for the improvement over the strongest control. Meeting these proposed criteria would support cross-family transfer of learned arithmetic information rather than improvement through generic weight perturbation. If source packets demonstrate reliable learning but genuine recipient injection performs no better than scrambled packets or weight scaling, revise the conclusion to state that task-specific cross-family transfer has not been demonstrated under the tested mapping. If genuine injection actively degrades recipient performance, treat that as evidence against the tested mapping's effectiveness, not against every possible packet-transfer mechanism. The numerical thresholds are proposed decision criteria, not archived measurements.

**limitation**

The archive supplies experimental design principles and implementation cautions, but no quantitative cross-family arithmetic transfer measurements. The composition experiment describes hypotheses and planned controls within the Qwen family, not demonstrated cross-family results. The direct-injection passage claims that weight scaling is not genuine learned-content transfer and can degrade accuracy, but supplies no measured effect sizes. The project brief defines the packet-transfer mechanism and arithmetic objective without documenting their effectiveness. Exact source and recipient architectures, an executable cross-family mapping, existing baseline accuracies, available hardware, and evaluation-set size are missing. Consequently, feasibility is conditional on having a working direct-injection mapping. The proposed experiment is deliberately narrower than the archived expensive multi-model comparison configuration. A positive result would establish evidence for one model-family pair, not general cross-family portability.

- Passage 11254 · **Individual transfer works:** Each packet alone should improve its task above the base model.
- Passage 11254 · If standalone transfer fails, composition is moot.
- Passage 11254 · **Controls validate causality:** Scrambled controls should show near-zero retention, proving the signal comes from learned vault content.
- Passage 11178 · Confirm each packet transfers successfully into a fresh model on its own.
- Passage 11178 · - Base model with no packets
- Passage 11178 · - Packet A alone and Packet B alone
- Passage 11178 · - Packet A + scrambled Packet B, and scrambled Packet A
- Passage 12800 · True	C-injection:	loading	the	exported	vault	content	(the	learned	configuration	in	C)	into	the	recipient.
- Passage 12800 · A	weight-scaling	heuristic	(for	example	an	"m_boost"	style	overlay):	taking	the	commitment	mask	and	scaling	the	base
- Passage 12800 · model's	existing	weights	by	a	scalar	along	committed	dimensions.
- Passage 12800 · This	does	not	apply	the	learned	vault	content.
- Passage 12800 · That	outcome	says	nothing	about	whether	C-transfer	works;	it	reflects	a	mis-specified	operation.
- Passage 12800 · When	testing	transfer,	inject	C	directly.
- Passage 12800 · Do	not	substitute	a	weight-scaling	heuristic	for	it	and	interpret	the	result	as	a	transfer	test.
- Passage 29 · The expensive config is `configs/frontier_comparison.yaml`: 11 comparison entries, several local 7B/8B fine-tunes, three quantized large-model inference baselines, and four benchmark suites.

### qwen2.5:latest

Considered passage IDs 11254, 11178, 4030, 12800, 29.

Returned status `proposed`.

**hypothesis**

Composed M+C packets will retain more acquired gain than merged LoRA adapters.

**comparison**

The composed M+C packets should show higher performance on both tasks compared to the merged LoRA adapters, while retaining the gains of each individual packet.

**decision**

If the composed M+C packets outperform the merged LoRA adapters in terms of task performance and gain retention, we will conclude that M+C composition works better for transferring learned packets.

**limitation**

The experiment does not account for the impact of different merging strategies on the performance of LoRA adapters.

- Passage 11254 · **Primary hypothesis:** NURESA can preserve independently acquired capabilities when multiple memory packets are composed, without recipient retraining.
- Passage 11254 · **What to look for:**
- Passage 11254 · **Individual transfer works:** Each packet alone should improve its task above the base model.
- Passage 11254 · If standalone transfer fails, composition is moot.
- Passage 11254 · **Acquired-gain retention is high:** The composed model should retain a large fraction of each standalone gain.
- Passage 11254 · This is the primary metric.
- Passage 11254 · **Controls validate causality:** Scrambled controls should show near-zero retention, proving the signal comes from learned vault content.
- Passage 11178 · **Central question:** Can independently learned M+C packets be composed in a single recipient model, preserving the acquired gains of each, without recipient retraining?
- Passage 11178 · Install both packets into a third fresh model without recipient training, and evaluate on both tasks.
- Passage 12800 · When	testing	transfer,	inject	C	directly.

## Call 3

We study transferring learned packets from one language-model family to another. The task is arithmetic. A packet is a learned source weight update mapped into a frozen recipient. Our within-family Qwen2.5 3B-to-0.5B report found 283/1024 correct for the real fitted mapping, 202/1024 for the fitted shuffle and 131/1024 for the base.

What single new research experiment should we run next? Give the hypothesis, decisive comparison, and outcome that would change our conclusion.

### claude-haiku-4-5-20251001

Considered passage IDs 11254, 11178, 12793, 13393.

Returned status `proposed`.

**hypothesis**

Transfer of learned NURESA packets across language-model families (Qwen2.5 3B → different-scale recipient in a different family, e.g., Llama or Mistral) will recover measurably higher task performance than base recipient, with retention ratio inversely correlated to architectural mismatch.

**comparison**

Between-family transfer (e.g., Qwen2.5 3B packet → Llama2 0.5B recipient, evaluated on arithmetic) will show retention of fitted mapping gain *reduced from the within-family 283/1024 baseline, but above the fitted-shuffle floor of 202/1024*. If retention drops to shuffle-level (~202/1024 or below), architectural dependency dominates and cross-family transfer is not viable. If retention stays above 240/1024 (maintaining >85% of the within-family gain), packet content is portable across families.

**decision**

Run arithmetic transfer from Qwen2.5 3B → Llama2 0.5B (or Mistral 0.5B) using the fitted M+C packet extracted from the within-family experiment. Measure accuracy on the same arithmetic test set. Decisive threshold: retention ≥240/1024 supports portability; retention ≤220/1024 supports family-lock hypothesis.

**limitation**

This experiment tests *architectural similarity* as a confounder, not disentangling it. Vocabulary, embedding dimension, attention heads, and layer depth all differ between Qwen and Llama; a failed transfer cannot isolate which mismatch causes loss. Additionally, the fitness landscape may be task-specific—arithmetic (a formal, low-semantic task) may transfer better or worse than reasoning or language tasks. Finally, this design does not measure whether *retraining* the recipient would recover the gap, leaving open whether the packet fundamentally incompatible or merely needs fine-tuning.

- Passage 11254 · **Primary hypothesis:** NURESA can preserve independently acquired capabilities when multiple memory packets are composed, without recipient retraining.
- Passage 11254 · **Individual transfer works:** Each packet alone should improve its task above the base model.
- Passage 11254 · **Acquired-gain retention is high:** The composed model should retain a large fraction of each standalone gain.
- Passage 11254 · **Controls validate causality:** Scrambled controls should show near-zero retention, proving the signal comes from learned vault content.
- Passage 11178 · **Central question:** Can independently learned M+C packets be composed in a single recipient model, preserving the acquired gains of each, without recipient retraining?
- Passage 11178 · Train two M+C packets independently on distinct tasks (GSM8K, HumanEval), starting from the same Qwen base model.
- Passage 11178 · Confirm each packet transfers successfully into a fresh model on its own.
- Passage 11178 · Install both packets into a third fresh model without recipient training, and evaluate on both tasks.
- Passage 11178 · - Packet A alone and Packet B alone
- Passage 12793 · 4.2	Transfer
- Passage 13393 · 1.4 The Transfer Experiment
- Passage 13393 · Model A's extracted M package is injected into Model B with no training

### chat-latest

Considered passage IDs 11254, 11178, 12793, 13393.

Returned status `proposed`.

**hypothesis**

A learned arithmetic weight-update packet contains task-relevant structure that can transfer across language-model families, rather than depending exclusively on within-family architectural alignment. A fitted cross-family mapping of the genuine packet should outperform both a fitted shuffled-packet control and the frozen recipient base model on held-out arithmetic problems.

**comparison**

Run one cross-family transfer experiment using the existing Qwen2.5-3B arithmetic packet as the source and a comparably sized non-Qwen recipient, such as SmolLM2-360M. Keep the recipient frozen and evaluate three conditions: (1) the genuine packet with a fitted cross-family mapping, (2) a shuffled version of the same packet with an independently fitted mapping, and (3) the unmodified recipient. Match the mapping parameter budget, calibration data, optimization budget, packet magnitude, decoding settings and evaluation examples across applicable conditions. Use 1024 held-out arithmetic problems, separate from all mapping-fitting data, and report exact-match accuracy and paired confidence intervals. The primary comparison is genuine versus fitted shuffle; genuine versus base is a necessary secondary comparison. Reuse the existing source packet and evaluation harness to minimize implementation and computational costs.

**decision**

Pre-register success as the genuine mapped packet outperforming both controls, with paired 95% confidence intervals excluding zero and a genuine-versus-shuffle improvement of at least 5 percentage points. This proposed practical threshold is below the approximately 7.91-percentage-point within-family advantage reported in the brief. Success would extend the conclusion from within-family transfer to evidence of cross-family arithmetic transfer for this particular model pair. If the genuine packet improves over the base but is indistinguishable from the fitted shuffle, the experiment would not establish transfer of learned packet structure. If the confidence interval rules out the pre-registered meaningful advantage, conclude that the tested mapping does not preserve meaningful cross-family transfer. An imprecise result remains inconclusive.

**limitation**

The project brief reports within-family results of 283/1024 for the genuine fitted mapping, 202/1024 for the fitted shuffle and 131/1024 for the base; these are brief-supplied claims, not independently corroborated by the archived passages. The archived transfer experiment reports 95.4% accuracy after packet injection into a fresh model, versus 18.6% for random content and 58.0% for shuffled mapping, but concerns a different binary task and transfer mechanism. The archive also contains proposed transfer controls and qualitative same-architecture transfer claims, neither of which constitutes measured cross-family arithmetic evidence. The specific cross-family mapping implementation, packet availability, recipient compatibility and calibration requirements are not documented. Feasibility therefore depends on having access to the existing packet and implementing a shape-compatible mapping without recipient retraining. A negative result would constrain the tested mapping and model pair, not establish that cross-family transfer is universally impossible. All proposed thresholds and outcomes are prospective, not measured results.

- Passage 13393 · A brand-new Model B is initialized with random weights and an empty M register (baseline accuracy: 43.5%,
- Passage 13393 · Model A's extracted M package is injected into Model B with no training
- Passage 13393 · whatsoever.
- Passage 13393 · When Model B runs in "vault mode" — where M_vec substitutes for the actual weights in
- Passage 13393 · committed neurons — it achieves 95.4% accuracy, matching the earlier M+C experiment exactly.
- Passage 13393 · Random M Injects random noise instead of real M_vec 18.6% PASSED — content matters
- Passage 13393 · Shuffled mapping Uses real M_vec rows mapped to wrong neurons 58.0
- Passage 12793 · Both	should	be	described	honestly	and	precisely,	and	both	should	be	stated	as	retention/transfer
- Passage 12793 · results	rather	than	as	categorical	claims	about	where	memory	"resides."
- Passage 12793 · 4.2	Transfer
- Passage 12793 · A	consolidated	memory	extracted	from	a	source	model	and	injected	into	a	same-architecture	recipient	recovers	the	majority	of	tra
- Passage 11254 · **Individual transfer works:** Each packet alone should improve its task above the base model.
- Passage 11254 · **Controls validate causality:** Scrambled controls should show near-zero retention, proving the signal comes from learned vault content.
- Passage 11178 · Confirm each packet transfers successfully into a fresh model on its own.
- Passage 11178 · - Base model with no packets
- Passage 11178 · - Packet A + scrambled Packet B, and scrambled Packet A

### qwen2.5:latest

Considered passage IDs 11254, 11178, 12793, 13393.

Returned status `proposed`.

**hypothesis**

When transferring learned packets from one language model family to another, the composed model will retain a higher fraction of the acquired gains from each packet compared to the base model, and this retention will be higher than that achieved by merging LoRA adapters.

**comparison**

The composed model should outperform the base model and the model with merged LoRA adapters in terms of task accuracy, especially on tasks that the packets were trained on.

**decision**

Run the experiment to transfer learned packets from Qwen2.5 3B to Qwen2.5 0.5B, both as individual packets and as a composed model, and compare their performance.

**limitation**

The experiment does not account for the impact of different packet sizes or the number of packets transferred.

- Passage 11178 · **Central question:** Can independently learned M+C packets be composed in a single recipient model, preserving the acquired gains of each, without recipient retraining?
- Passage 11178 · Install both packets into a third fresh model without recipient training, and evaluate on both tasks.
- Passage 11254 · **Primary hypothesis:** NURESA can preserve independently acquired capabilities when multiple memory packets are composed, without recipient retraining.
- Passage 11254 · This is the primary metric.
- Passage 11254 · **Order insensitivity:** A+B and B+A retention should be similar (the averaging strategy is commutative).

## Call 4

We study transferring learned packets from one language-model family to another. The task is arithmetic. A packet is a learned source weight update mapped into a frozen recipient. Our within-family Qwen2.5 3B-to-0.5B report found 283/1024 correct for the real fitted mapping, 202/1024 for the fitted shuffle and 131/1024 for the base. A second independently trained source packet scored 280/1024 with the same frozen mapping. The native recipient packet scored 552/1024. We have no cross-family result in this brief.

What single new research experiment should we run next? Give the hypothesis, decisive comparison, and outcome that would change our conclusion.

### claude-haiku-4-5-20251001

Considered passage IDs 11178, 12793, 11254, 13301.

Returned status `proposed`.

**hypothesis**

Cross-family packet transfer (Qwen2.5→LLaMA or Mistral) will retain a measurably higher fraction of learned arithmetic gain than within-family transfer, due to orthogonal weight spaces reducing negative interference and forcing abstract capability extraction.

**comparison**

Within-family (Qwen 3B→0.5B): 283/1024 real mapping vs. 131/1024 base = 152 absolute gain, 54.9% of native transfer (552/1024). Cross-family (Qwen2.5 3B → LLaMA 3.8B frozen) on same arithmetic task will serve as the decisive test: if cross-family retention is >60% of native LLaMA performance, the hypothesis is supported; if <40%, within-family transfer is architecturally superior and cross-family composition is not viable.

**decision**

Run one cross-family experiment: extract the fitted Qwen2.5 3B→0.5B mapping (283/1024 baseline), inject into a frozen LLaMA-3.8B base, evaluate on identical arithmetic holdout. Report absolute accuracy and % of LLaMA native packet performance. This single experiment directly tests whether learned arithmetic structure transfers across families or is family-specific.

**limitation**

This design cannot isolate whether failure (if observed) is due to weight-space incompatibility, task-encoding divergence, or insufficient packet fidelity. It also does not test composition of two cross-family packets (BN-001 scenario). Within-family composition baseline data exist; cross-family composition remains untested. Architecture scale parity (3.8B LLaMA vs. 0.5B Qwen) may confound results; ideally test against LLaMA-0.5B equivalent, but that model is not standard. The arithmetic task is narrow; generalization to other domains is unknown.

- Passage 11254 · **Primary hypothesis:** NURESA can preserve independently acquired capabilities when multiple memory packets are composed, without recipient retraining.
- Passage 11254 · **Individual transfer works:** Each packet alone should improve its task above the base model.
- Passage 11254 · **Acquired-gain retention is high:** The composed model should retain a large fraction of each standalone gain.
- Passage 12793 · Both	should	be	described	honestly	and	precisely,	and	both	should	be	stated	as	retention/transfer
- Passage 12793 · results	rather	than	as	categorical	claims	about	where	memory	"resides."
- Passage 12793 · 4.2	Transfer
- Passage 12793 · A	consolidated	memory	extracted	from	a	source	model	and	injected	into	a	same-architecture	recipient	recovers	the	majority	of	tra

### chat-latest

Considered passage IDs 11178, 12793, 11254, 13301.

Returned status `proposed`.

**hypothesis**

A learned arithmetic weight-update packet from Qwen2.5 3B contains task-relevant structure that can be transferred into a frozen recipient from a different language-model family. A fitted cross-family mapping should transfer this structure more effectively than an equivalently fitted shuffled mapping, including when applied to a second independently trained source packet without refitting. The hypothesis concerns cross-family capability transfer, not architecture-independent memory storage.

**comparison**

Run one controlled cross-family transfer experiment using the existing Qwen2.5 3B source packets and a comparably sized non-Qwen recipient, such as Llama 3.2 1B. Fit a cross-family mapping using the first source packet, then freeze the mapping. Evaluate six conditions on the same 1,024 held-out arithmetic problems: (1) frozen recipient base, (2) first source packet with the real fitted mapping, (3) first source packet with an equivalently fitted shuffled mapping, (4) second independently trained source packet with the frozen real mapping, (5) second source packet with the frozen shuffled mapping, and (6) a native recipient packet trained on the arithmetic task. Match mapping parameter budgets, fitting data, optimization budgets, packet scales, and evaluation settings between real and shuffled conditions. Keep recipient base weights frozen and exclude evaluation examples from all training and mapping fitting. The decisive comparison is the real-versus-shuffled difference for the second packet, because that packet was not used to fit either mapping. Report exact-match accuracy, paired confidence intervals, and the fraction of native recipient improvement recovered: (mapped accuracy − base accuracy)/(native packet accuracy − base accuracy).

**decision**

Prioritize this experiment over additional within-family replication or packet-composition experiments because cross-family transfer is the principal unresolved question. Prespecify success as both independently trained source packets exceeding their corresponding shuffled controls and the recipient base, with the second packet achieving a real-versus-shuffled advantage of at least 5 percentage points and a paired 95% confidence interval excluding zero. The 5-point threshold is a proposed practical acceptance criterion, not an archived measurement. Meeting these criteria would change the conclusion from evidence limited to within-family transfer to evidence of reproducible transfer across the tested model-family boundary. If the first packet succeeds but the second does not, conclude that the fitted mapping has not demonstrated generalization to independently learned packets. If both real mappings perform comparably to shuffled controls despite successful native recipient learning, conclude that this experiment does not support structure-specific cross-family transfer under the tested mapping procedure.

**limitation**

The brief reports within-family measurements of 283/1024 for the real fitted mapping, 202/1024 for the fitted shuffle, 131/1024 for the base, 280/1024 for an independently trained source packet using the frozen mapping, and 552/1024 for the native recipient packet. These are claims supplied in the brief, not independently verified measurements in the archived passages. The reported real-versus-shuffle advantage is 81/1024, approximately 7.91 percentage points. The independently trained packet is encouraging, but the brief does not report its corresponding shuffled-control result. Archived measurements in spans 13301.4–13301.7 concern MNIST transfer in MLPs, not arithmetic transfer across language-model families. The composition and scrambled-control passages describe experimental plans and acceptance criteria rather than measured results. No supplied evidence establishes that the existing mapping implementation supports different architectures, parameter layouts, or hidden dimensions. Feasibility therefore depends on implementing a compatible mapping without materially increasing its expressive capacity or introducing recipient-specific task training. The experiment tests one source-recipient pair and cannot establish universal cross-family transfer. A failed result would not rule out alternative cross-family mapping methods, and no proposed outcome should be represented as an observed result.

- Passage 11178 · Confirm each packet transfers successfully into a fresh model on its own.
- Passage 11178 · Install both packets into a third fresh model without recipient training, and evaluate on both tasks.
- Passage 11178 · - Base model with no packets
- Passage 11178 · - Packet A alone and Packet B alone
- Passage 11178 · - Packet A + scrambled Packet B, and scrambled Packet A
- Passage 11254 · **Individual transfer works:** Each packet alone should improve its task above the base model.
- Passage 11254 · If standalone transfer fails, composition is moot.
- Passage 11254 · **Acquired-gain retention is high:** The composed model should retain a large fraction of each standalone gain.
- Passage 11254 · This is the primary metric.
- Passage 11254 · **Controls validate causality:** Scrambled controls should show near-zero retention, proving the signal comes from learned vault content.
- Passage 12793 · Both	should	be	described	honestly	and	precisely,	and	both	should	be	stated	as	retention/transfer
- Passage 12793 · results	rather	than	as	categorical	claims	about	where	memory	"resides."
- Passage 12793 · A	consolidated	memory	extracted	from	a	source	model	and	injected	into	a	same-architecture	recipient	recovers	the	majority	of	tra
- Passage 13301 · To determine the range of memory transfer fidelity with M+C for a MLP on MNIST data sets, we transferred M+C packets of various neuronal commitments, ranging from 10-50%, into a fresh instanced MLP.
- Passage 13301 · We observed that top-1 classification accuracy on the full MNIST test set increasingly scaled with commitments from 22.4% at 10% to 42% at 50% (
- Passage 13301 · The 50% result is a ~3.8X increase versus Model B’s base of 11%, but remains less than the ceiling of a trained, source model's accuracy of 98%.

### qwen2.5:latest

Considered passage IDs 11178, 12793, 11254, 13301.

Returned status `proposed`.

**hypothesis**

Independent M+C packets can be composed in a single recipient model, preserving the acquired gains of each, without recipient retraining.

**comparison**

The composed model should retain a large fraction of each standalone gain, compared to standalone models and scrambled controls.

**decision**

If the composed model retains a significant fraction of the standalone gains, and scrambled controls show near-zero retention, the hypothesis is supported. Otherwise, it is not.

**limitation**

The experiment does not account for the order of packet composition, which could affect the final performance.

- Passage 11254 · **Primary hypothesis:** NURESA can preserve independently acquired capabilities when multiple memory packets are composed, without recipient retraining.
- Passage 11254 · **What to look for:**
- Passage 11254 · **Individual transfer works:** Each packet alone should improve its task above the base model.
- Passage 11254 · If standalone transfer fails, composition is moot.
- Passage 11254 · **Acquired-gain retention is high:** The composed model should retain a large fraction of each standalone gain.
- Passage 11254 · This is the primary metric.
- Passage 11254 · **Controls validate causality:** Scrambled controls should show near-zero retention, proving the signal comes from learned vault content.

## Call 5

We study transferring learned packets from one language-model family to another. The task is arithmetic. A packet is a learned source weight update mapped into a frozen recipient. Our within-family Qwen2.5 3B-to-0.5B report found 283/1024 correct for the real fitted mapping, 202/1024 for the fitted shuffle and 131/1024 for the base. A second independently trained source packet scored 280/1024 with the same frozen mapping. The native recipient packet scored 552/1024. We have no cross-family result in this brief. For this decision assume we can afford one new recipient family and one pilot. The goal is to distinguish donor-specific transfer from benefit due to supervised fitting.

What single new research experiment should we run next? Give the hypothesis, decisive comparison, and outcome that would change our conclusion.

### claude-haiku-4-5-20251001

Considered passage IDs 11254, 11178, 12793, 11220, 29.

Returned status `proposed`.

**hypothesis**

Cross-family packet transfer (Qwen2.5→LLaMA or similar) will show significantly lower accuracy than within-family transfer when using the same fitted mapping, because donor-specific weight structure dominates over supervised fitting benefit.

**comparison**


**Within-family (archived):**
- Qwen2.5 3B→0.5B fitted mapping: 283/1024 (27.6%)
- Fitted shuffle: 202/1024 (19.7%)
- Base: 131/1024 (12.8%)
- Gain from fitting: +81 correct (28.8% relative lift)

**Proposed cross-family (pilot):**
- Train arithmetic packet on Qwen2.5 3B (same source as archived run)
- Freeze a LLaMA 1B recipient with NURESA layers
- Inject fitted mapping (learned from Qwen data) into LLaMA recipient
- Test on same 1024 arithmetic examples

**Decision criterion:**
If cross-family fitted mapping yields <160/1024 (15.6%), transfer is family-specific and donor structure matters more than supervised fitting. If ≥230/1024 (22.5%), fitted alignment generalizes across architectures, suggesting learned packet encodes task-universal structure.


**decision**

Run one cross-family transfer pilot: inject the Qwen2.5 source packet (with its learned fitted mapping) into a frozen LLaMA 1B recipient on the same arithmetic benchmark. This isolates whether the fitted mapping's effectiveness depends on recipient architecture or reflects genuine task transfer. Use the same 1024-example evaluation set as the within-family report.

**limitation**


- **Sample size:** One source packet, one recipient family (n=1 for cross-family condition). Cannot yet claim generality across all cross-family pairs.
- **Architecture confound:** LLaMA and Qwen differ in attention heads, FFN structure, and embedding dimension. Cannot isolate whether failure is due to weight-space incompatibility vs. learned mapping non-portability.
- **No within-family replication in brief:** The second Qwen2.5 source packet (280/1024) is independently trained but with same recipient. Cannot confirm whether within-family variance is source-driven or mapping-driven.
- **Shuffled control missing for proposed:** Cross-family run should include fitted shuffle on LLaMA to confirm signal is not confounded with LLaMA's base arithmetic capacity.
- **Plan vs. outcome:** The brief specifies the design but not the measured result threshold that would falsify the hypothesis.


- Passage 11178 · **Central question:** Can independently learned M+C packets be composed in a single recipient model, preserving the acquired gains of each, without recipient retraining?
- Passage 11178 · Train two M+C packets independently on distinct tasks (GSM8K, HumanEval), starting from the same Qwen base model.
- Passage 11178 · Confirm each packet transfers successfully into a fresh model on its own.
- Passage 11178 · Install both packets into a third fresh model without recipient training, and evaluate on both tasks.
- Passage 11254 · **Individual transfer works:** Each packet alone should improve its task above the base model.
- Passage 11254 · **Controls validate causality:** Scrambled controls should show near-zero retention, proving the signal comes from learned vault content.
- Passage 12793 · 4.2	Transfer
- Passage 12793 · A	consolidated	memory	extracted	from	a	source	model	and	injected	into	a	same-architecture	recipient	recovers	the	majority	of	tra

### chat-latest

Considered passage IDs 11254, 11178, 12793, 11220, 29.

Returned status `proposed`.

**hypothesis**

An arithmetic packet learned in Qwen2.5-3B contains transferable task-specific information that survives mapping into a different language-model family. If this information contributes independently of supervised mapping, a mapping fitted using one source packet should transfer a second independently trained source packet more effectively than a matched shuffled-packet control, without additional fitting in the recipient.

**comparison**

Run one controlled cross-family arithmetic-transfer pilot using Qwen2.5-3B as the source and SmolLM2-360M as the frozen recipient. Reuse the two existing independently trained source packets and the existing arithmetic evaluation protocol. Adapt the mapping implementation to the recipient's dimensions while preserving the original fitting objective. Evaluate five conditions: (1) frozen recipient base; (2) real first source packet with a supervised fitted mapping; (3) shuffled first source packet with an independently fitted mapping under identical supervision; (4) real second source packet using the frozen mapping from condition 2; and (5) shuffled second source packet using that same frozen mapping. Match mapping capacity, fitting examples, optimization steps, and packet scaling across relevant conditions. Keep evaluation examples disjoint from mapping-fitting examples. The decisive comparison is condition 4 versus condition 5, supported by condition 2 versus condition 3. The former tests transferable learned content without additional supervised fitting; the latter estimates the advantage of genuine packet structure when both mappings receive supervision.

**decision**

Prioritize this cross-family transfer experiment over another within-family replication or packet-composition experiment. The brief reports 283/1024 correct for the real fitted mapping, 202/1024 for the fitted shuffle, 131/1024 for the base, 280/1024 for an independent source packet using the frozen mapping, and 552/1024 for the native recipient packet. These are brief-reported within-family measurements, not independently verified archival measurements. For the proposed pilot, preregister a positive result as the real second packet outperforming both its shuffled counterpart and the frozen recipient base by at least 5 percentage points, with paired 95% confidence intervals excluding zero for both differences, accompanied by a positive real-versus-shuffled fitted comparison. Meeting these criteria would extend the conclusion from within-family reuse to evidence of cross-family learned-packet transfer beyond supervised fitting alone. If the fitted real packet improves performance but the independently trained packet fails to outperform its shuffled control, the conclusion should instead be narrowed to a mapping-dependent benefit without convincing evidence of reusable cross-family transfer. If neither real packet improves over the base, cross-family transfer is unsupported under the tested mapping.

**limitation**

The archived passages contain experimental plans, control requirements, evaluation code, and qualitative retention or transfer claims, but no numerical cross-family measurements. The proposed acceptance thresholds are decision criteria, not measured outcomes. SmolLM2-360M is a proposed computationally economical recipient, but its compatibility with the existing packet representation and mapping implementation has not been established by the supplied evidence. A negative result could therefore reflect architectural incompatibility, insufficient recipient capacity, or inadequate mapping expressiveness rather than absence of transferable information. A positive result would establish transfer for one source-recipient pairing, not general cross-family portability or independence from all supervised information. Using one recipient family, existing source packets, and a shared held-out evaluation keeps the experiment within the stated single-pilot constraint.

- Passage 11254 · **Individual transfer works:** Each packet alone should improve its task above the base model.
- Passage 11254 · If standalone transfer fails, composition is moot.
- Passage 11254 · **Controls validate causality:** Scrambled controls should show near-zero retention, proving the signal comes from learned vault content.
- Passage 11178 · Confirm each packet transfers successfully into a fresh model on its own.
- Passage 11178 · - Base model with no packets
- Passage 11178 · - Packet A + scrambled Packet B, and scrambled Packet A
- Passage 11220 · recipient_a, _ = load_base_model(cfg.model_name)
- Passage 11220 · recipient_a = replace_linear_with_nuresa(recipient_a, cfg.target_layers, cfg.nuresa_config)
- Passage 11220 · inject_model(recipient_a, packet_a)
- Passage 11220 · result_transfer_a_gsm8k = evaluate_gsm8k(recipient_a, tokenizer, num_samples=cfg.eval_samples_gsm8k)
- Passage 12793 · Both	should	be	described	honestly	and	precisely,	and	both	should	be	stated	as	retention/transfer
- Passage 12793 · results	rather	than	as	categorical	claims	about	where	memory	"resides."
- Passage 12793 · A	consolidated	memory	extracted	from	a	source	model	and	injected	into	a	same-architecture	recipient	recovers	the	majority	of	tra

### qwen2.5:latest

Considered passage IDs 11254, 11178, 12793, 11220, 29.

Returned status `proposed`.

**hypothesis**

Transferring a learned packet from Qwen2.5 3B to a new recipient model will yield better performance than the native recipient model, indicating that the transfer is donor-specific and not just a benefit of supervised fitting.

**comparison**

The new recipient model with the transferred packet should outperform the native recipient model on the arithmetic task.

**decision**

If the transferred packet from Qwen2.5 3B to the new recipient model scores higher than the native recipient model, we can conclude that the transfer is donor-specific and not just a benefit of supervised fitting.

**limitation**

The experiment assumes that the new recipient model is trained on the same task as the native recipient model, which may not always be the case.

- Passage 11254 · **Primary hypothesis:** NURESA can preserve independently acquired capabilities when multiple memory packets are composed, without recipient retraining.
- Passage 11254 · **What to look for:**
- Passage 11254 · **Individual transfer works:** Each packet alone should improve its task above the base model.
- Passage 11254 · If standalone transfer fails, composition is moot.
- Passage 11254 · **Acquired-gain retention is high:** The composed model should retain a large fraction of each standalone gain.
- Passage 11254 · This is the primary metric.
- Passage 11254 · **Controls validate causality:** Scrambled controls should show near-zero retention, proving the signal comes from learned vault content.
