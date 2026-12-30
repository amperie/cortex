# Largest saved ingest · NURESA · Reuse across model sizes

## Context 1

Can a smaller model reuse work already performed by a larger one?

### ordinary

20 passages. First three in returned order.

1. **m_and_c_lifecycle_commercialization_summary.md** · 13502 · fullText, semantic, hindsight

    payload with small performance loss ``` ### Experiment 10: Cross-Architecture Transfer Purpose: Test the more ambitious claim that memories can move between different model sizes or architectures. Protocol: 1. Train larger source model. 2. Extract memory registers. 3. Map into smaller model by: - layer matching - projection adapter - learned memory translator 4. Compare to distillation and adapter transfer. Success criteria: - smaller model improves from transferred memory - transfer is cheaper than distillation - memory mapping is stable across seeds This is higher risk, but commercially powerful if it works. ### Experiment 11: Partner Pilot Demo Purpose: Create a buyer-readable proof of value. Pick one practical scenario: - personalized wearable model - enterprise assistant profile transfer - robotics fleet update - protein model domain adaptation Build a demo showing: ```text one source learns memory is extracted many instances receive memory performance impr

2. **Cross-Model KV Cache Transfer.pdf** · 12416 · fullText, semantic, hindsight

    s pipeline generalizes intra-model KV reuse. Cross-layer sharing [Brandon et al., 2024, Wu and Tu, 2024, Chang et al., 2025] exploits redundancy within a model, and prefix caching [Zheng et al., 2024, Gim et al., 2024] reuses KV across requests of the same model. Cross-model KV cache transfer maps the cache values from one model to another. Preprint. arXiv:2608.03893v1 [cs.LG] 4 Aug 2026

