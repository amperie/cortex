# Largest saved ingest · NURESA · Donor signal versus fitting

## Context 1

How should we test whether the gain in a frozen recipient comes from information carried by the donor rather than from learning the mapping?

### ordinary

20 passages. First three in returned order.

1. **Experiment_Tracker for Manuscript - Updated 10-7-2026.xlsx** · 13263 · fullText, semantic

    T before transfer, and test both. Likely skip from adding to streamline for the paper as the transformer data is messy Data is messy Pablo Being run now Test 4: Re-learning test — Recommended to skip — low gain, setup not well-suited for erasure/resilience. P3 Privacy Reconstruction attack Given {C, M, committed}, can adversary reconstruct training examples? Ref: Frozen_NURESA_Privacy_Experiment_v2_1.ipynb Joe / Perry / Alain / Pablo Translate from MNIST Work on this with Alain Joe / Perry / Alain / Pablo Given {C, M, committed}, can adversary reconstruct training examples? Membership inference Joe / Perry / Alain / Pablo Given package + candidate data point, can adversary determine if it was in training set? Joe / Perry / Alain / Pablo Joe / Perry / Alain / Pablo Information analysis (OPTIONAL) GPT-2 / Qwen 2.5 Joe / Perry / Alain / Pablo Evaluate applicability May be useful to apply to the models. Do this work as a function of the M+C packets in P1 data/figures P4 Bio Models E

2. **NURESA_Evo2_LoRA_MC_Sweep-V1.1.ipynb** · 2706 · fullText

    ## How to read the result * **M-selected vs scrambled** is the central test. Both transfer the *same* consolidated values from the *same* neurons. Only the neuron↔memory assignment differs. If M-selected wins at a level, C holds neuron-specific knowledge at that level. A tie means C's effect comes from its overall statistics rather than its mapping. * **M-selected vs random selection** asks whether M picks better neurons than chance at the same sparsity, the same question as the Qwen2.5 selection ablation, now on a DNA model. * **The sweep's shape** shows where the knowledge sits. A curve that rises fast and plateaus (most of the gap closed by 15–25%) means the skill is concentrated in the high-M neurons. A steady climb means it is spread out. * **Checks.** The *full package* bar should equal Model A native, which shows the receiver overlay is exact. *Vault sanity* should sit very close to it. A drop there means C hadn't converged (the GPT-2 notebook's 2.16 PPL gap). * **`re

