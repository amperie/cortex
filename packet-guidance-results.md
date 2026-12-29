# Packet-transfer guidance comparison

Saved ingest `ingest_20261228_195102_b230fb10`. All three runs used the same five cumulative briefs. The provider was pinned per call. Quotes below were reopened through Cortex MCP and checked against the source passage. A matching quote establishes provenance. The proposed designs and thresholds are model judgments.

## Call 1

We study transferring learned packets from one language-model family to another.

What single new research experiment should we run next? Give the hypothesis, decisive comparison, and outcome that would change our conclusion.

### local

Considered passages 13713, 13703, 12028, 13379, 13411.

Model `qwen2.5:latest`. Status `proposed`.

**hypothesis**

Transferring learned packets between models of different architectures will result in similar performance improvements as seen in models of the same architecture, but with reduced training time and data access requirements.

**comparison**

We will compare the performance of a target model after receiving a transferred packet from a source model of a different architecture to the performance of a target model that has undergone full retraining from scratch or received a transferred packet from a source model of the same architecture.

**decision**

If the transferred packet from a different architecture results in performance improvements comparable to those seen with the same architecture, it will support the hypothesis. If not, it will indicate that architecture compatibility is a significant factor in the effectiveness of transferred packets.

**limitation**

The limitation is that the experiment will only be conducted with a limited set of architectures and packet sizes, which may not generalize to all possible model architectures and packet types. Additionally, the experiment will not address the issue of catastrophic forgetting or privacy protection, which are mentioned as open research questions.

- Passage 13703 (Unassigned, part 1) — "y packet can be installed in another model of the same architecture, enabling it to acquire learned capabilities without additional training, access to the original training data, or gradient updates."

### openai

Considered passages 13713, 13703, 12028, 13379, 13411.

Cortex returned no experiment. Inference receipt: invalid output.

### anthropic

Considered passages 13713, 13703, 12028, 13379, 13411.

Cortex returned no experiment. Inference receipt: invalid output.

## Call 2

We study transferring learned packets from one language-model family to another. The task is arithmetic. A packet is a learned source weight update mapped into a frozen recipient.

What single new research experiment should we run next? Give the hypothesis, decisive comparison, and outcome that would change our conclusion.

### local

Considered passages 11254, 11341, 11428, 11515, 13385, 302.

Cortex returned no experiment. Inference receipt: invalid output.

### openai

Considered passages 11254, 11341, 11428, 11515, 13385, 302.

Model `chat-latest`. Status `insufficient`.

**hypothesis**

A learned arithmetic weight-update packet contains task-specific information that can improve arithmetic performance in a frozen recipient from a different language-model family, rather than merely producing a beneficial parameter perturbation. This is an untested hypothesis, not an archived finding.

**comparison**

The candidate experiment would compare four conditions on the same held-out arithmetic dataset: (1) frozen recipient without a packet, (2) recipient with the mapped learned arithmetic packet, (3) recipient with a scrambled packet preserving update magnitude and sparsity, and (4) recipient with a mapped, norm-matched random update. Keep the mapping procedure, injection locations, evaluation prompts, decoding settings, and update strength fixed across applicable conditions. Independently verify that the original packet improves arithmetic performance in its source model. Use exact-match arithmetic accuracy as the primary metric and paired bootstrap confidence intervals to quantify differences.

**decision**

Evidence supporting cross-family transfer would require the learned packet to outperform both the frozen recipient and the perturbation controls by a prespecified practically meaningful accuracy margin, with confidence intervals excluding zero. If the scrambled or random controls produce comparable improvements, the task-specific transfer explanation would lose support. If the source packet works but the mapped recipient packet does not, conclude that transfer has not been demonstrated for the tested mapping and model pair, rather than that cross-family transfer is universally impossible.

**limitation**

The archive contains proposed evaluation criteria and follow-up experiments, but no measured arithmetic-transfer results. In particular, it does not identify a validated arithmetic packet, a specific cross-family source-recipient pair, an implemented mapping procedure, or baseline and control performance. Consequently, the candidate experiment cannot be established as a genuinely new, feasible next experiment grounded in measured archived observations. The minimum additional evidence needed is a documented standalone arithmetic-packet experiment with numerical results, the source and recipient architectures, and the available mapping implementation. The four repeated BN-001 passages describe the same proposed criteria and do not constitute independent empirical evidence.

