# Does Cortex find useful connections across projects?

**Verdict.** Cortex sometimes finds a design precedent a project note would be unlikely to contain. The clearest result was a Researcher status contract resurfacing for Quorum. It also invents plausible design details that the source never tested. An exact citation answers “did this source say that?” It does not answer “will this work here?” The NURESA experiment test exposed that gap even after a second model pass.

## Which data did we test?

| Available account corpus | Current passages | Distinct project, source kind and record combinations | Text bytes |
|---|---:|---:|---:|
| Live Cortex | 2,918 | 15 | 1,238,895 |
| Earlier ready ingest, Dec 28 | 13,807 | 465 | 9,447,725 |
| **Largest ready ingest, Dec 28 at 19:51** | **13,970** | **508** | **9,464,665** |

The primary test ran against `ingest_20261228_195102_b230fb10`. The saved database and its search indexes were read through Cortex. A disposable control database held the test configuration, investigation runs and feedback. The archive contains chat turns, attachments and documents. It has 13,763 indexed vector passages and 13,970 Hindsight receipts. Receipts record ingestion, not retrieval quality. No native structured records were available in this snapshot. [Inventory](../eval/connections/inventory.json)

The second test asked whether Cortex could have helped before the decisions were made. We froze three briefs and excluded the decision threads, then built a historical corpus from 114 Markdown documents, one metrics CSV and six reading-list papers with publication evidence predating December 16 at 00:00 UTC. Repository versions were pinned. We could verify the papers' dates, but not when Pablo personally added them. This smaller corpus had different index coverage. Differences between runs cannot be attributed to corpus size alone. The largest ingest includes later conversations, so only the historical run tests hindsight leakage. [Source manifest](../eval/connections/manifest.json)

## What was asked and what came back?

Each link below contains all three progressively longer prompts verbatim, the ordinary search results, and each model's proposed connections, evidence, limits, actions and review. The linked JSON files include every returned hit and source reopen. The first three cases reflect real decisions. The fourth is a known-paper control. The fifth explores a new decision.

| Scenario | Context added after the initial question | Largest ingest | Historical holdout |
|---|---|---|---|
| NURESA donor information vs fitted mapping | Arithmetic, frozen recipient, one family and one pilot | [Responses](../eval/connections/reports/largest-1.md) | [Responses](../eval/connections/reports/final-1.md) |
| Quorum host vs extension responsibilities | Visible current stage, configuration-defined stages, changing result types | [Responses](../eval/connections/reports/largest-2.md) | [Responses](../eval/connections/reports/final-2.md) |
| Researcher iteration inspection | Repeated loops, retried steps, original inputs, outputs and errors | [Responses](../eval/connections/reports/largest-3.md) | [Responses](../eval/connections/reports/final-3.md) |
| NURESA reuse across model sizes | Work before first token, one-time translation, same family, separate cost and quality | [Responses](../eval/connections/reports/largest-4.md) | [Responses](../eval/connections/reports/final-4.md) |
| Researcher promotion after screening | Shared data, measurement noise, independent confirmation, fixed budget, failed candidates | [Responses](../eval/connections/reports/largest-5.md) | [Responses](../eval/connections/reports/final-5.md) |

Each level was a fresh MCP call with the cumulative brief. Ordinary search received the same text. The configured models were Ollama gpt-oss:20b, OpenAI gpt-4.1-2025-04-14 and Anthropic claude-haiku-4-5-20251001. The cloud grant covered briefs and retrieved excerpts. We did not send a database dump. Runs for the three providers overlapped, so timings reflect this setup. A single run per prompt gives no estimate of run-to-run variation.

## Scorecard