3. **NURESA_Vault_Experiment_v4_1.ipynb** · 10567 · hindsight

    print('=' * 70) print('VAULT EXPERIMENT v4: FINAL SUMMARY') print('=' * 70) print() print(f'Base result (MNIST):') print(f' Post-erasure normal: {base_post_normal:.1f}% \| Vault: {base_post_vault:.1f}%') print() print(f'{"Test":>35} \| {"Result":>30}') print('-' * 70) print(f'{"Test 1: Noise robustness on C":>35} \| {t1_result:>30}') print(f'{"Test 2: Partial consolidation":>35} \| {t2_result:>30}') print(f'{"Test 3: Generalization":>35} \| {t3_result:>30}') print(f'{"Test 4: Re-learning speed":>35} \| {t4_result:>30}') print(f'{"Fashion-MNIST replication":>35} \| {fm_result:>30}') print() print('Correct framing (per collaborator):') print('"Memory can be consolidated into a persistent neuron-level register') print(' that can substitute for synaptic weights at inference."') print() print('What these tests determine:') print(' If Test 1 positive: C carries structure beyond copying W') print(' If Test 2 positive: C encodes more efficiently than W') print(' If Test 3 positive: C generalizes

### local

Search angles: task — test donor‑information vs. mapping‑learning gain · mechanism — information‑transfer in neural network fine‑tuning · alternative — direct mapping memorization vs. knowledge distillation. The literal brief also enters retrieval.

**1. NURESA_Evo2_LoRA_MC_Sweep-V1.1.ipynb** · Unassigned · passage 2706 · also in first three ordinary records

- **Observation** — The *M‑selected vs scrambled* test isolates the effect of the neuron‑to‑memory mapping by keeping the same consolidated values but shuffling the assignment.
- **Transfer** — Use a controlled “scrambled‑mapping” baseline to determine whether performance gains come from the specific mapping or merely from the presence of consolidated weights.
- **Limit** — The test assumes that scrambling does not introduce new structure; if the mapping has higher‑order dependencies (e.g., spatial locality) scrambling may destroy useful correlations, so the conclusion could be overly optimistic.
- **Action** — Implement a scrambled‑mapping evaluation pipeline: (1) freeze the donor’s consolidated weights, (2) randomly permute the neuron‑memory indices, (3) evaluate on the recipient’s task, and compare to the M‑selected baseline. Record the delta to quantify mapping contribution.
- **Cited excerpt** — ## How to read the result * **M-selected vs scrambled** is the central test. Both transfer the *same* consolidated values from the *same* neurons. Only the neuron↔memory assignment differs. If M-selected wins at a level, C holds neuron-specific knowledge at that level. A tie means C's effect comes from its overall statistics rather than its mapping. * **M-selected vs random selection** asks whether M picks better neurons than chance at the same sparsity, the same question as the Qwen2.5 s
- **Review** — The excerpt explicitly describes the M‑selected vs scrambled test, which isolates mapping effects, directly addressing the brief.

### openai

Search angles: task — Test if gain in frozen recipient is due to donor's information, not mapping learning · mechanism — Transfer of information in neural networks via weight freezing · alternative — Distinguishing transfer learning from mapping learning in machine learning. The literal brief also enters retrieval.

**1. NURESA_Evo2_LoRA_MC_Sweep-V1.1.ipynb** · Unassigned · passage 2706 · also in first three ordinary records

- **Observation** — M-selected vs scrambled is the central test. Both transfer the same consolidated values from the same neurons. Only the neuron↔memory assignment differs. If M-selected wins at a level, C holds neuron-specific knowledge at that level. A tie means C's effect comes from its overall statistics rather than its mapping.
- **Transfer** — Directly tests whether gain comes from information carried by the donor (neuron-specific knowledge) or from learning the mapping (assignment).
- **Limit** — Breaks if the mapping itself encodes information or if scrambling introduces artifacts not present in real mapping scenarios.
- **Action** — Implement an M-selected vs scrambled transfer test: transfer donor memory with both correct and scrambled neuron assignments, then compare recipient performance.
- **Cited excerpt** — ## How to read the result * **M-selected vs scrambled** is the central test. Both transfer the *same* consolidated values from the *same* neurons. Only the neuron↔memory assignment differs. If M-selected wins at a level, C holds neuron-specific knowledge at that level. A tie means C's effect comes from its overall statistics rather than its mapping. * **M-selected vs random selection** asks whether M picks better neurons than chance at the same sparsity, the same question as the Qwen2.5 s
- **Review** — The excerpt establishes that comparing M-selected vs scrambled transfers isolates whether the gain is due to donor-carried information (neuron-specific knowledge) or mapping learning, and prescribes a concrete test advancing the brief.

### anthropic

Search angles: task — test whether recipient gains from donor's information versus learning · mechanism — transfer of information through frozen medium versus active learning · alternative — embodied cognition and environmental exploration in learning. The literal brief also enters retrieval.

**1. NURESA_Evo2_LoRA_MC_Sweep-V1.1.ipynb** · Unassigned · passage 2706 · also in first three ordinary records

- **Observation** — M-selected vs scrambled is the central test—both transfer the same consolidated values from the same neurons, only the neuron↔memory assignment differs. If M-selected wins, C holds neuron-specific knowledge; a tie means C's effect comes from overall statistics rather than mapping.
- **Transfer** — To isolate donor information from mapping learning, use a contrastive design where the same learned content (C) transfers via two different neuron selections (M-selected vs scrambled). Statistical advantage for M-selected proves the mapping itself carries information; parity proves the content alone suffices.
- **Limit** — This assumes the scrambling preserves content fidelity—if scrambled assignment degrades representation capacity or creates interference, the test confounds mapping fidelity with mapping informativeness. Also assumes frozen recipient cannot compensate by re-learning the scrambled mapping.
- **Action** — Run M-selected vs scrambled transfer on the frozen recipient; measure task accuracy and intermediate layer activation alignment. If M-selected significantly exceeds scrambled at a given layer, that layer's mapping is information-bearing; document the threshold.
- **Cited excerpt** — ## How to read the result * **M-selected vs scrambled** is the central test. Both transfer the *same* consolidated values from the *same* neurons. Only the neuron↔memory assignment differs. If M-selected wins at a level, C holds neuron-specific knowledge at that level. A tie means C's effect comes from its overall statistics rather than its mapping. * **M-selected vs random selection** asks whether M picks better neurons than chance at the same sparsity, the same question as the Qwen2.5 s
- **Review** — M-selected vs scrambled directly isolates mapping informativeness from content by holding C constant and varying neuron assignment; parity proves content sufficiency, advantage proves mapping carries signal.

**2. NURESA_Knowledge_Transfer_Claude.pdf** · Unassigned · passage 12800 · outside first three ordinary records

- **Observation** — C-injection loads exported vault content (learned configuration in C) into the recipient—the actual transfer mechanism. Weight-scaling overlay perturbs existing weights without applying learned vault content, only scaling along committed dimensions.
- **Transfer** — To test whether gain comes from donor information vs. mapping learning, compare full C-injection (content + structure) against weight-scaling alone (structure without content). Gain from C-injection minus gain from scaling isolates the content-specific contribution.
- **Limit** — Weight-scaling on a frozen recipient may show zero effect if frozen neurons cannot accommodate gradient-free perturbation; this would not prove content is irrelevant but only that the frozen recipient's architecture cannot utilize scale adjustments. The two mechanisms are not orthogonal if commitment state affects how weights respond to scaling.
- **Action** — Measure frozen recipient performance under C-injection alone vs. weight-scaling overlay alone vs. both combined. The gain unique to full C-injection quantifies donor information transfer independent of learned mapping application.
- **Cited excerpt** — True C-injection: loading the exported vault content (the learned configuration in C) into the recipient. This is the actual transfer mechanism. A weight-scaling heuristic (for example an "m_boost" style overlay): taking the commitment mask and scaling the base model's existing weights by a scalar along committed dimensions. This does not apply the learned vault content. It only perturbs existing weights. A weight-scaling overlay applied to a large, brittle instruct model, especially at a degene
- **Review** — C-injection vs weight-scaling comparison cleanly separates donor information transfer from mapping application; gain unique to full injection quantifies content-specific contribution independent of learned structure.

## Context 2

How should we test whether the gain in a frozen recipient comes from information carried by the donor rather than from learning the mapping? The task is arithmetic. The recipient must remain frozen during evaluation.

### ordinary

20 passages. First three in returned order.

1. **NURESA_Reconstruction_vs_Substitution.ipynb** · 7654 · semantic, hindsight

    --- ## Experiment 1: Passive (Freeze W, Vault Inference Only)

2. **BN_001_Composition_vs_LoRA (4).ipynb** · 11515 · fullText, hindsight

    ## Summary ### BN-001 Decision: Does M+C composition work? **Primary hypothesis:** NURESA can preserve independently acquired capabilities when multiple memory packets are composed, without recipient retraining. **What to look for:** 1. **Individual transfer works:** Each packet alone should improve its task above the base model. If standalone transfer fails, composition is moot. 2. **Acquired-gain retention is high:** The composed model should retain a large fraction of each standalone gain. This is the primary metric. 3. **Controls validate causality:** Scrambled controls should show near-zero retention, proving the signal comes from learned vault content. 4. **Order insensitivity:** A+B and B+A retention should be similar (the averaging strategy is commutative). 5. **LoRA comparison (preliminary):** Composed packets should retain more acquired gain than merged LoRA adapters. This is directional only; BN-002 will test against stronger LoRA baselines. 6. **Ceiling comparison:** Th

3. **NURESA Commonplace Notebook 1.docx** · 13246 · fullText

    rons), which limits learning of the newest task. Interesting capacity behavior. FashionMNIST continual learning run now completed. NURESA retained ~66% of Task A vs ~58% for the MLP after sequential training. Roughly an ~8–9% reduction in catastrophic forgetting without replay or regularization. Selective reactivation test finished. Neurons committed during each task respond more strongly to inputs from their own task than to other tasks. Selectivity ratios (own vs other tasks): Layer 1 — A: 1.38×, B: 1.17×, C: 1.09× Layer 2 — A: 1.30×, B: 1.08×, C: 1.10× So the committed neuron groups appear to show task-specific reactivation, not just global weight freezing. Interesting mechanistic signal. Memory registers: FFN only, attention heads, or both? Task-aware or task-agnostic fine-tuning? GPT-2 small (124M, free T4) or larger? Domains: general knowledge, news, scientific text, code. Any changes? Should we instrument attention weights to measure whether committed neurons develop sparser att