- Passage 11254 (Unassigned, part 51) — "If standalone transfer fails, composition is moot."
- Passage 11254 (Unassigned, part 51) — "Scrambled controls should show near-zero retention"
- Passage 13385 (Unassigned, part 5) — "Recipient differs from donor base"
- Passage 13385 (Unassigned, part 5) — "GSM8K packet tested on SVAMP\nor ASDiv"
- Passage 13385 (Unassigned, part 5) — "Scale and same-size limitation"

### anthropic

Considered passages 11254, 11341, 11428, 11515, 13385, 302.

Cortex returned no experiment. Inference receipt: invalid output.

## Call 3

We study transferring learned packets from one language-model family to another. The task is arithmetic. A packet is a learned source weight update mapped into a frozen recipient. Our within-family Qwen2.5 3B-to-0.5B report found 283/1024 correct for the real fitted mapping, 202/1024 for the fitted shuffle and 131/1024 for the base.

What single new research experiment should we run next? Give the hypothesis, decisive comparison, and outcome that would change our conclusion.

### local

Considered passages 11254, 11341, 11428, 11515, 13385.

Model `qwen2.5:latest`. Status `proposed`.

**hypothesis**

Composing arithmetic packets from Qwen2.5 3B into Qwen2.0 0.5B will result in a model that performs better on arithmetic tasks than the base Qwen2.0 0.5B model, and the composed model will retain a significant portion of the standalone gains from individual arithmetic packets.

**comparison**

The composed model's performance on arithmetic tasks will be compared to the performance of the base Qwen2.0 0.5B model and the performance of a model that has received only one arithmetic packet transfer.

**decision**

If the composed model outperforms both the base model and the model with only one packet transfer, the hypothesis is supported. If the composed model does not show a significant improvement, the hypothesis is refuted.

**limitation**

The limitation is that the results may not generalize to other tasks or other model sizes. The experiment is specific to arithmetic tasks and the size difference between Qwen2.5 3B and Qwen2.0 0.5B.

- Passage 11254 (Unassigned, part 51) — "1. **Individual transfer works:** Each packet alone should improve its task above the base model. If standalone transfer fails, composition is moot."
- Passage 11341 (Unassigned, part 51) — "1. **Individual transfer works:** Each packet alone should improve its task above the base model. If standalone transfer fails, composition is moot."
- Passage 11428 (Unassigned, part 51) — "1. **Individual transfer works:** Each packet alone should improve its task above the base model. If standalone transfer fails, composition is moot."
- Passage 11515 (Unassigned, part 51) — "1. **Individual transfer works:** Each packet alone should improve its task above the base model. If standalone transfer fails, composition is moot."

### openai

Considered passages 11254, 11341, 11428, 11515, 13385.

Model `chat-latest`. Status `proposed`.

**hypothesis**

A learned arithmetic packet from Qwen2.5-3B can produce a measurable, structure-dependent accuracy improvement when mapped into a frozen recipient from a different model family, such as Pythia-410M. The reported within-family measurements motivate but do not establish this hypothesis: the real fitted mapping achieved 283/1024 correct (27.64%), the fitted shuffle achieved 202/1024 (19.73%), and the base achieved 131/1024 (12.79%). The real mapping therefore exceeded the fitted shuffle by 81 correct answers, approximately 7.91 percentage points. Cross-family preservation of this advantage is an untested prediction.

**comparison**

Run one controlled cross-family arithmetic transfer experiment using the existing Qwen2.5-3B packet and a frozen Pythia-410M recipient. Compare three conditions: (1) the unmodified recipient, (2) the real packet transferred through a fitted cross-family mapping, and (3) shuffled versions of the same packet transferred through independently fitted mappings. Use five predetermined shuffle seeds, preserving source tensor shapes and value distributions while destroying learned positional structure. Match mapping parameter budgets, fitting objectives, calibration examples, optimization steps, recipient layer coverage, and applied update norms between real and shuffled conditions. Align heterogeneous architectures through compatible functional components and shared text calibration rather than assuming identical tensor layouts or token IDs. Freeze all recipient parameters throughout mapping fitting and evaluation; do not train a recipient arithmetic adapter. Evaluate every condition on the same 1024 held-out arithmetic problems, provided they were excluded from packet training and mapping calibration. Otherwise, construct an equivalent fresh test set. Use identical prompts, decoding settings, and exact-match numerical scoring. The primary endpoint is the paired accuracy difference between the real fitted mapping and the mean fitted-shuffle control; improvement over the frozen base is a necessary secondary endpoint.

**decision**