3. **NURESA Meeting Notes - June-July 2026.docx** · 13212 · fullText, semantic, hindsight

    retrain or just reactivate the memories?) TBD *Experiment 2: Can you fit GPT2 large/medium in a smaller model of GPT2 small empty with retained performance or at least better performance than the small model? Pablo Notes- So along these lines (maybe you've already done this) - it would be good to test somehow whether GPT2 large/medium (or another small model) can approximate GPT 3, 4, 5 performance. Also measure the overhead and how many more parameters the model has because of nuresa. Add to this experiment: Do we have to have nuresa neurons in every layer or can we skip layers to make it more efficient and maintain the same performance? Sparse representation of M + C System hyperparameter tuning - tune all nuresa parameters to compare outcomes and see if the parameter space is stable in high performance areas/across tasks Do the logits converge faster/before it reaches the last layer? Joe's radical hypothesis: the M+C transfer to a smaller set of layers will achieve a neural prun

### local

Search angles: task — reuse of pre‑trained model outputs · mechanism — knowledge distillation in computer vision · alternative — fine‑tuning versus transfer learning. The literal brief also enters retrieval.

**1. m_and_c_lifecycle_commercialization_summary.md** · Unassigned · passage 13502 · also in first three ordinary records

- **Observation** — Experiment 10 proposes a protocol to transfer memory registers from a larger source model to a smaller target model via layer‑matching, projection adapters, and a learned translator.
- **Transfer** — The idea that a small model can *reuse* the distilled knowledge of a larger one by mapping its internal representations (rather than re‑training from scratch) is directly applicable to any scenario where a large pre‑trained network exists but only a lightweight inference‑only model is deployable.
- **Limit** — The protocol assumes a shared or at least compatible architecture (e.g., transformer layers of similar dimensionality). In practice, heterogeneous architectures (e.g., a convolutional backbone feeding a transformer head) would break the simple layer‑matching step, requiring more sophisticated adapters or re‑parameterization.
- **Action** — Prototype a lightweight adapter that projects a 12‑layer BERT‑style encoder’s hidden states into a 6‑layer distilled encoder, then fine‑tune the adapter on a small downstream dataset to validate the transfer protocol.
- **Cited excerpt** — payload with small performance loss ``` ### Experiment 10: Cross-Architecture Transfer Purpose: Test the more ambitious claim that memories can move between different model sizes or architectures. Protocol: 1. Train larger source model. 2. Extract memory registers. 3. Map into smaller model by: - layer matching - projection adapter - learned memory translator 4. Compare to distillation and adapter transfer. Success criteria: - smaller model improves from transferred memory - tran
- **Review** — The excerpt explicitly describes a protocol for transferring memory registers from a larger to a smaller model, directly addressing the question of reuse.

**2. 2304.14402v3.pdf** · Unassigned · passage 12002 · outside first three ordinary records

- **Observation** — Sequence‑to‑sequence distillation uses a teacher’s synthetic output to train a student, requiring only a single pass of the teacher.
- **Transfer** — This demonstrates that a smaller model can *reuse* the teacher’s inference results without re‑executing the full training pipeline, saving compute and data labeling effort.
- **Limit** — The approach is efficient only when the teacher’s output space matches the student’s (e.g., same vocab or output format). If the student has a different output representation (e.g., a classification head vs. a generative decoder), the synthetic outputs may not be directly usable, necessitating additional mapping or re‑tokenization steps.
- **Action** — Implement a cross‑model distillation pipeline where a large LSTM encoder‑decoder generates synthetic summaries for a smaller Transformer decoder, then evaluate whether the student can learn from these outputs without access to the original training data.
- **Cited excerpt** — teacher’s representation, such as logits, output prob- ability, or intermediate activation (Sanh et al., 2019; Jiao et al., 2020; Mirzadeh et al., 2020; Wang et al., 2020; Zhao et al., 2022). For sequence-to-sequence models, sequence-level distillation was introduced by Kim and Rush (2016), where a synthetic out- put generated by the teacher model is used to train the student. This approach is efficient as it only requires running the teacher model once. Previous research has shown the effective
- **Review** — The excerpt cites sequence‑to‑sequence distillation, a concrete method where a small model learns from a large teacher’s outputs, satisfying both observation and transfer.

**3. Cross-Model KV Cache Transfer.pdf** · Unassigned · passage 12416 · also in first three ordinary records

- **Observation** — Cross‑model KV cache transfer maps key‑value pairs from one model’s cache to another, exploiting redundancy within and across models.
- **Transfer** — This shows that a smaller model can *reuse* cached intermediate representations computed by a larger model, potentially reducing inference latency and memory usage for the smaller model.
- **Limit** — KV cache entries are tightly coupled to the model’s attention dimensions and positional encodings; transferring them across models with different hidden sizes or attention heads can lead to misaligned keys/values, causing degraded performance or numerical instability.
- **Action** — Design a projection layer that rescales and re‑indexes KV cache entries from a 24‑layer GPT‑large to a 12‑layer GPT‑small, then benchmark inference speed and accuracy on a standard language modeling benchmark.
- **Cited excerpt** — s pipeline generalizes intra-model KV reuse. Cross-layer sharing [Brandon et al., 2024, Wu and Tu, 2024, Chang et al., 2025] exploits redundancy within a model, and prefix caching [Zheng et al., 2024, Gim et al., 2024] reuses KV across requests of the same model. Cross-model KV cache transfer maps the cache values from one model to another. Preprint. arXiv:2608.03893v1 [cs.LG] 4 Aug 2026
- **Review** — The excerpt details cross‑model KV cache transfer, a specific technique that lets a smaller model reuse cached representations from a larger one, meeting the criteria.

### openai

Search angles: task — smaller model reuse from larger model · mechanism — knowledge distillation transfer learning · alternative — model compression versus knowledge transfer. The literal brief also enters retrieval.

**1. m_and_c_lifecycle_commercialization_summary.md** · Unassigned · passage 13502 · also in first three ordinary records

- **Observation** — Experiment 10 tests whether memories can move between different model sizes or architectures, with the protocol involving extracting memory from a larger model and mapping it into a smaller one.
- **Transfer** — The idea of transferring internal representations or 'memories' from a larger model to a smaller one, using techniques like layer matching or learned translators, could allow smaller models to benefit from the work already performed by larger models.
- **Limit** — The analogy breaks because the excerpt notes only 'small performance loss' and sets as success criteria that the smaller model must improve from the transferred memory, implying that transfer is not always perfect and may require complex mapping or adaptation.
- **Action** — Prototype a memory extraction and mapping pipeline from a trained large model to a smaller model, then empirically measure the performance gain in the smaller model.
- **Cited excerpt** — payload with small performance loss ``` ### Experiment 10: Cross-Architecture Transfer Purpose: Test the more ambitious claim that memories can move between different model sizes or architectures. Protocol: 1. Train larger source model. 2. Extract memory registers. 3. Map into smaller model by: - layer matching - projection adapter - learned memory translator 4. Compare to distillation and adapter transfer. Success criteria: - smaller model improves from transferred memory - tran
- **Review** — The excerpt describes a protocol for transferring memory from a larger to a smaller model, with success defined as the smaller model improving, thus directly supporting and advancing the brief.

**2. nuresa_small_model_experiment_ideas.md** · Unassigned · passage 13539 · outside first three ordinary records

- **Observation** — Direct transfer of memory components (M/C) is only meaningful for same-architecture models; cross-size or cross-architecture transfer requires translation and cannot be treated as direct copying.
- **Transfer** — Transferring learned components between models of different sizes or architectures is possible, but requires explicit translation mechanisms rather than naive copying.
- **Limit** — Direct copying fails when architectures or sizes differ; translation is necessary and may not always preserve the original knowledge perfectly.
- **Action** — Develop and test a translation mechanism for transferring memory components from a large model to a smaller one, and compare its effectiveness to direct copying and retraining.
- **Cited excerpt** — source model with NURESA. 2. Extract M, C, and committed masks. 3. Load them into a fresh same-architecture base model. 4. Load the exported package into a fresh same-architecture base model and compare against retraining, LoRA, and ordinary fine-tuning. ``` Why it matters: Same-architecture transfer is the only version where direct `M/C` transfer is plausibly meaningful. Cross-size or cross-architecture transfer needs translation and should not be treated as direct copying. Success criteria
- **Review** — The excerpt establishes that transfer between different model sizes is possible with translation, and proposes developing such mechanisms, which specifically advances the brief.

### anthropic

Search angles: task — model compression knowledge transfer · mechanism — transfer learning neural networks · alternative — scaling laws model independence. The literal brief also enters retrieval.

**No published connection.** Synthesis unavailable

## Context 2

Can a smaller model reuse work already performed by a larger one? The repeated work happens before the first generated token; we can learn a translation once.

### ordinary

20 passages. First three in returned order.

1. **2304.14402v3.pdf** · 12002 · fullText, hindsight

    teacher’s representation, such as logits, output prob- ability, or intermediate activation (Sanh et al., 2019; Jiao et al., 2020; Mirzadeh et al., 2020; Wang et al., 2020; Zhao et al., 2022). For sequence-to-sequence models, sequence-level distillation was introduced by Kim and Rush (2016), where a synthetic out- put generated by the teacher model is used to train the student. This approach is efficient as it only requires running the teacher model once. Previous research has shown the effectiveness of sequence- level distillation (Costa-jussà et al., 2022; Behnke et al., 2021; Bogoychev et al., 2020). In our work, we adopt sequence-level distillation using the out- put of gpt-3.5-turbo to train our model. Our approach stands out by training on a significantly larger dataset and distilling it into much smaller models. Additionally, we provide various student models as part of our contributions. 3 Dataset Generation Our approach involves the distillation of knowledge from large language

2. **2304.14402v3.pdf** · 12001 · fullText, hindsight

    ficant improvements in vanilla language models’ responsiveness to instructions. Inspired by these findings, other works have focused on instruction tuning vanilla language models using model-generated instructions (Taori et al., 2023; Chiang et al., 2023; Anand et al., 2023; Li et al., 2023; Wang et al., 2023b; ?). In this study, we present the largest instruction dataset generated by gpt-3.5-turbo to date. We then fine-tune a collec- tion of language models to create our LaMini-LM models. Knowledge Distillation Knowledge distillation is a technique that trains a smaller model, called the student, by leveraging knowledge from a larger model, the teacher (Hinton et al., 2015). One com- mon method is to train the student to match the

3. **Frozen_NURESA_Transformer_Experiment_v3_18.ipynb** · 5639 · fullText, semantic

    import copy from transformers import GPT2LMHeadModel, GPT2Tokenizer print('Loading GPT-2 small...') tokenizer = GPT2Tokenizer.from_pretrained(MODEL_NAME) tokenizer.pad_token = tokenizer.eos_token # Load ONCE, then deep copy BEFORE wrapping. # This guarantees bit-identical starting weights — no risk of # non-determinism from two separate from_pretrained() + .to(DEVICE) calls. base_model = GPT2LMHeadModel.from_pretrained(MODEL_NAME).to(DEVICE) baseline_model = copy.deepcopy(base_model) nuresa_model = base_model # reuse the original, wrap it below del base_model # avoid confusion — nuresa_model IS this object # Verify weights are identical before wrapping with torch.no_grad(): for (n1, p1), (n2, p2) in zip(nuresa_model.named_parameters(), baseline_model.named_parameters()): assert n1 == n2, f'Parameter name mismatch: {n1} vs {n2}' assert torch.equal(p1, p2), f'Parameter value mismatch at {n1}' print('Weight identity verified: nuresa_model and baseline_model are

### local

Search angles: task — reuse pre‑generated translation work · mechanism — knowledge distillation across model sizes · alternative — full fine‑tuning from scratch. The literal brief also enters retrieval.

**1. 2304.14402v3.pdf** · Unassigned · passage 12002 · also in first three ordinary records

- **Observation** — Sequence‑to‑sequence models can be distilled by feeding the teacher’s synthetic output to the student, requiring only a single forward pass of the teacher.
- **Transfer** — Reuse the teacher’s pre‑generated translation (or any other sequence) as a static cache that the smaller model can read from, eliminating the need to recompute the same encoder‑decoder pass for every new input.
- **Limit** — The teacher’s output is only useful for the exact task and domain it was trained on; it cannot adapt to new prompts or contexts that diverge from the cached examples.
- **Action** — Implement a lightweight lookup table that stores the teacher’s pre‑computed translations for a representative set of prompts, and have the student model query this table before generating its own output.
- **Cited excerpt** — teacher’s representation, such as logits, output prob- ability, or intermediate activation (Sanh et al., 2019; Jiao et al., 2020; Mirzadeh et al., 2020; Wang et al., 2020; Zhao et al., 2022). For sequence-to-sequence models, sequence-level distillation was introduced by Kim and Rush (2016), where a synthetic out- put generated by the teacher model is used to train the student. This approach is efficient as it only requires running the teacher model once. Previous research has shown the effective
- **Review** — The excerpt cites sequence‑to‑sequence distillation (Kim & Rush 2016) and notes that the teacher only needs to be run once, directly supporting the observation that a smaller model can reuse work already performed by a larger one. The transfer idea of caching the teacher’s output and having the student read it is a concrete, actionable step that advances the brief by eliminating repeated encoder‑decoder passes.

**2. 94a79604-NURESA_ESM2_AAV_2 (1).ipynb** · Unassigned · passage 11595 · outside ordinary results

- **Observation** — The NURESA overlay technique injects a frozen SFT‑trained sub‑network into a fresh base model, achieving zero‑training performance on a new task.
- **Transfer** — Apply a similar overlay: keep a small, task‑specific module (e.g., a LoRA adapter or a set of fine‑tuned neurons) trained on the large model, then copy it into the smaller model’s architecture so the small model can benefit from the large model’s work without re‑training from scratch.
- **Limit** — The overlay assumes architectural compatibility; if the small model’s layer dimensions differ, the injected weights may not align, leading to degraded performance or runtime errors.
- **Action** — Prototype a LoRA‑style adapter trained on the large model, then copy its weight matrices into the corresponding layers of the smaller model and evaluate on a held‑out validation set.
- **Cited excerpt** — # NURESA × ESM2-150M: AAV Fitness Prediction **Experiment:** Compare three approaches on the AAV mutational landscape task (FLIP benchmark): 1. **Base ESM2-150M** — frozen embeddings + prediction head (no fine-tuning) 2. **SFT ESM2-150M** — full model fine-tuning (standard approach) 3. **NURESA Overlay ESM2-150M** — vault injection from SFT into fresh base model (zero training on target task) **Metric:** Spearman correlation on held-out test set **Reference baselines (Schmirler et al. 2024):*
- **Review** — The excerpt describes the NURESA overlay technique, which injects a frozen sub‑network from a larger model into a fresh base model, demonstrating a concrete method for a smaller model to benefit from a larger model’s work without retraining. The proposed transfer of a LoRA‑style adapter mirrors this idea and provides a clear, actionable action that aligns with the brief.

**3. fine-tuning protein language models supplement.pdf** · Unassigned · passage 11967 · outside ordinary results

- **Observation** — LoRA fine‑tuning achieves performance comparable to full‑model fine‑tuning while only updating a tiny fraction of parameters.
- **Transfer** — Use LoRA to transfer the large model’s learned translation logic into the small model: train a LoRA adapter on the large model’s outputs, then apply that adapter to the small model, effectively re‑using the large model’s computation with minimal overhead.
- **Limit** — LoRA’s effectiveness depends on the similarity of the two models’ base weights; if the small model is too different, the adapter may not capture the large model’s behavior accurately.
- **Action** — Train a LoRA adapter on the large model’s translation task, then load the adapter into the small model and run a side‑by‑side comparison of translation quality versus the large model alone.
- **Cited excerpt** — 5 Full model fine-tuning vs LoRA Analog to the main result heatmap (Fig. 1) we compute the percentage differences between the LoRA fine-tuned and fully fine-tuned models (1) here: ∆(PT ) = per f ormance(PT )LoRA − per f ormance(PT ) f ull_model (1) Fig. S2 confirms, that LoRA reaches a similar performance when compared to fine-tuning of the entire model. While there are some exceptions, the difference is not significant for most model / prediction task (PT) combinations. The average improvement
- **Review** — The excerpt reports that LoRA fine‑tuning achieves performance comparable to full‑model fine‑tuning, directly supporting the observation that a smaller model can reuse a larger model’s learned behavior. The suggested transfer—training a LoRA adapter on the large model and loading it into the small model—is a specific, actionable step that advances the brief by reusing the large model’s computation.

### openai

Search angles: task — smaller model reusing larger model's computation · mechanism — knowledge distillation in neural networks · alternative — transfer learning versus knowledge distillation. The literal brief also enters retrieval.

**1. 2304.14402v3.pdf** · Unassigned · passage 12002 · also in first three ordinary records

- **Observation** — Sequence-level distillation allows a student model to learn from a teacher model by training on synthetic outputs generated by the teacher, requiring only a single pass of the teacher model.
- **Transfer** — A smaller model can reuse the work of a larger model by training on outputs generated by the larger model, thus avoiding repeated computation for each inference.
- **Limit** — The analogy breaks if the task requires dynamic adaptation or if the student model's capacity is insufficient to capture the teacher's knowledge, especially outside the distilled domain.
- **Action** — Implement sequence-level distillation for your target task: generate outputs from the large model once, then train the small model on these outputs to evaluate performance and efficiency gains.
- **Cited excerpt** — teacher’s representation, such as logits, output prob- ability, or intermediate activation (Sanh et al., 2019; Jiao et al., 2020; Mirzadeh et al., 2020; Wang et al., 2020; Zhao et al., 2022). For sequence-to-sequence models, sequence-level distillation was introduced by Kim and Rush (2016), where a synthetic out- put generated by the teacher model is used to train the student. This approach is efficient as it only requires running the teacher model once. Previous research has shown the effective
- **Review** — The excerpt establishes that sequence-level distillation lets a smaller model reuse work from a larger one by training on outputs generated in a single teacher pass, directly supporting and advancing the brief's claim about avoiding repeated computation.

### anthropic

Search angles: task — model compression knowledge transfer · mechanism — transfer learning domain adaptation · alternative — redundant computation vs efficient inference. The literal brief also enters retrieval.

**1. m_and_c_lifecycle_commercialization_summary.md** · Unassigned · passage 13502 · outside ordinary results

- **Observation** — Memory registers extracted from a larger source model can be mapped into a smaller model via layer matching, projection adapter, or learned memory translator, with the smaller model improving from transferred memory compared to distillation and adapter transfer.
- **Transfer** — Pre-compute and extract reusable intermediate representations (memory registers) from the larger model's inference, then translate them into the smaller model's space using a learned mapping. This amortizes the larger model's work across deployments.
- **Limit** — Transfer works for the same task; cross-task or task-agnostic memory translation is not addressed. Architecture mismatch (depth, width) requires explicit adaptation, so the translation itself becomes a training cost.
- **Action** — Train a learned memory translator on a held-out task to verify that layer-matched registers from a large model improve small-model accuracy on novel tasks without retraining the small model's core weights.
- **Cited excerpt** — payload with small performance loss ``` ### Experiment 10: Cross-Architecture Transfer Purpose: Test the more ambitious claim that memories can move between different model sizes or architectures. Protocol: 1. Train larger source model. 2. Extract memory registers. 3. Map into smaller model by: - layer matching - projection adapter - learned memory translator 4. Compare to distillation and adapter transfer. Success criteria: - smaller model improves from transferred memory - tran
- **Review** — Excerpt explicitly describes extracting memory registers from larger model and mapping via learned translator into smaller model—direct pre-token computation reuse across deployments without retraining small model core weights.

## Context 3

Can a smaller model reuse work already performed by a larger one? The repeated work happens before the first generated token; we can learn a translation once. The models are from one family. We need separate measures for prompt processing cost and the quality of what the smaller model generates.

### ordinary

20 passages. First three in returned order.

1. **Cross-Model KV Cache Transfer.pdf** · 12415 · fullText, semantic, hindsight

    ices swap between different-sized members of a model family [Yang et al., 2025, Grattafiori et al., 2024]. Family members share core architectural choices and substantial pretraining data, but differ in architectural details and training recipe across scales. Both trends compound prefill cost. Long sessions stretch the prompt, and each model swap re-prefills the accumulated context on the receiver. Prefill is the forward pass that populates the KV cache before generation. Its cost scales with model size and prompt length. Prefix caching mitigates this within a single model only. Since prefill’s output is the KV cache, reusing it across models reduces to a representation problem of transforming one model’s KV cache into another’s expected format. We call this cross-model KV cache transfer and restrict the present study to within-family transfer. The mapping is bidirectional. Small-to-large transfer upgrades quality, and large-to-small reduces cost. Figure 1 illustrates the pipeline. Thi

2. **2304.14402v3.pdf** · 12001 · fullText, hindsight

    ficant improvements in vanilla language models’ responsiveness to instructions. Inspired by these findings, other works have focused on instruction tuning vanilla language models using model-generated instructions (Taori et al., 2023; Chiang et al., 2023; Anand et al., 2023; Li et al., 2023; Wang et al., 2023b; ?). In this study, we present the largest instruction dataset generated by gpt-3.5-turbo to date. We then fine-tune a collec- tion of language models to create our LaMini-LM models. Knowledge Distillation Knowledge distillation is a technique that trains a smaller model, called the student, by leveraging knowledge from a larger model, the teacher (Hinton et al., 2015). One com- mon method is to train the student to match the

3. **Cross-Model KV Cache Transfer.pdf** · 12413 · fullText, hindsight

    Cross-Model KV Cache Transfer in LLM Families: A Closed-Form Linear Mapping for Prefill Reuse Taekyung Heo Rasoul Shafipour Ritchie Zhao Maximilian Golub Mohammad Mahdi Kamani Ritika Borkar Makesh Tarun Chandran Pantea Zardoshti Bita Darvish Rouhani NVIDIA Abstract Production deployments often swap between different-sized models in a family for cost-quality cascading, mid-conversation switching, and routing, and each swap forces the receiver to repay the prefill from scratch. We propose cross-model KV cache transfer, where the receiver reuses the source’s KV cache, skipping prefill. We find that cross-model KV has substantial linear structure across matched-KV pairs, where source and target share KV head count and per-head dimension. On Qwen3 14B→32B, one source layer explains 56% of variance in the target’s keys and 32% in values, rising to 79% and 65% with multiple source layers. Building on this, we design a closed-form ridge mapper that operates per head and proceeds in three steps

### local

Search angles: task — reuse pre‑generated translation in smaller model · mechanism — knowledge distillation for prompt‑only reuse · alternative — prompt‑tuning vs. full fine‑tuning. The literal brief also enters retrieval.

**1. nuresa_small_model_experiment_ideas.md** · Unassigned · passage 13535 · outside ordinary results

- **Observation** — Instruction distillation can make a small model competitive when the adaptation signal is strong
- **Transfer** — Use a high‑quality, task‑specific instruction set (e.g., a distilled dataset from a large model) to fine‑tune the small model
- **Limit** — The distillation signal may not capture all nuances of the large model’s internal representations, so the small model may still lag on out‑of‑distribution prompts
- **Action** — Create a pilot distillation pipeline: generate a 10‑k instruction set from the large model, fine‑tune the small model, and benchmark on a held‑out domain set
- **Cited excerpt** — uence tasks ``` Why it matters: Literature on instruction distillation supports the idea that smaller models can become surprisingly competitive when the adaptation signal is strong. This is the most plausible path for showing that NURESA helps a small model punch above its size. Success criteria: ```text small NURESA approaches or beats large base on the domain task small NURESA beats small standard fine-tune general retention does not collapse compute cost is materially lower than the larg
- **Review** — Excerpt cites instruction‑distillation literature showing small models can match large ones when the adaptation signal is strong, directly supporting the brief’s claim that a smaller model can reuse work from a larger one.

**2. Cross-Model KV Cache Transfer.pdf** · Unassigned · passage 12415 · also in first three ordinary records

- **Observation** — Prefill cost scales with model size and is incurred each time a model swap occurs in a family
- **Transfer** — When reusing a large model’s pre‑generated translation, only the small model’s prompt‑processing cost needs to be paid, saving the expensive prefill of the large model
- **Limit** — The small model still needs to process the entire prompt, and if the prompt is very long, its KV cache may become a bottleneck, negating some savings
- **Action** — Measure KV‑cache memory and latency for the small model on the target prompt length; if it exceeds a threshold, consider chunking or prompt‑compression techniques
- **Cited excerpt** — ices swap between different-sized members of a model family [Yang et al., 2025, Grattafiori et al., 2024]. Family members share core architectural choices and substantial pretraining data, but differ in architectural details and training recipe across scales. Both trends compound prefill cost. Long sessions stretch the prompt, and each model swap re-prefills the accumulated context on the receiver. Prefill is the forward pass that populates the KV cache before generation. Its cost scales with mo
- **Review** — Excerpt explains that prefill cost scales with model size and is incurred on each swap, implying that reusing a large model’s pre‑generated translation would save the expensive prefill for the small model, aligning with the brief’s focus on prompt‑processing cost.

**3. fine-tuning protein language models supplement.pdf** · Unassigned · passage 11967 · outside first three ordinary records

- **Observation** — LoRA fine‑tuning achieves performance comparable to full‑model fine‑tuning for most tasks
- **Transfer** — Instead of full fine‑tuning the small model, apply LoRA adapters to it, leveraging the large model’s pre‑trained weights while keeping compute low
- **Limit** — LoRA may not capture task‑specific nuances that full fine‑tuning would, especially for very small models where the adapter capacity is limited
- **Action** — Implement a LoRA adapter on the small model, train on the distilled instruction set, and compare BLEU/accuracy to a fully fine‑tuned baseline
- **Cited excerpt** — 5 Full model fine-tuning vs LoRA Analog to the main result heatmap (Fig. 1) we compute the percentage differences between the LoRA fine-tuned and fully fine-tuned models (1) here: ∆(PT ) = per f ormance(PT )LoRA − per f ormance(PT ) f ull_model (1) Fig. S2 confirms, that LoRA reaches a similar performance when compared to fine-tuning of the entire model. While there are some exceptions, the difference is not significant for most model / prediction task (PT) combinations. The average improvement
- **Review** — Excerpt reports that LoRA fine‑tuning achieves comparable performance to full fine‑tuning, indicating a viable method for a small model to benefit from a large model’s knowledge without full retraining, matching the brief’s goal of reusing prior work.

### openai

Search angles: task — Reuse of computation in smaller models after larger model inference · mechanism — Knowledge distillation and transfer learning in neural networks · alternative — Prompt processing cost versus output quality in model efficiency. The literal brief also enters retrieval.

**1. Cross-Model KV Cache Transfer.pdf** · Unassigned · passage 12415 · also in first three ordinary records

- **Observation** — Each model swap between different-sized members of a model family requires a re-prefill of the accumulated context on the receiver, and prefill cost scales with model size.
- **Transfer** — The cost of prompt processing (prefill) is not shared or reused between models of different sizes, even within the same family; each model must independently process the prompt before generating output.
- **Limit** — This analogy breaks if the models are architecturally identical and can share internal state representations, which is not generally the case for current LLMs.
- **Action** — Explicitly measure and report prompt processing (prefill) cost separately from generation quality when evaluating workflows that swap between model sizes.
- **Cited excerpt** — ices swap between different-sized members of a model family [Yang et al., 2025, Grattafiori et al., 2024]. Family members share core architectural choices and substantial pretraining data, but differ in architectural details and training recipe across scales. Both trends compound prefill cost. Long sessions stretch the prompt, and each model swap re-prefills the accumulated context on the receiver. Prefill is the forward pass that populates the KV cache before generation. Its cost scales with mo
- **Review** — Establishes that prompt processing (prefill) must be repeated for each model, even within a family, and recommends measuring prefill cost and generation quality separately, directly advancing the brief's requirements.

### anthropic

Search angles: task — model weight transfer smaller reuse larger · mechanism — metabolic pathways enzyme recycling biology · alternative — redundant computation vs distributed processing. The literal brief also enters retrieval.

**1. m_and_c_lifecycle_commercialization_summary.md** · Unassigned · passage 13502 · outside first three ordinary records

- **Observation** — Memory registers extracted from a larger source model can be mapped into a smaller model using layer matching, projection adapters, or learned memory translators, with the smaller model improving from transferred memory
- **Transfer** — The learned memory translator mechanism—training a projection that maps larger model activations to smaller model spaces—directly addresses your translation-once idea. Apply this adapter at the prefill stage to convert prompt representations from large to small model format, amortizing cost across all subsequent queries
- **Limit** — Memory transfer in S1 targets learned task representations, not the full KV cache; your problem couples prompt encoding with generation quality, requiring separate measurement of both. Adapter overhead itself adds latency unless fused into the smaller model's forward pass
- **Action** — Implement a learned projection adapter trained on held-out prompt-response pairs from the large model; measure prefill time and generation quality separately; iterate on adapter depth to minimize each cost independently
- **Cited excerpt** — payload with small performance loss ``` ### Experiment 10: Cross-Architecture Transfer Purpose: Test the more ambitious claim that memories can move between different model sizes or architectures. Protocol: 1. Train larger source model. 2. Extract memory registers. 3. Map into smaller model by: - layer matching - projection adapter - learned memory translator 4. Compare to distillation and adapter transfer. Success criteria: - smaller model improves from transferred memory - tran
- **Review** — Establishes learned projection adapters to map large-to-small model activations; maps directly to 'translation-once' at prefill stage with separate measurement framework.

**2. Cross-Model KV Cache Transfer.pdf** · Unassigned · passage 12415 · also in first three ordinary records

- **Observation** — Prefill cost compounds when model family members are swapped mid-session because the accumulated context must be re-prefilled on the receiver, with cost scaling linearly with prompt length
- **Transfer** — Your translation-once framing aligns with this: pre-compute and cache the large model's prefill (KV cache) once at session start, then reuse a fixed prefix encoding across all small model inferences. This decouples prefill cost from generation cost and eliminates re-prefilling on swap
- **Limit** — S4 describes the cost of repeated prefilling; it does not address *how well* a smaller model uses a large model's cached representations for token generation. Quality decay from frozen prefix embeddings is orthogonal to cost savings
- **Action** — Measure separately: (1) prefill time saved by reusing large model's KV cache prefix, (2) perplexity or task accuracy of the small model using that frozen prefix. Report both. If quality loss exceeds threshold, fine-tune small model's generation head on that prefix representation
- **Cited excerpt** — ices swap between different-sized members of a model family [Yang et al., 2025, Grattafiori et al., 2024]. Family members share core architectural choices and substantial pretraining data, but differ in architectural details and training recipe across scales. Both trends compound prefill cost. Long sessions stretch the prompt, and each model swap re-prefills the accumulated context on the receiver. Prefill is the forward pass that populates the KV cache before generation. Its cost scales with mo
- **Review** — Establishes prefill cost as re-prefilling burden; proposes KV cache prefix reuse—decouples prompt cost from generation, enabling separate measurement of both as required.

Full requests, responses, candidate IDs, source reopens and timings: [ordinary](../largest/ordinary.json) · [local](../largest/local.json) · [openai](../largest/openai.json) · [anthropic](../largest/anthropic.json)