### local

Search angles: task — frozen recipient arithmetic mapping test · mechanism — information transfer vs learning mapping in neural networks · alternative — contrastive evaluation of donor information versus model adaptation. The literal brief also enters retrieval.

**1. Frozen_NURESA_MC_Transfer_MNIST_Paper.ipynb** · Unassigned · passage 3285 · outside ordinary results

- **Observation** — The experiment explicitly trains a donor model (Model A) on MNIST, then freezes its weights and injects only the NURESA M+C memory into a fresh recipient with random weights, measuring performance without any recipient training.
- **Transfer** — Use a *memory‑only* transfer protocol: keep the recipient’s weights frozen and supply only the donor’s learned memory (or a compressed subset of weights) to test whether the recipient can solve a task purely from that memory.
- **Limit** — The MNIST arithmetic task is low‑dimensional; in higher‑dimensional arithmetic (e.g., multi‑digit addition) the memory size may explode, and the frozen recipient may still need minimal fine‑tuning to align its activation space with the injected memory.
- **Action** — Implement a frozen‑recipient test on a small arithmetic dataset (e.g., 2‑digit addition) using the NURESA M+C memory from a pre‑trained donor, and record accuracy versus a baseline where the recipient is also trained. This will isolate the contribution of donor memory alone.
- **Cited excerpt** — # NURESA M+C Memory Transfer Experiment — MNIST ## Can M+C Transfer Learned Capability Between Model Instances? --- ### Overview This notebook tests whether the NURESA M+C memory package (consolidated register C, accumulation register M, and commitment mask) can transfer learned capability from a trained model to a fresh, untrained instance with random weights — without any training on the recipient. ### Experimental structure 1. **Train Model A** — standard SFT with NURESA M+C observation; c
- **Review** — The excerpt explicitly describes a frozen‑recipient experiment on MNIST arithmetic, matching the brief’s requirement to test donor‑only transfer without recipient training.