Pre-register a minimum meaningful improvement of 5 percentage points over both the frozen base and the mean fitted-shuffle control. Use paired bootstrap confidence intervals over test problems and report results separately for every shuffle seed. Evidence for cross-family transfer requires both observed improvements to reach the pre-registered threshold, with both 95% confidence intervals excluding zero and a consistent advantage across shuffle seeds. If the real mapping improves over the base but not over the fitted shuffle, the conclusion changes to: mapping or generic update effects may explain the improvement, and learned packet structure has not demonstrated cross-family transfer. If neither mapped condition improves over the base, conclude that this mapping method has not demonstrated useful cross-family transfer for the tested pair. If uncertainty remains substantial, classify the result as inconclusive rather than evidence of impossibility.

**limitation**

The archived passages prioritize standalone transfer, scrambled controls, and recipient differences, but they do not report measured cross-family transfer. The supplied within-family results are the only quantitative baseline provided. Pythia-410M is a proposed recipient, not an archived successful target. Architecture and tokenizer differences may complicate mapping, and a negative result cannot distinguish universally non-transferable arithmetic knowledge from limitations of the chosen alignment method. A positive result would establish evidence only for this model pair, arithmetic task, and mapping protocol—not general cross-family capability transfer. The proposed significance criteria, effect threshold, and recipient are experimental design choices, not measured findings.

- Passage 11254 (Unassigned, part 51) — "Each packet alone should improve its task above the base model."
- Passage 11254 (Unassigned, part 51) — "Controls validate causality"
- Passage 13385 (Unassigned, part 5) — "Recipient differs from donor base"
- Passage 13385 (Unassigned, part 5) — "\"Memorization, not capability\""
- Passage 13385 (Unassigned, part 5) — "Scale and same-size limitation"

### anthropic

Considered passages 11254, 11341, 11428, 11515, 13385.

Cortex returned no experiment. Inference receipt: invalid output.

## Call 4

We study transferring learned packets from one language-model family to another. The task is arithmetic. A packet is a learned source weight update mapped into a frozen recipient. Our within-family Qwen2.5 3B-to-0.5B report found 283/1024 correct for the real fitted mapping, 202/1024 for the fitted shuffle and 131/1024 for the base. A second independently trained source packet scored 280/1024 with the same frozen mapping. The native recipient packet scored 552/1024. We have no cross-family result in this brief.

What single new research experiment should we run next? Give the hypothesis, decisive comparison, and outcome that would change our conclusion.

### local

Considered passages 11178, 11256, 11343, 11430, 291, 302.

Model `qwen2.5:latest`. Status `proposed`.

**hypothesis**

Independent skill packets (M+C) trained on distinct tasks can be transferred to a single recipient model without retraining, and the recipient model will maintain or improve its performance on both tasks.

**comparison**

The performance of the recipient model with both packets installed will be compared to the performance of the recipient model with each packet installed individually and the base model with no packets.

**decision**

If the recipient model with both packets installed performs better or at least as well as the models with individual packets, the hypothesis is supported. If the performance is significantly worse, the hypothesis is refuted.

**limitation**

The experiment does not account for the impact of packet scrambling or the use of LoRA adapters, which could provide additional insights but are outside the scope of this experiment.

- Passage 11178 (Unassigned, part 1) — "Can independently learned M+C packets be composed in a single recipient model, preserving the acquired gains of each, without recipient retraining?"
- Passage 11256 (Unassigned, part 1) — "Can independently learned M+C packets be composed in a single recipient model, preserving the acquired gains of each, without recipient retraining?"
- Passage 11343 (Unassigned, part 1) — "Can independently learned M+C packets be composed in a single recipient model, preserving the acquired gains of each, without recipient retraining?"
- Passage 11430 (Unassigned, part 1) — "Can independently learned M+C packets be composed in a single recipient model, preserving the acquired gains of each, without recipient retraining?"

### openai

Considered passages 11178, 11256, 11343, 11430, 291, 302.

Model `chat-latest`. Status `proposed`.

**hypothesis**

An arithmetic packet learned in Qwen2.5-3B contains task-relevant weight-update structure that can be transferred into a frozen recipient from a different model family through a fitted mapping. The predicted effect is that a correctly mapped packet will outperform both the recipient base and an equivalently fitted shuffled-packet control, including when a second independently trained source packet is installed using the same frozen mapping. This remains untested across model families. The measured within-family results reported in the brief are 283/1024 for the real fitted mapping, 202/1024 for the fitted shuffle, 131/1024 for the base, 280/1024 for the independently trained second packet, and 552/1024 for the native recipient packet. These results motivate, but do not establish, cross-family transfer.

