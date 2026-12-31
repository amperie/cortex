# Personal knowledge classification evaluation

- [ ] **KC-01 · Measure passage classification on Pablo's actual Cortex data.** Pending. Complete before treating inferred knowledge labels as dependable filters. Search ranking tests cannot answer this question.

**Decision to make.** For each knowledge type, can Pablo reliably narrow results to that type? Report how often a returned passage belongs and how much relevant material disappears. Report unsupported types separately. The mockup's labels are fictional.

## Run protocol

1. Freeze a read-only snapshot of the authorized personal corpus. Record the cutoff, selected workspaces, revision, accessible inventory by source type and project, active models, prompts, rules and grouping versions. Keep the private manifest, excerpts, IDs and annotations outside Git. Use existing predictions without changing ingestion or sending personal text to new services.
2. Inventory what actually produced each label. Trace selected passages through [rules](../src/ingestion/research.mjs), [artifact extraction](../src/ingestion/artifact-knowledge.mjs) and [model groups and fallback](../src/ingestion/durable-groups.mjs). Document the mapping to UI labels before scoring. A retained chat, topic membership or experiment source does not establish a knowledge label. Match a group only to its cited span and revision. Track missing links and failed processing separately.
3. Draw a seeded random sample of distinct current passages independently of predicted labels, starting with 300 or the full population if smaller. Include unlabeled material. Check coverage across conversations, documents, repository files, experiments, attachments and web captures, recent and older projects. Supplement sparse strata and rare positive predictions separately. Never pool targeted challenge cases into the random estimate. Report missing sources and sample sizes. This measures indexed material only. Audit skipped originals separately to measure ingestion loss.
4. Hide predictions and retrieval rank. Give reviewers the target span, speaker, date and necessary surrounding context. Mark every supported label, none, or ambiguous, with a reason. Have Pablo adjudicate disputed intent, particularly approvals. Double-review a subset independently and report disagreement. Freeze judgments before revealing predictions. Keep an untouched holdout grouped by original conversation or document for testing later revisions.
5. Evaluate the deployed output and each available route on comparable cases. Score inferred labels before human correction. Report explicit tags and human confirmations separately to avoid using the reference answer as a prediction. Test whether the actual UI filter returns exactly the intended authorized spans, including multi-label matches and the unclassified bucket.

## Annotation guide

| Label | Evidence in the target passage |
| --- | --- |
| Decision | A choice was made or approved. A recommendation, question or rejected option alone is insufficient. |
| Finding | An observed result, including a negative result. Predictions and intended outcomes do not qualify. |
| Method | A procedure with enough detail to identify the approach. Mark proposed versus used separately. |
| Idea | A candidate approach or opportunity for future work. |
| Hypothesis | A testable expectation or explanation. |
| Lesson learned | Experience tied to a consequence or recommendation. |
| Requirement | A stated obligation or constraint, with the authority or speaker retained. |
| Open question | An unresolved issue at the passage date. Record later resolution separately. |

Challenge cases should include assistant suggestions versus user approvals, quoted decisions later reversed, experiments discussed in chats, design documents containing methods and decisions, hypothetical results, and implicit choices without keywords. Flag stale decisions separately from historically correct labels.

## Completion evidence

- [ ] Produce a private audit table with source revision and span, reference labels, predicted labels, route, processing status, disagreement and adjudication.
- [ ] For each label report TP, FP, FN, precision (TP / predicted positives), recall (TP / reference positives), F1, support and 95% intervals accounting for clustering by original. Mark zero denominators as unavailable. Report ambiguous cases, unclassified share, processing coverage and the share of unlabeled passages containing missed knowledge. Break down by source, project and route where supported.
- [ ] Include a decision-specific false-positive review, common misses and examples of searches that would hide useful results. Compare unrestricted, source-only and combined filters against the same frozen evidence.
- [ ] Publish only aggregate results and redacted examples. Recommend **filter**, **suggestion only**, **unsupported** or **insufficient evidence** per label. Agree on acceptable false approvals and misses before inspecting scores. Without agreed criteria or adequate evidence keep inferred labels advisory. Record follow-up fixes and rerun on the holdout.