**2. NURESA_Reconstruction_vs_Substitution.ipynb** · Unassigned · passage 7654 · also in first three ordinary records

- **Observation** — Experiment 1 is labeled “Passive (Freeze W, Vault Inference Only)”, indicating a protocol where the recipient’s weights are frozen and only the vault (donor memory) is used during inference.
- **Transfer** — Adopt a *passive inference* protocol for the arithmetic task: freeze the recipient’s weights, load the donor’s vault, and evaluate on the frozen recipient to see if the mapping is learned by the donor alone.
- **Limit** — Passive inference assumes the recipient’s architecture is compatible with the donor’s memory format; if the recipient’s layer dimensions differ, the vault cannot be applied directly, breaking the analogy.
- **Action** — Create a unit test that loads a donor vault into a recipient with identical architecture, runs inference on a held‑out arithmetic test set, and logs whether the recipient’s frozen weights suffice to produce correct outputs.
- **Cited excerpt** — --- ## Experiment 1: Passive (Freeze W, Vault Inference Only)
- **Review** — The excerpt names a “Passive (Freeze W, Vault Inference Only)” protocol, which is a concrete, frozen‑recipient test that directly addresses the brief.

### openai

Search angles: task — test information transfer in frozen arithmetic recipient · mechanism — information transfer versus mapping learning in neural networks · alternative — contrast information transfer with memorization or random initialization. The literal brief also enters retrieval.

