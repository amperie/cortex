# Historical holdout · NURESA · Donor signal versus fitting

## Context 1

How should we test whether the gain in a frozen recipient comes from information carried by the donor rather than from learning the mapping?

### ordinary

20 passages. First three in returned order.

1. **NURESA/docs/inference_transfer_replication.md** · 125 · fullText

    # Large-to-small fixed 5% replication Configuration: `configs/projection_transfer/inference_replication.yaml`. This tests whether the earlier Qwen2.5 3B to 0.5B inference-map gain survives more mapping seeds and a larger benchmark. Neither model is trained. The donor packet contains the pretrained FFN function, not a fine-tuning delta. Five predeclared mapping seeds (42–46) bootstrap whole questions from the saved 256 paired prompt-activation fitting examples. Source and recipient token rows stay paired. Each seed refits low-rank maps, choosing rank and ridge penalty on the same independent 64 activation-validation prompts. Model seed stays 42. These are conditional resampling replicates, not five new independent datasets. Each learned map and its source-coordinate-shuffled control uses exactly 5% strength. There is no label-based strength selection. A shrink-only control retains 95% of recipient FFN weights, testing whether generic shrinkage explains the gain. All transferred pack

2. **NURESA/docs/projection_packet_transfer.md** · 158 · fullText

    strength. The 400-question test subset has already been inspected, so results are exploratory rather than independent confirmation. ## Frozen prompt-only alignment `frozen_activation_alignment.yaml` fits maps from forward passes on identical question prompts, with no answers in the input and no model optimizer. It uses 256 fit prompts, 64 selection prompts and 128 separate alignment-test prompts. The only fitted parameters are the rectangular maps. Report held-out relative MSE, cosine similarity and R-squared against the training-mean predictor, with shuffled-map and pad/truncate controls. These measurements test representation alignment; they do not demonstrate improved math answers or independent knowledge transfer. This experiment has no donor-improvement gate. # Inference-map packet transfer in both directions `inference_small_to_medium.yaml` reuses the exact prompt-only maps from MLflow run `e538445f61a44134bcbe650b3a64f673` and the verified small-model packet from run `cb471d7

