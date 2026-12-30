# Packet-transfer reasoning gate comparison

Five independent calls per provider used the same cumulative briefs, stdio MCP, investigation mode, internal-only retrieval and saved ingest `ingest_20261228_195102_b230fb10`. Routing was pinned per run. The transcript for each provider includes the exact question, retrieved data, model receipts, returned recommendation or gap, and audit checks. The runs used a disposable backend and the original saved ingest. A returned experimental design is a prediction; an exact quotation verifies provenance, while the quality audit judges whether it supports the relevant factual assertion.

1. Ask for a single new experiment on cross-family packet transfer.
2. Specify arithmetic, a learned source weight update and a frozen recipient.
3. Supply within-Qwen real, fitted-shuffle and base scores of 283, 202 and 131 out of 1,024.
4. Add the second trained packet (280), native packet (552) and absence of cross-family results in the brief.
5. Limit the budget to one new recipient family and one pilot. Distinguish donor-specific benefit from supervised fitting.

## OpenAI

GPT-4.1 drafted progressively more relevant experiments. Calls 1 and 2 proposed a cross-family transfer compared with an untreated recipient. Call 1 also included a within-family baseline. Calls 3 and 4 added shuffled controls on the new recipient. Call 5 compared a real fitted mapping with a fitted shuffle on the same recipient family with other conditions held fixed. This is a substantially better contrast than the original local run's Qwen-versus-Llama accuracy comparison.

The gate withheld all five OpenAI drafts. In every case the design passed the overall question check, but the limitation made a historical claim that exceeded the retrieved evidence. For example, call 5 said “No cross-family transfer measurements are currently available; all reported results are within-family.” The brief establishes only that it supplies no cross-family result. The publication rate conceals the quality of the proposed contrasts, and the drafts must not be counted as published recommendations.

[OpenAI transcript](../investigation-gated-openai.json) · [Claude transcript](../investigation-gated-anthropic.json) · [Local transcript](../investigation-gated-local.json) · [Previous ungated local transcript](../investigation-final-replay.json)

## Claude at the configured limits

Claude Haiku 4.5 abstained on the first brief because the material did not establish cross-family implementation details. The next four calls produced no publishable answer. The provider receipt for call 2 reports response validation failure, calls 3 and 4 report truncated output, and call 5 exceeded the audit input budget. None of these four failures is evidence that Claude judged a particular scientific design wrong. They prevented that judgment from being verified.

## Interpretation

Both the design verdict and each claim check must pass. This avoids publishing unsupported archive-wide claims, but a single overstated limitation can suppress an otherwise sound experiment. Compare the retrieved sample, not the entire corpus, when stating whether evidence was found. The suite exercised the database, browser, MCP endpoint and provider receipts. The five calls are related variants of one question, so publication counts measure this workflow on this case rather than general model ability.

## Local comparison

With the gate, local gpt-oss:20b abstained on calls 1 and 3. It withheld calls 2, 4 and 5. The second draft used real, random and absent packet arms, but its limitation made an unsupported statement about archived measurements. The fourth audit had a provider or output failure. On call 5, the draft compared a Qwen-to-Llama fit against Qwen-to-Qwen and a directly trained Llama baseline. This changes the recipient and does not isolate donor signal from supervised fitting. The gate withheld it. The original local workflow had published a similarly confounded design on call 5; it had published three proposals across all five calls.

## Claude capacity diagnostic

A further five calls pinned Claude and increased the test synthesis limits from 6,144 input / 1,536 output to 12,000 / 4,096. Calls 1 and 4 failed response validation. Call 5 withheld the answer without a verified audit. Calls 2 and 3 published proposals. Call 2 compared the real packet with a scrambled control and a base recipient; the retention thresholds were proposed decision criteria. Call 3 was a false pass. It assumed the new recipient had the old baseline of 131/1,024 and called 180/1,024 retention of at least 55% of the original gain. Even under that assumption the fraction is (180 − 131) / (283 − 131) = 32.2%. The gate missed both problems. [Larger-budget Claude transcript](../investigation-capacity-anthropic.json)

The diagnostic's initial replay assertion expected abstentions in the experiment envelope. Call 5 returned the explicit generic gate-withheld envelope. The replay check now covers both, and the saved responses from all 20 comparison calls passed the response-contract checks. The database/browser regression run had 76 passes, 25 skips and no failures.