**1. NURESA_Memory_Transfer_Test_1.ipynb** · Unassigned · passage 7135 · outside ordinary results

- **Observation** — If you move only the memory registers from a trained NURESA model to a fresh one (without copying weights), does the receiving model gain anything useful? This directly tests whether persistent neuron memory contains transferable organizational information.
- **Transfer** — The experiment isolates the effect of memory transfer by keeping the recipient's weights frozen, allowing us to attribute any gain to the transferred memory content rather than to learning or weight adaptation.
- **Limit** — The analogy may break if the arithmetic task relies on weight-based representations rather than memory registers, or if the memory mechanism in the tested system does not map cleanly to the donor-recipient setup described.
- **Action** — Design an experiment with four conditions: (1) frozen recipient with donor memory, (2) frozen recipient with random memory, (3) frozen recipient with own memory, (4) frozen recipient with no memory. Compare performance to attribute gain specifically to donor memory content.
- **Cited excerpt** — # NURESA Memory Transfer Test **Does the memory register carry transferable structure independent of weights?** --- ## The Question If you move only the memory registers from a trained NURESA model to a fresh one (without copying weights), does the receiving model gain anything useful? This directly tests whether persistent neuron memory contains transferable organizational information — the key claim for memory-based knowledge sharing. ## Four Conditions \| Condition \| Weights \| Memory \| T
- **Review** — The excerpt proposes a controlled experiment isolating memory transfer, with specific conditions to attribute gain to donor memory, directly addressing the brief's requirements.

**2. NURESA_Knowledge_Transfer_Claude.pdf** · Unassigned · passage 12800 · outside first three ordinary records

- **Observation** — C-injection: loading the exported vault content (the learned configuration in C) into the recipient. This is the actual transfer mechanism. A weight-scaling heuristic does not apply the learned vault content; it only perturbs existing weights.
- **Transfer** — Directly transferring learned memory content (vault) is distinct from merely perturbing weights. To test for information transfer, one must use the actual memory content, not just weight overlays or heuristics.
- **Limit** — If the recipient's architecture or task does not utilize the transferred memory content, or if the arithmetic task is not sensitive to such memory, the test may not reveal the intended effect.
- **Action** — Ensure that the transfer mechanism used in the experiment is a true memory (vault) injection, not a weight-scaling or overlay, to cleanly test for information transfer from donor to frozen recipient.
- **Cited excerpt** — True C-injection: loading the exported vault content (the learned configuration in C) into the recipient. This is the actual transfer mechanism. A weight-scaling heuristic (for example an "m_boost" style overlay): taking the commitment mask and scaling the base model's existing weights by a scalar along committed dimensions. This does not apply the learned vault content. It only perturbs existing weights. A weight-scaling overlay applied to a large, brittle instruct model, especially at a degene
- **Review** — The excerpt distinguishes true memory transfer from weight perturbation and prescribes using actual memory injection, which specifically advances the brief by ensuring the test isolates information transfer.

### anthropic

Search angles: task — frozen recipient arithmetic evaluation · mechanism — transfer learning without plasticity constraints · alternative — performance gains from donor pretraining versus recipient adaptation. The literal brief also enters retrieval.

**1. NURESA_Reconstruction_vs_Substitution.ipynb** · Unassigned · passage 7654 · also in first three ordinary records

- **Observation** — Experiment 1 uses passive evaluation: Freeze W, Vault Inference Only
- **Transfer** — Freeze recipient weights entirely during evaluation to isolate whether performance gain derives from donor-supplied state carried by the vault/memory mechanism rather than weight adaptation during task exposure
- **Limit** — Assumes the frozen-weight condition is sufficient to prevent implicit learning; does not address whether the recipient's frozen architecture itself can implicitly compress task structure during inference
- **Action** — Implement S4's passive freeze protocol: load base model, inject donor packet into vault layer only (not weights), lock all weights, run arithmetic evaluation, compare performance to untrained baseline to measure information transfer independent of weight modification
- **Cited excerpt** — --- ## Experiment 1: Passive (Freeze W, Vault Inference Only)
- **Review** — S4 directly instantiates the brief's requirement: freeze weights during evaluation, isolate information in vault/memory layer only, compare frozen-injected vs. untrained baseline. This creates the controlled test for donor-supplied state independent of weight modification.