**comparison**

Run one controlled cross-family arithmetic transfer experiment using the existing Qwen2.5-3B source packets and a Llama-3.2-1B base recipient. Adapt the existing mapping procedure to compatible transformer weight-update blocks, accounting for differences in layer count and tensor dimensions. Fit the mapping using only the first source packet and a dedicated calibration split, then freeze it. Evaluate on the same untouched 1,024-item arithmetic test set under six conditions: (1) unmodified recipient base; (2) real first source packet with fitted mapping; (3) shuffled first source packet with independently fitted mapping; (4) independently trained second source packet using the frozen real mapping without refitting; (5) shuffled second source packet using the same frozen real mapping; and (6) a native arithmetic packet trained directly for the recipient. Use multiple shuffle seeds, preserve packet update norms and tensor dimensions, and match mapping capacity, calibration data, optimization budget, and hyperparameter-selection procedures between real and fitted-shuffle conditions. Keep recipient base weights frozen throughout. Use identical prompts, deterministic decoding, and answer scoring. Report exact-match accuracy, paired accuracy differences, and confidence intervals. Reusing the existing source packets and evaluation harness keeps the experiment computationally bounded.

**decision**

Conclude that cross-family packet transfer is supported for this specific model pair only if both independently trained real packets outperform the unmodified recipient and their corresponding shuffled controls, with paired 95% confidence intervals excluding zero after correction for the prespecified comparisons. Additionally, preregister a practical minimum advantage of 5 percentage points over the corresponding shuffle control, approximately 52 additional correct answers out of 1,024. The second packet is particularly decisive because its successful transfer would demonstrate that the mapping generalizes beyond the packet used to fit it. If the first packet succeeds but the second fails, conclude that packet-specific fitting may be responsible rather than reusable cross-family transfer. If real and shuffled packets perform similarly, conclude that the experiment provides no evidence that learned source structure contributes beyond mapping optimization. If neither real packet improves over the base while the native packet succeeds, the tested cross-family mapping is unsupported despite the recipient's demonstrated capacity to acquire the arithmetic skill.

**limitation**

The supplied archived passages describe proposed within-family packet experiments and controls, not measured cross-family results. The numerical within-family observations come from the project brief rather than passage-level experimental records. The exact existing mapping implementation and calibration protocol are not supplied, so their compatibility with Llama must be verified before execution. A successful result would establish transfer for one source-recipient pair and one arithmetic benchmark, not universal model-family interoperability or architecture-independent skill representations. A failed result would reject the tested mapping approach under the specified conditions, not establish that cross-family transfer is impossible. The native recipient packet is a reference for achievable task acquisition, not a guaranteed performance ceiling.

- Passage 11178 (Unassigned, part 1) — "Train two M+C packets independently on distinct tasks (GSM8K, HumanEval), starting from the same Qwen base model."
- Passage 11178 (Unassigned, part 1) — "Confirm each packet transfers successfully into a fresh model on its own."
- Passage 11178 (Unassigned, part 1) — "without recipient training"
- Passage 11256 (Unassigned, part 1) — "Base model with no packets"
- Passage 11343 (Unassigned, part 1) — "Packet A + scrambled Packet B, and scrambled Packet A"

### anthropic

Considered passages 11178, 11256, 11343, 11430, 291, 302.

Cortex returned no experiment. Inference receipt: invalid output.

## Call 5

We study transferring learned packets from one language-model family to another. The task is arithmetic. A packet is a learned source weight update mapped into a frozen recipient. Our within-family Qwen2.5 3B-to-0.5B report found 283/1024 correct for the real fitted mapping, 202/1024 for the fitted shuffle and 131/1024 for the base. A second independently trained source packet scored 280/1024 with the same frozen mapping. The native recipient packet scored 552/1024. We have no cross-family result in this brief. For this decision assume we can afford one new recipient family and one pilot. The goal is to distinguish donor-specific transfer from benefit due to supervised fitting.

What single new research experiment should we run next? Give the hypothesis, decisive comparison, and outcome that would change our conclusion.

### local

Considered passages 11254, 11341, 11428, 11515, 163.

Model `qwen2.5:latest`. Status `proposed`.

**hypothesis**

Transferring a learned packet from Qwen2.5 3B to a new recipient model family will yield better performance than the base model but less than the native model from the same family.

**comparison**

The new recipient model with the transferred packet vs. the base model and the native model from the same family.

**decision**