| Corpus and method | Calls with results / 15 | Suggestions | Exact citation reopens | Suggestions citing a record outside all ordinary hits for that brief | Median seconds |
|---|---:|---:|---:|---:|---:|
| Largest · ordinary | 15 | — | — | — | 5.3 |
| Largest · local | 14 | 28 | 28 | 11 | 55.1 |
| Largest · OpenAI | 12 | 15 | 15 | 5 | 40.0 |
| Largest · Anthropic | 14 | 23 | 23 | 7 | 48.5 |
| Historical · ordinary | 15 | — | — | — | 0.3 |
| Historical · local | 15 | 29 | 29 | 10 | 28.1 |
| Historical · OpenAI | 15 | 21 | 21 | 2 | 8.1 |
| Historical · Anthropic | 15 | 29 | 29 | 8 | 15.7 |

On the largest ingest, all 66 citations reopened and 23 pointed to records absent from ordinary search for the same prompt. Suggestions may recur across providers or prompt levels. These counts measure retrieval breadth. The decision assessments below judge usefulness. GPT-4.1 withheld three responses after review, local found no useful connection once, and Claude had one synthesis failure. [Machine-readable scorecard](../eval/connections/reports/scorecard.json)

## Decision quality

### Flagship model replay

We repeated the 15 largest-ingest prompts with GPT-6.3 Astra at low reasoning effort and Claude Opus 5.6. The same MCP workflow retrieved evidence independently for each call. Astra returned suggestions on 14/15 calls, with 29 exact citation reopens and a median of 49.5 seconds. Opus returned suggestions on 15/15 calls, with 31 exact reopens and a median of 47.5 seconds. Cortex's old forced-tool format failed on Opus before this replay. The completed Opus run used native structured JSON. See the [Astra transcript](../eval/connections/flagship/openai.json) and [Opus transcript](../eval/connections/flagship/anthropic.json) for exact prompts, answers, stage receipts and evidence.

On the richest donor-transfer brief, both flagships explicitly fitted a control mapping under the same budget. On the cache-reuse brief, both compared translated KV with native small-model prefill and included translation overhead. On screening, Astra split the data by shared dependency before confirmation and separated failed replications from candidates never tested. Opus specified a fresh confirmation split and a compute cap, although its suggested minimum of three seeds still needs justification. These are stronger decisions than the earlier responses on these briefs. They are experimental proposals, and the five related scenarios cannot establish a general provider ranking.

| Decision | What ordinary search contributed | What reasoning added or missed | Assessment |
|---|---|---|---|
| Donor signal | Historical search found replication and reload hygiene. The largest ingest returned related composition experiments. | Historical OpenAI proposed an irrelevant donor under the same mapping-learning process. In the richest largest-corpus call GPT-4.1 abstained. Claude proposed an untrained baseline, and local proposed a scratch comparison. Both change more than donor information. | A genuine source and a frozen recipient still leave a confound. To answer this brief, fit both mappings under the same data, budget and protocol, changing donor information alone, then compare on held-out arithmetic. |
| Quorum workflow | On the largest ingest the richest hybrid result concerned a Qwen experiment sequence. Ordinary historical hits included admin pagination and executor publication. | Both local and OpenAI found NeuralSignalResearcher's durable stage and status contract in the holdout. On the largest corpus Claude translated experiment-stage dependencies into a host contract. Local proposed extension events. | The status contract is the useful precedent. Shared navigation and extension-defined payloads follow as a design proposal. Making the host enforce all execution ordering goes beyond the evidence. |
| Researcher iteration | Historical search surfaced a checkpoint spec with the richest prompt. Largest hybrid put a research paper first. | Historical OpenAI and Claude turned executor attempt identities into a drill-down keyed by run and attempt. Local proposed a hierarchical endpoint. Largest Claude indexed a trace by iteration and attempt, and GPT-4.1 proposed state snapshots. | Immutable attempt identity transfers well. Snapshots alone leave the relationship to the overall run unspecified. Quant Crucible executor material is a separate project's precedent. |
| Model-size reuse | With all constraints, full-text and hybrid ranked the reading-list paper *Cross-Model KV Cache Transfer* first. | Historical local proposed exporting and importing KV caches and measuring latency and quality. Historical OpenAI proposed logit distillation, which does not reuse the prompt's computed state. On the largest ingest GPT-4.1 progressed from memory mapping to sequence distillation to separate prefill and quality measures. | Ordinary search wins on identifying the paper directly. Use synthesis to design measurements only after checking that the proposed method reuses computation. |
| Promotion after screening | The richest largest-corpus hybrid hit was a knowledge-transfer PDF. | Historical Claude proposed reseeding a winning candidate before committing to a full sweep. Historical OpenAI focused on recording failed reproductions. Local proposed a percentile threshold. | Each addresses part of the brief. Reseeding alone does not create independent confirmation when data are reused. Logging failures does not allocate compute. |