**2. NURESA_Paper_V3_Review_vF.pdf** · Unassigned · passage 13378 · outside ordinary results

- **Observation** — Skeptical baseline controls task-vector transfer by comparing sparse unit selection (M) chosen by donor signal versus random selection at same sparsity
- **Transfer** — Defend against learning-the-mapping by running a symmetry control: inject donor packet trained on arithmetic A into frozen recipient, evaluate on arithmetic B (different problem structure)—zero performance suggests mapping was learned, nonzero suggests information transfer
- **Limit** — Arithmetic tasks may share enough structural similarity that cross-task transfer signals mapping rather than domain-independent information; frozen state does not prevent feature reuse
- **Action** — Evaluate frozen recipient (injected with Packet A) on out-of-distribution arithmetic task (B) unseen by donor; if performance is near baseline, mapping learning is ruled out; if nonzero, information transfer is demonstrated
- **Cited excerpt** — but never discussed, and many biology refs in 35 to 67 appear uncited. The ugly (what a sharp ML reviewer will say) 1. "This is sparse task-vector transfer." The recipient is the same pretrained checkpoint the donor started from, and C is derived from fine-tuned weights. A skeptic will say we fine-tuned, copied back a sparse subset of the changed weights, and recovered part of the gain. The paper never names or answers this. The defense is a same-sparsity baseline: units chosen by M versus rand
- **Review** — S3 proposes a symmetry control: inject donor packet into frozen recipient, evaluate on out-of-distribution arithmetic task unseen by donor. Zero performance rules out mapping-learning; nonzero proves information transfer. This directly addresses the brief's core question within the frozen-state constraint.

## Context 3

How should we test whether the gain in a frozen recipient comes from information carried by the donor rather than from learning the mapping? The task is arithmetic. The recipient must remain frozen during evaluation. We can afford one new recipient family and one pilot. We need a comparison that separates the two explanations.

### ordinary

20 passages. First three in returned order.

1. **BN_001_Composition_vs_LoRA (4).ipynb** · 11515 · fullText, hindsight

    ## Summary ### BN-001 Decision: Does M+C composition work? **Primary hypothesis:** NURESA can preserve independently acquired capabilities when multiple memory packets are composed, without recipient retraining. **What to look for:** 1. **Individual transfer works:** Each packet alone should improve its task above the base model. If standalone transfer fails, composition is moot. 2. **Acquired-gain retention is high:** The composed model should retain a large fraction of each standalone gain. This is the primary metric. 3. **Controls validate causality:** Scrambled controls should show near-zero retention, proving the signal comes from learned vault content. 4. **Order insensitivity:** A+B and B+A retention should be similar (the averaging strategy is commutative). 5. **LoRA comparison (preliminary):** Composed packets should retain more acquired gain than merged LoRA adapters. This is directional only; BN-002 will test against stronger LoRA baselines. 6. **Ceiling comparison:** Th

2. **BN_001_Composition_vs_LoRA (3).ipynb** · 11428 · fullText, hindsight

    ## Summary ### BN-001 Decision: Does M+C composition work? **Primary hypothesis:** NURESA can preserve independently acquired capabilities when multiple memory packets are composed, without recipient retraining. **What to look for:** 1. **Individual transfer works:** Each packet alone should improve its task above the base model. If standalone transfer fails, composition is moot. 2. **Acquired-gain retention is high:** The composed model should retain a large fraction of each standalone gain. This is the primary metric. 3. **Controls validate causality:** Scrambled controls should show near-zero retention, proving the signal comes from learned vault content. 4. **Order insensitivity:** A+B and B+A retention should be similar (the averaging strategy is commutative). 5. **LoRA comparison (preliminary):** Composed packets should retain more acquired gain than merged LoRA adapters. This is directional only; BN-002 will test against stronger LoRA baselines. 6. **Ceiling comparison:** Th

