# Investigation loop acceptance

The implementation adds explicit investigation mode to the shared Cortex backend. The read path is available through the guidance UI, `get_guidance(mode="investigate")`, and `memory_query`. Ordinary search remains the default. The staged design is in [the specification](investigation-loop.md) and [implementation plan](implementation-plan.md#investigation-implementation-stages).

| Stage | Functional sweep | Failure and boundary sweep |
|---|---|---|
| Graph traversal | PostgreSQL chat and document assertions formed a two-hop path. A structured run reference extended it to three source types. Each hop returned a source handle and evidence. | Cycles, hop limits, missing evidence, a removed project grant and an explicitly dismissed relationship were tested. The restricted path disappeared. |
| Director and internal tools | Tested structured actions, model routing, citation selection, reopening checkpoints, and deterministic metric comparison. | Live Qwen runs exposed premature synthesis and malformed nested action arguments. Typed action fields, library-wide recovery and citation-constrained answers corrected the transport failures. Changed scope cannot resume a checkpoint; incompatible measurement contexts withhold the delta. |
| External knowledge | A live arXiv query returned five entries. Browser selection saved the chosen edition in the disposable project. A later passage search and exact reopen retained external provenance. | Tested invalid identifiers and XML declarations, internal-only mode, public query vocabulary, wrong scope, expired handles, concurrent duplicate saves, and saving an older edition after a newer one. |
| UI, MCP and review | Headless Edge rendered three graph hops, opened a cited passage and a structured record version, and completed an explicit arXiv save. The browser test used controlled model decisions and the real backend and database. Progressive MCP tests used real Ollama inference. | Fixed a stale DevTools attachment in the browser test, updated gateway fixture cost bounds for configured fallback routes, and replaced repeated library ranking with live passage-ID checks after a large-model call exceeded its transport deadline. |

## Reproduction

Run `npm test` for the default suite. Set `LOOP_TEST_DSN` to a disposable PostgreSQL instance to include the database checks. Add `LOOP_BROWSER_E2E=1` and supply an Edge or Chromium binary through `LOOP_BROWSER_EXECUTABLE` to include the headless UI test; it performs a real public arXiv search. The combined suite ran 66 passing tests, 26 skips, and zero failures.

Dedicated runs also exercised the otherwise environment-gated project guidance, provider routing, evidence sets, Hindsight, Markdown ingestion, maintenance, gateway and Z440 web suites in isolated databases. All eight suites passed after correcting the gateway test fixture.

For a live progressive replay, configure `CORTEX_ACCOUNT`, `CORTEX_PROJECT`, `CORTEX_DATABASE`, `CORTEX_URL` and `CORTEX_TOKEN` for a real backend. Set `CORTEX_PROGRESSIVE_REPLAY=1`, choose `CORTEX_REPLAY_PROVIDER` and optionally set `CORTEX_REPLAY_OUTPUT`, then run `node --test test/investigation-replay.test.mjs`. The test reopens returned passage excerpts and experiment quotations through MCP. Reopening a matching quote verifies provenance; scientific relevance and causal validity are assessed separately.
## Five-call scientific evaluation

The [final transcript](../investigation-final-replay.json) contains the exact briefs, answers, evidence and tool receipts. Five independent stdio MCP calls asked for a single new packet-transfer experiment, its hypothesis, decisive comparison and falsifying outcome. Each brief retained the earlier context and added one detail. The calls used local Ollama `gpt-oss:20b`, internal-only retrieval and saved ingest `ingest_20261228_195102_b230fb10`. The backend used disposable control state and read the saved ingest through a tunnel. The model received candidate excerpts from the 13,970-passage corpus.

| Call | Context added | What Cortex returned | Assessment |
|---|---|---|---|
| 1 | Transfer between language-model families | Marked the evidence insufficient. Its draft compared fine-tuning with transferred packets against training from scratch. | Correct to flag missing measurements. The draft varies training as well as packet transfer. |
| 2 | Arithmetic, learned weight update, frozen recipient | Proposed transferred, random and absent packet arms on held-out arithmetic. | Relevant and testable. Averaging the two controls hides whether the real packet beats the stronger control. No original scores surfaced. |
| 3 | Within-Qwen real, fitted-shuffle and base scores | Proposed Qwen-to-Llama against the historical Qwen score of 283/1024. | Cross-family direction is relevant. The answer calls the 1,024 test cases a “1024-packet set” and compares different recipients without a matched within-recipient control. |
| 4 | Independent packet and native reference scores, no observed cross-family result | Marked the draft insufficient. The draft called Qwen-to-Qwen transfer cross-family. | The verdict avoids asserting a cross-family result, but the classification is wrong. An absent prior cross-family result is precisely what the next experiment could measure. |
| 5 | One new recipient family, one pilot, distinguish donor signal from supervised fitting | Proposed comparing Qwen-to-Llama against Qwen-to-Qwen. | Misses the causal question. Recipient size, family and baseline arithmetic ability vary. A higher Llama score cannot establish donor-specific transfer. |

All five responses completed in about four minutes total. The test reopened all 24 experiment quotation entries across the five responses. Some were fragments such as “abilities” from passage 12793. A literal match does not establish that the cited passage supports the inference. Neither blind call recovered the original numeric results. The numbers in calls 3–5 originated in the user brief.

For the final brief, the informative comparison is real donor versus shuffled donor **on the same frozen new recipient**, under matched fitting data, compute and evaluation. Compare their paired held-out predictions and uncertainty. An unfitted recipient gives a descriptive baseline. The [preceding replay](../investigation-acceptance-replay.json) came closer to this control on call 5, which also shows variation across runs. The final local run passes transport and provenance checks and fails the scientific recommendation gate. Keep automatic investigation routing opt-in.