The clearest accuracy failure came in GPT-4.1's richest cache-reuse answer. It recommended the right measurements while claiming that each differently sized model must independently process the prompt. Ordinary search had already found a paper about transferring that state. An implementation limitation in one source cannot establish impossibility across architectures. In the screening case, GPT-4.1 adapted better. It progressed from a generic threshold to a budgeted replication rule with explicit failure reporting. Different seeds still need an independent evaluation set when candidates share screening data.

Claude's second suggestion on that same brief was more useful: separately measure prefill time saved and the smaller model's perplexity or task accuracy with the transferred prefix. Its first suggestion concerned a less directly relevant memory adapter. Local also cited the right paper, but its first suggestion was instruction distillation. Candidate order materially affected what the user would see first.

## Search mechanisms and controls

The four passage strategies were each called for all fifteen briefs on the largest corpus. Their first hits differed even with identical prompts.

| Richest brief | Full text | Vector | Hindsight | Hybrid |
|---|---|---|---|---|
| Donor signal | ESM2 AAV notebook | NURESA knowledge-transfer PDF | Composition vs LoRA notebook | Composition vs LoRA notebook |
| Workflow screen | Neural Networks Are Already Clean | Live-console layout conversation | ESM2 receiver notebook | Review Qwen experiment ideas |
| Iteration inspection | AGI to ASI paper | Find Qwen GSM8K zero-score run | dream-rsi paper | dream-rsi paper |
| Model-size reuse | Cross-Model KV Cache Transfer | Qwen package-transfer experiment | NURESA meeting notes | Cross-Model KV Cache Transfer |
| Screening | AGI to ASI paper | AGI to ASI paper | GPT2 privacy notebook | NURESA knowledge-transfer PDF |

Vector search found operationally relevant chats missed by full text. Hybrid's first hit could still be off task. Topic discovery saw 59 eligible items in the tested scope, with one cluster and 57 unclustered. A routing fix restored direct topic reads against a saved ingest. Graph search reopened one known stored edge, but the requested project-to-project path produced no evidence. This benchmark does not establish useful multi-hop graph discovery. Public arXiv search returned five external entries. Structured search on the archive returned no native records. On the historical CSV, Cortex opened versions and declined a numeric comparison across GSM8K and MATH-500 because the populations differed. [Indexed calls](../eval/connections/results/indexed.json) · [Largest-corpus tool calls](../eval/connections/largest/tools.json) · [Topic retest](../eval/connections/largest/topic-retest.json) · [Historical structured and feedback controls](../eval/connections/final/tools.json)

## Implementation checks

The discovery sweeps covered duplicate sources, malformed citations, withdrawn evidence and abstention. The interface and persistence sweeps covered MCP and browser entry points, opening exact evidence, saving and dismissing, account boundaries and revoked sources. Full regression on the shipped working tree recorded **82 passes, zero failures and 26 skips**. The browser tests exercised the UI with a controlled model. The provider comparisons above exercised real inference over MCP. The earlier development run is retained separately and excluded from the final comparison. [Pilot calls](../eval/connections/results/)