3. **BN_001_Composition_vs_LoRA.ipynb** · 11593 · fullText, hindsight

    ## Summary ### BN-001 Decision: Does M+C composition work? **Primary hypothesis:** NURESA can preserve independently acquired capabilities when multiple memory packets are composed, without recipient retraining. **What to look for:** 1. **Individual transfer works:** Each packet alone should improve its task above the base model. If standalone transfer fails, composition is moot. 2. **Acquired-gain retention is high:** The composed model should retain a large fraction of each standalone gain. This is the primary metric. 3. **Controls validate causality:** Scrambled controls should show near-zero retention, proving the signal comes from learned vault content. 4. **Order insensitivity:** A+B and B+A retention should be similar (the averaging strategy is commutative). 5. **LoRA comparison (preliminary):** Composed packets should retain more acquired gain than merged LoRA adapters. This is directional only; BN-002 will test against stronger LoRA baselines. 6. **Ceiling comparison:** Th

### local

Search angles: task — frozen recipient arithmetic mapping test · mechanism — information transfer vs. learning mapping in frozen agents · alternative — contrastive control for donor information vs. learning in arithmetic tasks. The literal brief also enters retrieval.

**1. Frozen_NURESA_MC_Transfer_MNIST_Paper.ipynb** · Unassigned · passage 3285 · outside ordinary results

- **Observation** — The experiment trains a donor model (Model A) with NURESA M+C memory and then injects the memory packet into a fresh, randomly‑initialized recipient (Model B) without any further training, measuring the recipient’s performance on MNIST.
- **Transfer** — Use a *donor‑only* memory injection followed by a *recipient‑only* training baseline to isolate the contribution of transferred knowledge versus mapping learning.
- **Limit** — The MNIST task is image classification, not arithmetic; the mapping between input and output symbols differs, so the exact neural dynamics may not transfer directly.
- **Action** — Design a pilot where a donor trained on simple arithmetic (e.g., addition of two 1‑digit numbers) injects its M+C packet into a fresh recipient, then evaluate the recipient on the same arithmetic task while keeping it frozen. Compare against a recipient that is trained from scratch on the arithmetic data to quantify the gain attributable to the donor’s memory.
- **Cited excerpt** — # NURESA M+C Memory Transfer Experiment — MNIST ## Can M+C Transfer Learned Capability Between Model Instances? --- ### Overview This notebook tests whether the NURESA M+C memory package (consolidated register C, accumulation register M, and commitment mask) can transfer learned capability from a trained model to a fresh, untrained instance with random weights — without any training on the recipient. ### Experimental structure 1. **Train Model A** — standard SFT with NURESA M+C observation; c
- **Review** — The excerpt explicitly describes a donor‑only memory injection experiment and proposes a pilot that injects a donor trained on arithmetic into a fresh recipient, keeping it frozen, and compares to a scratch‑trained baseline—exactly the comparison the brief asks for.

**2. NURESA_ESM2_8M_AAV_receiver-V1.0.ipynb** · Unassigned · passage 1861 · outside ordinary results

- **Observation** — The protocol includes a *scramble control* (A3) that runs locally on the received packet to test whether the vault carries anything beyond fine‑tuned weights.
- **Transfer** — Implement a scramble‑control baseline: inject a randomly permuted version of the donor’s memory packet into a recipient and measure performance. Any performance drop relative to the intact packet indicates that the packet contains more than just weight adjustments.
- **Limit** — Scrambling may disrupt internal structure that is essential for arithmetic mapping, so a simple permutation might destroy useful patterns, making the control too harsh.
- **Action** — Create a scrambled‑packet control experiment: generate a permutation of the donor’s memory packet, inject it into a fresh recipient, freeze the recipient, and evaluate on arithmetic. Compare results to the intact‑packet injection to quantify the informational content beyond weight fine‑tuning.
- **Cited excerpt** — her than warned about, because injection into a different base produces a plausible-looking wrong number. 3. **Reproduction** — does injecting here give the sender's measurement. The final table is measured minus expected, per packet, per protocol. A fourth question the sender cannot answer for you: whether the vault carries anything beyond "weights that happen to be fine-tuned". The scramble control in A3 is here for that, and it runs locally on a received packet with no help from the se
- **Review** — The excerpt outlines a scramble‑control baseline that injects a permuted memory packet into a fresh recipient and measures performance, directly addressing how to separate donor information from mere weight fine‑tuning.

