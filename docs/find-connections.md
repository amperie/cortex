# Find Connections

Find Connections accepts a decision brief and an optional source passage from a paper, conversation or run. Using the caller's permitted account corpus, generate three short search queries for the task, underlying mechanism and competing explanation. Search each, merge distinct records, then read cited passages. Return up to three connections. For each show the source observation with an exact quotation, the transferable idea, the limit of the analogy and a concrete next action. Return an empty list when no connection survives review. Never present similarity as an observed causal relationship.

1. Implement bounded discovery and evidence validation. Sweep normal retrieval, then duplicates, malformed citations and abstention.
2. Share the workflow across MCP and the UI. Add explicit save and dismiss with owner rationale and source handles. Sweep the public entry points, then permissions, stale sources and persistence.
3. Compare ordinary search and connections against the same held-out historical corpus. Check returned source evidence and decision usefulness separately. Keep exact briefs and results.

Frozen evaluation briefs, chosen before running either method:

| Project | Decision brief |
|---|---|
| NURESA | How should we test whether the gain in a frozen recipient comes from information carried by the donor rather than from learning the mapping? |
| Quorum | Which parts of the workflow screen should the host own when extensions define their own stages and display different results? |
| Researcher | How should an operator inspect what happened during one iteration of a long-running job without losing the context of the overall run? |

The NURESA decision comes from the packet-transfer experiment briefs. The Quorum and Researcher decisions come from the December 24 and December 16 requests in the guidance reference set. Use source material predating all three briefs, exclude the decision threads, and provide no target source names, expected matches or later discussion to either method.

The UI and MCP share the discovery workflow. A caller may anchor a brief to a passage or a versioned native record. Open the source to inspect the evidence, save a connection with a rationale, or dismiss it. A saved rationale is retrievable across permitted projects. Reads recheck access and source currency. Unreviewed candidates expire after the configured retention period. The literal brief accompanies the three generated search angles.

See the [comparison on the largest ingest and historical holdout](connection-evaluation.md) for exact calls, evidence and limitations.