3. **NURESA/docs/projection_packet_transfer.md** · 159 · fullText

    e9a90497db9805188f6aa584d`. It projects the committed update `C-W`. Every mapped recipient column is retained: the rectangular map spreads a sparse source update across the recipient basis, so imposing the old rank budget would discard part of it. This differs from the earlier budgeted projection experiment. `inference_medium_to_small.yaml` tests a different, explicit hypothesis: transfer the larger model's pretrained FFN function. The previous large donor selected step zero, so transferring its fine-tuning delta would be a no-op. Reverse maps are refitted using the saved frozen prompt activations, with source/target roles reversed; low-rank maps are not inverted. The installed update is `alpha * (mapped_source_W - target_W)`, giving a function blend rather than adding the source weights on top of the recipient weights. It maps 24 of the 36 large-model layers into the 24 small-model layers. No language model is trained. Both directions use 128 fresh training-split questions for stren

### local

Search angles: task — test donor‑information vs. mapping‑learning gain · mechanism — information‑transfer in neural network fine‑tuning · alternative — direct mapping memorization vs. knowledge distillation. The literal brief also enters retrieval.

**1. NURESA/docs/concepts/nuresa_experiment_lifecycles.md** · NURESA · passage 69 · outside ordinary results

- **Observation** — The `finetune: nuresa_overlay` experiment loads a fresh base model, wraps projections, loads an exported M+C package, activates the vault, and *skips fine‑tuning* before evaluation.
- **Transfer** — Use a *donor‑only* transfer protocol: keep the recipient model frozen, load only the donor’s mapping (M) and content (C) package, and evaluate immediately. This isolates the effect of the donor’s information from any learning that might occur during fine‑tuning.
- **Limit** — The protocol assumes the donor’s M+C package is compatible with the recipient’s architecture; if the donor was trained on a different tokenization or layer‑size, the mapping may not apply directly, breaking the analogy.
- **Action** — Implement a new experiment script `finetune: nuresa_overlay_frozen` that follows the same steps as `nuresa_overlay` but freezes the recipient’s weights during evaluation. Record performance on the same GSM8K/WikiText benchmark and compare to the standard overlay to quantify donor‑only gain.
- **Cited excerpt** — not use NURESA to control training. ## `finetune: nuresa_wrapped` Identity-control mode. ```text load model wrap projections leave vault disabled skip fine-tuning evaluate ``` This checks whether wrapping alone changes behavior. ## `finetune: nuresa_overlay` Transfer mode. ```text load fresh base model wrap projections load exported M+C package activate vault, unless disabled skip fine-tuning evaluate ``` This tests whether exported M+C can transfer capability into a fresh same-architec
- **Review** — The excerpt explicitly describes a frozen‑recipient evaluation that loads only the donor’s M+C package, matching the brief’s requirement to isolate donor information from learning.

**2. NURESA/docs/inference_transfer_replication.md** · NURESA · passage 125 · also in first three ordinary records

- **Observation** — The inference‑replication experiment tests a Qwen2.5‑3B donor’s pretrained FFN function transferred to a 0.5B recipient without any fine‑tuning, using five predeclared mapping seeds.
- **Transfer** — Adopt a *seed‑controlled inference‑replication* baseline: generate multiple mapping seeds, apply the donor’s pretrained mapping to the recipient, and evaluate across seeds to assess variance. This provides a clean test of whether the donor’s mapping alone can boost performance.
- **Limit** — The approach presumes that the donor’s pretrained FFN is directly usable in the recipient; if the recipient’s architecture differs (e.g., different layer widths), the mapping may need adaptation, which the seed‑controlled method does not address.
- **Action** — Run the inference‑replication protocol with the frozen recipient on the same benchmark, varying the number of seeds (e.g., 1, 5, 10) and measuring mean/variance of gains. Use the results to decide whether donor‑only mapping suffices or if additional fine‑tuning is required.
- **Cited excerpt** — # Large-to-small fixed 5% replication Configuration: `configs/projection_transfer/inference_replication.yaml`. This tests whether the earlier Qwen2.5 3B to 0.5B inference-map gain survives more mapping seeds and a larger benchmark. Neither model is trained. The donor packet contains the pretrained FFN function, not a fine-tuning delta. Five predeclared mapping seeds (42–46) bootstrap whole questions from the saved 256 paired prompt-activation fitting examples. Source and recipient token rows
- **Review** — The excerpt details an inference‑replication experiment where the donor’s pretrained FFN is transferred to a frozen recipient, directly addressing the brief’s question.

### openai

Search angles: task — Test if gain in frozen recipient is due to donor's information, not mapping learning · mechanism — Transfer of information in neural networks via weight freezing · alternative — Distinguishing transfer learning from mapping learning in machine learning. The literal brief also enters retrieval.

**1. NURESA/docs/inference_transfer_replication.md** · NURESA · passage 125 · also in first three ordinary records

- **Observation** — Neither model is trained. The donor packet contains the pretrained FFN function, not a fine-tuning delta.
- **Transfer** — Testing transfer using only pretrained donor information (not fine-tuning deltas) isolates the effect of information carried by the donor, not recipient learning.
- **Limit** — If the recipient still learns a mapping from the donor packet, some gain could come from learning the mapping itself, not just the donor's information. The analogy breaks if the mapping process itself encodes new information.
- **Action** — Design a control where the recipient receives a random or irrelevant donor packet but undergoes the same mapping process, to measure gain attributable solely to mapping learning.
- **Cited excerpt** — # Large-to-small fixed 5% replication Configuration: `configs/projection_transfer/inference_replication.yaml`. This tests whether the earlier Qwen2.5 3B to 0.5B inference-map gain survives more mapping seeds and a larger benchmark. Neither model is trained. The donor packet contains the pretrained FFN function, not a fine-tuning delta. Five predeclared mapping seeds (42–46) bootstrap whole questions from the saved 256 paired prompt-activation fitting examples. Source and recipient token rows
- **Review** — The excerpt establishes that neither model is trained and only the pretrained donor FFN is transferred, directly addressing whether gain comes from donor information rather than recipient learning. The proposed control (random/irrelevant donor packet) specifically isolates mapping learning effects.

**2. NURESA/docs/rank_packet_transfer.md** · NURESA · passage 188 · outside first three ordinary records

- **Observation** — The recipient activation map is learned from the fine-tuned recipient. This is a mechanism experiment, not...
- **Transfer** — If the recipient's mapping is learned from its own fine-tuned state, observed gains may reflect learning the mapping rather than transfer of donor information.
- **Limit** — If the mapping is learned from the recipient's own data, it cannot distinguish between gain from donor information and gain from improved mapping.
- **Action** — Compare recipient performance when mapping is learned from donor data versus recipient data, holding all else constant, to isolate the source of gain.
- **Cited excerpt** — nistic free-form GSM8K answers using the repository's existing extractor. Report paired bootstrap confidence intervals versus base, rank-layer versus each random control, retention NLL deltas, and gain recovered from the native packet when that native gain is positive. Intervals describe test-example sampling, not training-seed variation; compare all three runs separately. The recipient activation map is learned from the **fine-tuned recipient**. This is a mechanism experiment, not
- **Review** — The excerpt states the recipient mapping is learned from the fine-tuned recipient, supporting the observation that gain could come from mapping learning. The suggested comparison between donor- and recipient-learned mappings is a concrete, meaningful test to distinguish the sources of gain.

### anthropic

Search angles: task — test information transfer versus learning mapping in cryopreserved recipients · mechanism — signal detection without adaptive response in domain transfer · alternative — performance gains from naive pattern recognition. The literal brief also enters retrieval.

**1. NURESA/docs/rank_packet_transfer.md** · NURESA · passage 188 · outside first three ordinary records

- **Observation** — The recipient activation map is learned from the fine-tuned recipient, making this a mechanism experiment that separates packet transfer from activation-learning artifacts.
- **Transfer** — Freeze the recipient model weights entirely and fit activation maps only on the donor's forward passes on identical prompts (no answers in input). If gain persists, it comes from information in donor activations, not from recipient learning the mapping function.
- **Limit** — This isolates information transfer but cannot distinguish whether the donor's learned behavior is encoded in its activations versus merely reflected in its output logits; you still need logit-level controls.
- **Action** — Run S6's frozen_activation_alignment.yaml on the donor's pretrained (not fine-tuned) activations, comparing relative MSE and cosine similarity to baseline. If held-out test gain remains significant versus random-seed controls, information transfer is confirmed.
- **Cited excerpt** — nistic free-form GSM8K answers using the repository's existing extractor. Report paired bootstrap confidence intervals versus base, rank-layer versus each random control, retention NLL deltas, and gain recovered from the native packet when that native gain is positive. Intervals describe test-example sampling, not training-seed variation; compare all three runs separately. The recipient activation map is learned from the **fine-tuned recipient**. This is a mechanism experiment, not
- **Review** — Directly addresses the brief: freezes recipient weights, fits activation maps only on donor forward passes, and proposes comparing frozen-activation gain to random-seed controls to isolate information transfer from recipient learning artifacts.

**2. NURESA/docs/inference_transfer_replication.md** · NURESA · passage 125 · also in first three ordinary records

- **Observation** — The donor packet contains the pretrained FFN function, not a fine-tuning delta, and multiple mapping seeds bootstrap from 256 paired prompt-activation examples—neither model is trained during transfer.
- **Transfer** — Test whether frozen-recipient gain depends on the donor's training history by swapping the pretrained donor activations with activations from a randomly initialized donor model, using identical mapping-fitting and test protocols.
- **Limit** — Random initialization ensures no learned donor behavior, but it does not control for whether the mapping function itself encodes spurious correlation with the task; you need explicit task-orthogonal donor activations.
- **Action** — Create a matched control: fit activation maps from a frozen, random-weight donor model on the same 256 prompt examples. Compare held-out gain (retention NLL delta, rank-layer recovery) to the pretrained donor. Significantly lower control gain isolates donor information from mapping artifacts.
- **Cited excerpt** — # Large-to-small fixed 5% replication Configuration: `configs/projection_transfer/inference_replication.yaml`. This tests whether the earlier Qwen2.5 3B to 0.5B inference-map gain survives more mapping seeds and a larger benchmark. Neither model is trained. The donor packet contains the pretrained FFN function, not a fine-tuning delta. Five predeclared mapping seeds (42–46) bootstrap whole questions from the saved 256 paired prompt-activation fitting examples. Source and recipient token rows
- **Review** — Advances the brief with a critical control: swaps pretrained donor activations with random-initialized donor activations on identical mapping and test protocols, isolating donor's learned information from mapping function artifacts.

## Context 2

How should we test whether the gain in a frozen recipient comes from information carried by the donor rather than from learning the mapping? The task is arithmetic. The recipient must remain frozen during evaluation.

### ordinary

20 passages. First three in returned order.

1. **NURESA/docs/rank_packet_transfer.md** · 187 · fullText

    a screening gate, not significance. 6. Match layers by relative depth with a collision-free partial mapping. Pair the top committed source inputs with the top recipient inputs, and rank projection output channels separately to handle different residual widths. Unmatched layers/channels retain the recipient base. For shrinking, lower-ranked source coordinates are discarded. This lossy operation cannot import all donor knowledge. 7. Translate `C_source - W_source_base`, then add the mapped delta to recipient base weights. Test no scale, clipped per-layer RMS ratio, and clipped per-neuron RMS ratios (recipient/source base weights on mapped coordinates). Default clipping is [0.1, 10]. Three random controls permute both input and output correspondences within exactly the same selected sets, using layer scaling. Zero-update control must preserve recipient NLL and generated text. 8. Export and reload every recipient-native packet before evaluation. Score determi

2. **2304.14402v3.pdf** · 1632 · fullText

    5 epochs using a batch size of 1024, with the exception of LaMini-GPT-J-6B and LaMini-LLaMA-7B. Due to limitations in com- putational resources, these two models are only fine-tuned for 6K steps, which is equivalent to 2.5 epochs. For our encoder-decoder models, we use a learning rate of 5 × 10−4 following Chung et al. (2022). For our decoder-only models, we fol- low the same configuration as Alpaca (Taori et al., 2023) including the learning rate of 2 × 10−5. We use HuggingFace’s transformers for training. More- over, we use the same prompt wrapper as Alpaca (Taori et al., 2023), hence we also wrap our instruc- tion similarly during inference. We perform all of our experiments on 8×V100 (32G) and 8×A100 (40G) GPUs. Our models are publicly available. E Automatic Evaluation Datasets We present the details of 15 downstream NLP tasks, including the number of test examples and the cor- responding evaluation metrics, in Table 8. F Automatic Evaluation Results The breakdown results given by

3. **NURESA/docs/inference_transfer_replication.md** · 125 · fullText

    # Large-to-small fixed 5% replication Configuration: `configs/projection_transfer/inference_replication.yaml`. This tests whether the earlier Qwen2.5 3B to 0.5B inference-map gain survives more mapping seeds and a larger benchmark. Neither model is trained. The donor packet contains the pretrained FFN function, not a fine-tuning delta. Five predeclared mapping seeds (42–46) bootstrap whole questions from the saved 256 paired prompt-activation fitting examples. Source and recipient token rows stay paired. Each seed refits low-rank maps, choosing rank and ridge penalty on the same independent 64 activation-validation prompts. Model seed stays 42. These are conditional resampling replicates, not five new independent datasets. Each learned map and its source-coordinate-shuffled control uses exactly 5% strength. There is no label-based strength selection. A shrink-only control retains 95% of recipient FFN weights, testing whether generic shrinkage explains the gain. All transferred pack

### local

Search angles: task — frozen recipient arithmetic mapping test · mechanism — information transfer vs learning mapping in neural networks · alternative — contrastive evaluation of donor information versus model adaptation. The literal brief also enters retrieval.

**1. NURESA/docs/rank_packet_transfer.md** · NURESA · passage 187 · also in first three ordinary records

- **Observation** — Ranked packet transfer discards lower‑ranked source coordinates to fit a smaller recipient (step 7).
- **Transfer** — Use a *partial* mapping that keeps only the most informative donor channels when the recipient is frozen, then evaluate whether the retained channels alone explain the performance gain.
- **Limit** — The ranking assumes a monotonic importance of channels; if the task requires synergistic interactions, discarding low‑rank channels may remove critical joint information.
- **Action** — Run a controlled experiment: transfer only the top‑ranked 20 % of donor channels to a frozen arithmetic model, then compare accuracy to a baseline that learns the mapping from scratch.
- **Cited excerpt** — a screening gate, not significance. 6. Match layers by relative depth with a collision-free partial mapping. Pair the top committed source inputs with the top recipient inputs, and rank projection output channels separately to handle different residual widths. Unmatched layers/channels retain the recipient base. For shrinking, lower-ranked source coordinates are discarded. This lossy operation cannot import all donor knowledge. 7. Translate `C_source - W_source_base`, then add the m
- **Review** — The excerpt explicitly describes discarding lower‑ranked source coordinates during a lossy transfer, which directly supports the observation that a partial mapping is used when the recipient is frozen.

**2. NURESA/docs/learned_packet_transfer_local.md** · NURESA · passage 132 · outside first three ordinary records

- **Observation** — All non‑zero transfers use a fixed 5 % strength and the donor determines the commitment mask, not a copy of M values.
- **Transfer** — Treat the donor’s commitment mask as a *feature selector* that can be applied to the frozen recipient; the mask can be reused without retraining the recipient’s weights.
- **Limit** — The mask is derived from the donor’s training distribution; if the arithmetic task differs in distribution, the mask may mis‑align with the recipient’s feature space.
- **Action** — Generate a donor‑derived mask from a donor trained on arithmetic, apply it to the frozen recipient, and measure performance versus a mask learned on the recipient’s own data.
- **Cited excerpt** — oss seeds; these are mapping replicates, not independent donor-training replicates. Aggregate intervals jointly resample questions and mapping seeds. All nonzero transfers use 5% strength without selecting strength on labels. Recipient M is recalibrated; source M determines the donor commitment mask, not a cross-width copy of M values. - Final benchmark: all 1,319 GSM8K test questions and 32 WikiText retention rows. Training-time M tracking is disabled during checkpoint recomputation;
- **Review** — The excerpt states that the donor determines the commitment mask, not a copy of M values, confirming the observation that the donor’s mask is used for feature selection.

### openai

Search angles: task — test information transfer in frozen arithmetic recipient · mechanism — information transfer mechanisms in neural networks · alternative — learning mapping versus direct information transfer in model evaluation. The literal brief also enters retrieval.

**1. NURESA/docs/projection_packet_transfer.md** · NURESA · passage 158 · outside first three ordinary records

- **Observation** — Frozen prompt-only alignment fits maps from forward passes on identical question prompts, with no answers in the input and no model optimizer. The only fitted parameters are the rectangular maps.
- **Transfer** — To test if gain comes from donor information rather than learning the mapping, use a protocol where the recipient is frozen and only the mapping is fitted using prompts without answers, ensuring no learning occurs in the recipient.
- **Limit** — If the mapping itself is complex enough to encode task-specific information, some learning could still leak into the mapping step, so this does not fully isolate donor information transfer.
- **Action** — Design an experiment where the recipient is frozen, the mapping is fitted only on prompts (no answers), and evaluate on held-out arithmetic tasks to see if performance gain persists.
- **Cited excerpt** — strength. The 400-question test subset has already been inspected, so results are exploratory rather than independent confirmation. ## Frozen prompt-only alignment `frozen_activation_alignment.yaml` fits maps from forward passes on identical question prompts, with no answers in the input and no model optimizer. It uses 256 fit prompts, 64 selection prompts and 128 separate alignment-test prompts. The only fitted parameters are the rectangular maps. Report held-out relative MSE, cosine similari
- **Review** — S1 establishes that only the mapping is fitted while the recipient remains frozen and no answers are used, directly supporting a protocol to test if gain comes from donor information rather than recipient learning.

### anthropic

Search angles: task — test information transfer frozen recipient arithmetic · mechanism — weight transfer neural activation patterns · alternative — implicit learning gradient descent adaptation. The literal brief also enters retrieval.

**1. NURESA/docs/projection_packet_transfer.md** · NURESA · passage 158 · outside first three ordinary records

- **Observation** — Frozen prompt-only alignment uses fitted rectangular maps on identical question prompts with no answers in input and no model optimizer, reporting held-out relative MSE and cosine similarity.
- **Transfer** — Apply the frozen prompt-only alignment methodology directly: fit linear maps from donor activation patterns to recipient patterns using only the arithmetic task prompts (no answer tokens). Evaluate on held-out test prompts while keeping recipient frozen to isolate whether performance gains come from the learned mapping capturing donor knowledge rather than from the recipient adapting.
- **Limit** — The approach measures activation alignment quality, not whether the recipient actually uses the mapped activations to solve arithmetic correctly. High cosine similarity does not prove information transfer affects task performance.
- **Action** — Implement frozen_activation_alignment.yaml on your arithmetic task with 70/15/15 split (fit/selection/test prompts). Measure held-out MSE of mapped donor activations against recipient ground-truth activations, then run inference on test prompts with frozen recipient weights to quantify task performance gain attributable to the mapping alone.
- **Cited excerpt** — strength. The 400-question test subset has already been inspected, so results are exploratory rather than independent confirmation. ## Frozen prompt-only alignment `frozen_activation_alignment.yaml` fits maps from forward passes on identical question prompts, with no answers in the input and no model optimizer. It uses 256 fit prompts, 64 selection prompts and 128 separate alignment-test prompts. The only fitted parameters are the rectangular maps. Report held-out relative MSE, cosine similari
- **Review** — Excerpt directly establishes frozen prompt-only alignment with fitted maps, held-out MSE/cosine similarity metrics, and frozen recipient inference. The methodology explicitly tests mapping quality while keeping recipient frozen during evaluation, directly addressing the brief's requirement to isolate information transfer from learning.

**2. NURESA/docs/rank_packet_transfer.md** · NURESA · passage 187 · also in first three ordinary records

- **Observation** — Layer matching via relative depth with rank-based projection of source inputs handles architectural mismatch; unmatched layers retain recipient base, and dimension shrinking discards lower-ranked source coordinates—a lossy operation that cannot import all donor knowledge.
- **Transfer** — To test information-carrier hypothesis rigorously, systematically vary which donor layers and ranks you transfer. If arithmetic gain persists even when discarding lower-ranked donor coordinates, it suggests the mapped high-rank activations carry sufficient task-relevant information. If it collapses, the donor's knowledge is distributed across ranks.
- **Limit** — Rank-based selection is a heuristic approximation of importance. Task performance may degrade not because information was truly absent but because the ranking metric (e.g., gradient magnitude) doesn't align with arithmetic task requirements.
- **Action** — Create ablation variants: (1) transfer only top-k ranked donor channels to recipient, (2) measure arithmetic accuracy as k decreases, (3) compare against random-rank baselines. If top-20% ranks sustain performance, conclude the donor encodes concentrated information; if performance requires >80% ranks, conclude knowledge is distributed.
- **Cited excerpt** — a screening gate, not significance. 6. Match layers by relative depth with a collision-free partial mapping. Pair the top committed source inputs with the top recipient inputs, and rank projection output channels separately to handle different residual widths. Unmatched layers/channels retain the recipient base. For shrinking, lower-ranked source coordinates are discarded. This lossy operation cannot import all donor knowledge. 7. Translate `C_source - W_source_base`, then add the m
- **Review** — Excerpt establishes rank-based layer matching and lossy coordinate selection as a concrete mechanism for varying information transfer. The proposed ablation (top-k ranks vs. full transfer) provides a falsifiable boundary test: if performance collapses when discarding lower ranks, it proves information is distributed; if it persists, high-rank activations carry task-relevant knowledge—directly measuring whether the mapping carries arithmetic knowledge.

## Context 3

How should we test whether the gain in a frozen recipient comes from information carried by the donor rather than from learning the mapping? The task is arithmetic. The recipient must remain frozen during evaluation. We can afford one new recipient family and one pilot. We need a comparison that separates the two explanations.

### ordinary

20 passages. First three in returned order.

1. **NURESA/docs/inference_transfer_replication.md** · 126 · fullText

    ets are exported, reloaded, and checked against their expected weights before evaluation. A zero-update reload must reproduce 64 baseline answers plus the gate and retention results exactly. Every condition uses the same complete 1,319-question GSM8K test set, decoding settings, and batch size 64. The primary comparison excludes the previous pilot's 400 questions, leaving 919. Full-benchmark and pilot-only results are descriptive secondary analyses. Pilot-excluded does not mean never evaluated in any earlier project experiment. Training/alignment questions remain excluded. Report every seed and the mean, without selecting a best seed. Paired crossed bootstrap intervals resample both seeds and questions; repeated evaluations of one question are not independent observations. Primary comparisons are learned versus base, matched shuffled, and shrink-only. A gain versus base alone does not demonstrate useful activation correspondence or general skill transfer. Intervals are nominal 95%, c

2. **NURESA/docs/projection_packet_transfer.md** · 155 · fullText

    omplete base evaluation. 7. Evaluate on GSM8K test rows 400–799, separate from the earlier pilot's first 400 rows, with paired bootstrap intervals and WikiText retention NLL. A source without at least 1 percentage point of gate improvement ends as `gated_out`; it is not evidence against mapping. Selecting strength zero means no transfer benefit was detected on validation. Report every random control, not just the weakest one. The fitted maps never use trained recipient weights. The native recipient run is a direct-training reference. Unequal depths still require layer selection; rectangular maps address width mismatch, not arbitrary architectural differences. This pilot uses one training seed and cannot establish robust generalization. ## Validation and execution Each implementation phase receives two reviews: numerical/data correctness and integration/failure handling. Regression tests include known rectangular maps, both tiny-Qwen directions, a forced nonzero packet

3. **QC/qc/specs/agent-ui-acceptance.md** · 752 · fullText

    records, provider calls or private URLs. Include two tenants and two users in the same tenant. User A's resources must never appear for user B, including when B is an admin. Label mock mode persistently. Mock fixtures must simulate revision checks, confirmation invalidation, terminal replay, stale proposals and immutable snapshots rather than returning success for every action. Required scenarios: \| Group \| Fixture states \| \| --- \| --- \| \| Identity \| Login enabled/disabled; missing development mapping; expired session; viewer/editor/admin; tenant switch \| \| Library \| Empty, filtered-empty, paginated, algorithm, portfolio, archived, API error, unknown metadata \| \| Draft \| Empty new draft, saved edits, local dirty state, save failure, conflicting revision, older snapshot base \| \| Session \| New, reopened history, older pages, pending turn on refresh, multiple sessions on one draft \| \| Specification \| Empty, saved, confirmed, edited since confirmation, returned summary while user is ty

### local

Search angles: task — frozen recipient arithmetic mapping test · mechanism — information transfer vs. learning mapping in frozen agents · alternative — contrastive control for donor information vs. learning in arithmetic tasks. The literal brief also enters retrieval.

**1. NURESA/docs/inference_transfer_replication.md** · NURESA · passage 126 · also in first three ordinary records

- **Observation** — All conditions use the same 1,319‑question GSM8K test set, decoding settings, and batch size 64, and the primary comparison excludes the previous pilot’s 400 questions, leaving 919.
- **Transfer** — Use a *fixed* evaluation set and identical decoding hyper‑parameters for every run so that any performance difference can be attributed to the transfer mechanism rather than to test‑set leakage or decoding variance.
- **Limit** — If the donor and recipient share a different token‑embedding or model size, the same decoding settings may not be optimal for both, so the comparison could be biased by model‑specific decoding artifacts.
- **Action** — Create a new evaluation script that loads the frozen recipient, applies the donor‑derived mapping, and runs the full 1,319‑question GSM8K set with identical temperature, top‑k, and batch‑size settings. Log the exact seed and decoding config for reproducibility.
- **Cited excerpt** — ets are exported, reloaded, and checked against their expected weights before evaluation. A zero-update reload must reproduce 64 baseline answers plus the gate and retention results exactly. Every condition uses the same complete 1,319-question GSM8K test set, decoding settings, and batch size 64. The primary comparison excludes the previous pilot's 400 questions, leaving 919. Full-benchmark and pilot-only results are descriptive secondary analyses. Pilot-excluded does not mean never evaluated
- **Review** — The excerpt explicitly states that every condition uses the same 1,319‑question GSM8K test set, decoding settings, and batch size 64, which directly supports the observation that a fixed evaluation set and identical decoding hyper‑parameters should be used to isolate transfer effects.

**2. NURESA/docs/projection_packet_transfer.md** · NURESA · passage 155 · also in first three ordinary records

- **Observation** — The protocol explicitly states that the fitted maps never use trained recipient weights; selecting strength zero means no transfer benefit was detected on validation.
- **Transfer** — Design a *strength‑zero* control run where the donor’s mapping is applied with zero weight to the recipient. If the recipient still performs better than a baseline with no mapping, the improvement must come from the recipient’s own learning, not the donor’s information.
- **Limit** — This control assumes that the recipient’s internal representation is unchanged by the mapping; if the mapping alters the recipient’s activation space (e.g., via gating), the zero‑strength run may still influence the recipient’s behavior, confounding the test.
- **Action** — Implement a zero‑strength transfer experiment: load the frozen recipient, apply the donor mapping with a multiplier of 0, evaluate on GSM8K, and compare the accuracy to the baseline (no mapping). Record the difference as the baseline learning contribution.
- **Cited excerpt** — omplete base evaluation. 7. Evaluate on GSM8K test rows 400–799, separate from the earlier pilot's first 400 rows, with paired bootstrap intervals and WikiText retention NLL. A source without at least 1 percentage point of gate improvement ends as `gated_out`; it is not evidence against mapping. Selecting strength zero means no transfer benefit was detected on validation. Report every random control, not just the weakest one. The fitted maps never use trained recipient weights. T
- **Review** — The excerpt mentions “Selecting strength zero means no transfer benefit was detected on validation,” which supports the observation that a zero‑strength control run can isolate donor‑only versus recipient‑learning contributions.

### openai

Search angles: task — test gain source in frozen arithmetic recipient · mechanism — information transfer vs mapping learning in transfer learning · alternative — control experiment with random donor or ablated information. The literal brief also enters retrieval.

**1. NURESA/docs/projection_packet_transfer.md** · NURESA · passage 155 · also in first three ordinary records

- **Observation** — The fitted maps never use trained recipient weights. Transfer is evaluated by applying the mapping to the donor and measuring recipient performance on a held-out arithmetic test set, with random controls reported.
- **Transfer** — To distinguish information transfer from mapping learning, evaluate the frozen recipient with mapped donor information and compare to random controls, ensuring no recipient learning occurs.
- **Limit** — If the mapping itself encodes task-specific information or the random controls are not well-matched, the comparison may not fully isolate donor information transfer from mapping artifacts.
- **Action** — Run the transfer using a frozen recipient, apply the mapping, and compare performance to random-mapped controls on a held-out arithmetic set.
- **Cited excerpt** — omplete base evaluation. 7. Evaluate on GSM8K test rows 400–799, separate from the earlier pilot's first 400 rows, with paired bootstrap intervals and WikiText retention NLL. A source without at least 1 percentage point of gate improvement ends as `gated_out`; it is not evidence against mapping. Selecting strength zero means no transfer benefit was detected on validation. Report every random control, not just the weakest one. The fitted maps never use trained recipient weights. T
- **Review** — S5 establishes that transfer is evaluated with a frozen recipient and mapped donor information, compared to random controls, directly separating donor information transfer from mapping learning as required by the brief.

### anthropic

Search angles: task — test information transfer frozen recipient arithmetic task · mechanism — transfer learning neural networks domain adaptation · alternative — weight initialization vs learned mapping generalization. The literal brief also enters retrieval.

**1. NURESA/docs/projection_packet_transfer.md** · NURESA · passage 158 · also in first three ordinary records

- **Observation** — Frozen-activation alignment uses rectangular maps fitted only on forward passes with identical prompts, no answers in input, and no optimizer—isolating the learned transformation from dynamic adaptation.
- **Transfer** — Apply the same frozen-map principle: fit donor-to-recipient activation maps on a held-out prompt set, then test on new arithmetic problems the recipient has never seen. If performance transfers without fine-tuning the recipient, information came from the donor; if frozen performance is baseline, the gain required recipient learning.
- **Limit** — S1 uses 256 fit prompts vs. 128 test prompts on a single model pair; arithmetic tasks may require higher prompt diversity to validate generalization beyond the donor's training distribution.
- **Action** — Design pilot with two arithmetic subsets: one for frozen-map fitting, one held-out for frozen evaluation. Report held-out test accuracy for frozen-mapped recipient vs. untrained baseline.
- **Cited excerpt** — strength. The 400-question test subset has already been inspected, so results are exploratory rather than independent confirmation. ## Frozen prompt-only alignment `frozen_activation_alignment.yaml` fits maps from forward passes on identical question prompts, with no answers in the input and no model optimizer. It uses 256 fit prompts, 64 selection prompts and 128 separate alignment-test prompts. The only fitted parameters are the rectangular maps. Report held-out relative MSE, cosine similari
- **Review** — S1 establishes frozen-map fitting (rectangular maps, no optimizer, held-out test prompts) and directly applies it to the arithmetic case: frozen transfer vs. untrained baseline with held-out evaluation isolates donor information from recipient learning.

**2. NURESA/docs/inference_transfer_replication.md** · NURESA · passage 126 · also in first three ordinary records

- **Observation** — Exact weight reload verification (zero-update producing baseline answers exactly) and consistent evaluation protocol (same test set, decoding, batch size) separate implementation fidelity from actual transfer effects.
- **Transfer** — Before deploying new recipients: verify that unfrozen native weights reproduce baseline arithmetic accuracy exactly, then compare frozen-transferred vs. untrained frozen performance on the same held-out arithmetic test set, isolating transfer signal from measurement noise.
- **Limit** — Exact baseline reproduction works for classification; arithmetic free-form answer extraction may hide misalignments that only emerge under distribution shift (e.g., larger numbers, different problem types).
- **Action** — Establish baseline arithmetic accuracy on new recipient family using zero-update reload. Use identical evaluation protocol across frozen-transfer and untrained-frozen conditions.
- **Cited excerpt** — ets are exported, reloaded, and checked against their expected weights before evaluation. A zero-update reload must reproduce 64 baseline answers plus the gate and retention results exactly. Every condition uses the same complete 1,319-question GSM8K test set, decoding settings, and batch size 64. The primary comparison excludes the previous pilot's 400 questions, leaving 919. Full-benchmark and pilot-only results are descriptive secondary analyses. Pilot-excluded does not mean never evaluated
- **Review** — S3 establishes exact baseline verification (zero-update) and identical evaluation protocol (same test set, decoding, batch size), which are necessary prerequisites to measure frozen-transfer gain cleanly and rule out measurement confounds.

**3. NURESA/docs/rank_packet_transfer.md** · NURESA · passage 188 · outside first three ordinary records

- **Observation** — Mechanism experiments separate transfer from learning by comparing native-packet gain against random controls and reporting paired bootstrap intervals, treating each run independently rather than averaging across seeds.
- **Transfer** — Compare donor-mapped frozen recipient vs. random-projection frozen recipient on the same held-out arithmetic set. Report paired confidence intervals to show that donor structure carries measurable signal independent of recipient's ability to learn the mapping.
- **Limit** — S4 reports NLL deltas (likelihood) on language tasks; arithmetic tasks need correctness-based metrics, and random projections may not span the same activation space as learned maps.
- **Action** — Create random-projection control: generate frozen rectangular maps with the same dimensions as donor maps but random initialization. Report accuracy gaps (donor map − random map) with confidence intervals on held-out arithmetic test.
- **Cited excerpt** — nistic free-form GSM8K answers using the repository's existing extractor. Report paired bootstrap confidence intervals versus base, rank-layer versus each random control, retention NLL deltas, and gain recovered from the native packet when that native gain is positive. Intervals describe test-example sampling, not training-seed variation; compare all three runs separately. The recipient activation map is learned from the **fine-tuned recipient**. This is a mechanism experiment, not
- **Review** — S4 establishes paired bootstrap intervals and random controls to isolate mechanism: donor-map vs. random-projection comparison with confidence intervals directly separates donor-carried information from recipient's capacity to learn arbitrary mappings.

Full requests, responses, candidate IDs, source reopens and timings: [ordinary](../final/ordinary.json) · [local](../final/local.json) · [openai](../final/openai.json) · [anthropic](../final/anthropic.json)