### openai

Search angles: task — test gain source in frozen arithmetic recipient · mechanism — information transfer vs mapping learning in transfer learning · alternative — control group with random donor or ablated information. The literal brief also enters retrieval.

**No published connection.** No candidate passed evidence and usefulness review

### anthropic

Search angles: task — arithmetic knowledge transfer frozen recipient · mechanism — transfer learning versus domain adaptation neural networks · alternative — performance gains from weight initialization versus statistical learning data. The literal brief also enters retrieval.

**1. NURESA_Knowledge_Transfer_Claude.pdf** · Unassigned · passage 12788 · outside first three ordinary records

- **Observation** — NURESA moves learned capability between models, not the data that produced it—capability is extracted and injected as a consolidated memory bundle independent of training data.
- **Transfer** — To separate information-carrying from mapping-learning, inject the donor's extracted capability into a frozen recipient that never sees donor data or training process. Measure arithmetic gain. The capability bundle either encodes task structure (information) or requires the recipient's own learning context to function.
- **Limit** — S1 describes same-architecture transfer; arithmetic task may require architecture-agnostic capability representation, and 'frozen' evaluation may not allow even the minimal consolidation window the extracted bundle assumes.
- **Action** — Design pilot: inject S1's extracted C_bundle into frozen recipient on arithmetic; baseline: untrained frozen recipient on same task. If frozen recipient gains beyond chance, capability carried information. If no gain, the recipient's training process (not frozen) is required—supporting mapping-learning hypothesis.
- **Cited excerpt** — post-commitment consolidation window. 2.7 Transfer, at the unit level and the agent level NURESA moves learned capability between models at two levels of granularity. In both cases, what moves is the learned capability, not the data that produced it. Unit-level transfer (extract / inject). A unit's consolidated memory can be extracted from a source model and injected into a recipient model of the same architecture: C_bundle = extract_C(source_model) inject_C(recipient_model, C_bundle) The recipi
- **Review** — S1 establishes the core mechanism (capability extracted independent of data) and proposes a direct test: frozen recipient gains = information-carrying; no gain = mapping-learning required. This operationalizes the brief's separation criterion using one pilot with frozen evaluation.

**2. All the runs that I’m doing to test nuresa take a very long time. Is there a more efficient way of doing this?** · E:\Programming\NURESA · passage 202 · outside ordinary results

- **Observation** — The rigorous transfer harness accumulates M once and reuses the snapshot while sweeping C parameters—decoupling the memory component from the consolidation/composition control variables.
- **Transfer** — To isolate information-carrying from mapping-learning, hold the donor's extracted memory constant and vary the recipient's initialization or input statistics while frozen. If frozen recipient gain depends only on memory content (invariant across recipient variants), information is carried. If gain varies with recipient's prior state, the mapping to recipient's representation space (learned during training) is necessary.
- **Limit** — S5's reuse strategy optimizes experimental efficiency but doesn't address how a frozen recipient could benefit from information that may require adaptive mapping; the approach assumes memory is representation-agnostic.
- **Action** — With one new recipient family: extract donor capability once; inject into frozen recipient under two conditions—(A) recipient initialized identically to donor's initialization, (B) recipient randomly initialized. Compare arithmetic performance. If A >> B, recipient's representation alignment (from training, now frozen) enables information transfer. If A ≈ B, memory is information-sufficient.
- **Cited excerpt** — The rigorous transfer harness already exploits that by accumulating `M` once and reusing the snapshot while sweeping `C` parameters.
- **Review** — S5's invariance strategy (hold memory constant, vary recipient prior state while frozen) directly tests whether information is representation-agnostic or mapping-dependent. This provides a meaningful boundary between hypotheses using one family and isolates the causal variable within frozen constraints.

Full requests, responses, candidate IDs, source reopens and timings: [ordinary](../largest/ordinary.json) · [local](../largest/local.json) · [openai](../largest/openai.json) · [anthropic](../largest/anthropic.json)