If the transferred packet model scores between the base and the native model, it supports the hypothesis that the transfer is donor-specific and not just a general improvement. If it scores significantly lower than the base model, it suggests the transfer is not effective. If it scores significantly higher than the base model but lower than the native model, it confirms the hypothesis.

**limitation**

The experiment is limited by the assumption that the new recipient model family is available and that the transfer process is feasible. The results may vary based on the specific characteristics of the new recipient model family.

- Passage 11254 (Unassigned, part 51) — "1. **Individual transfer works:** Each packet alone should improve its task above the base model. If standalone transfer fails, composition is moot."

### openai

Considered passages 11254, 11341, 11428, 11515, 163.

Model `chat-latest`. Status `proposed`.

**hypothesis**

Run one controlled cross-family arithmetic-transfer pilot from Qwen2.5 3B into a comparably sized non-Qwen recipient, such as SmolLM2 360M, subject to a preliminary mapping-compatibility check. The hypothesis is that learned donor-packet structure contains arithmetic-relevant information that survives cross-family mapping and produces gains beyond those attributable to supervised mapping alone. The supplied within-family measurements motivate this hypothesis: real fitted mapping achieved 283/1024 correct, fitted shuffle achieved 202/1024, and the frozen base achieved 131/1024. A second independently trained source packet achieved 280/1024 using the same frozen mapping. The native recipient packet achieved 552/1024. These are measured within-family results, not evidence of cross-family transfer.

**comparison**

Use one new recipient family, one fixed mapping parameterization, and a shared arithmetic fitting dataset with a disjoint 1024-example evaluation set. Compare six conditions within the same pilot: (1) frozen recipient base; (2) first real donor packet with supervised fitted mapping; (3) shuffled donor packet with independently fitted mapping, preserving layerwise dimensions, norms and weight distributions while disrupting learned structure; (4) structure-matched random donor packet with independently fitted mapping; (5) second independently trained real donor packet applied through the frozen mapping learned in condition 2, without refitting; and (6) a native arithmetic packet trained directly for the new recipient as a capability reference. Keep recipient base weights frozen. Match mapping capacity, initialization protocol, fitting examples, optimization steps, hyperparameter-selection budget and effective update scale across fitted conditions. Use a small preregistered set of control seeds to reduce dependence on a favorable shuffle or random initialization. The primary comparison is real fitted mapping against the strongest fitted negative control. The independent second-packet condition tests whether the learned mapping generalizes beyond the particular donor packet used during fitting. Report exact-answer accuracy, absolute improvement over base, improvement over fitted controls and paired bootstrap confidence intervals.

**decision**

Preregister a minimum practically meaningful donor-specific advantage of 5 percentage points, approximately 52 additional correct answers out of 1024. Conclude that this pilot supports donor-specific cross-family transfer only if the first real packet exceeds both fitted negative controls by at least this margin, the paired confidence intervals exclude zero after accounting for the primary comparisons, and the second independently trained packet retains a positive advantage over the fitted negative controls without mapping refitting. If fitted shuffle or random controls match the real packet, revise the interpretation toward supervised fitting rather than donor-specific transfer. If only the first real packet succeeds, interpret the result as potentially packet-specific fitting rather than reusable transfer. If the native recipient packet succeeds but all transferred conditions fail, conclude that the tested cross-family mapping has not demonstrated transfer. If the native packet also fails, treat the pilot as inconclusive because recipient capability or experimental setup may be limiting.

**limitation**

The supplied brief contains no measured cross-family results. The archived passages support standalone capability testing and scrambled controls as experimental principles, but provide no demonstrated cross-family mapping method, architecture-compatibility result or relevant numerical measurements. The numerical observations above come exclusively from the supplied project brief. The proposed recipient and decision threshold are prospective choices. A compatibility check must establish that a fixed, capacity-controlled mapping between donor and recipient update tensors is implementable without introducing an unrestricted trainable recipient update. A successful result would establish evidence only for the tested donor-recipient pair, arithmetic distribution and mapping procedure; it would not establish general cross-family transfer or prove that supervised fitting contributes nothing. A negative result would not rule out alternative cross-family mappings.

- Passage 11254 (Unassigned, part 51) — "Each packet alone should improve its task above the base model."
- Passage 11254 (Unassigned, part 51) — "If standalone transfer fails, composition is moot."
- Passage 11254 (Unassigned, part 51) — "Scrambled controls should show near-zero retention"
- Passage 11254 (Unassigned, part 51) — "without recipient retraining"

### anthropic

Considered passages 11254, 11341, 11428, 11515, 163.

Cortex returned no experiment. Inference receipt: invalid output.
