# Working with a set of query results

Ask the results must show the model answer and its evidence assessment before the expandable source excerpts. Partial answers should identify the gap. Insufficient evidence must be a valid completed outcome even for a large selection. If synthesis is unavailable, label the extractive preview. Validate original passage IDs after batch reduction and open them when reviewing whether a claim follows from its evidence.


A researcher filters experiments by dataset, protocol, date, and run status. From the results they can check individual runs across pages or choose **Select all matching results**, see what is selected, and choose **Summarize** or **Ask about selection**. For example, they might ask “How many improved over baseline?”, then “What do the failures have in common?” Both answers use the same selected experiments until the researcher changes the selection.

| User requirement | Acceptance condition |
|---|---|
| Control the selection | Show separate actions for selecting the current page and every match across pages. Show the selected count and allow individual exclusions, clear selection, and inspection of members. For ranked searches with a retrieval limit, label the returned set and its cutoff. |
| Get a useful synthesis | A one-click summary describes the principal findings, disagreements, outliers, and evidence gaps where relevant. Users can open a citation at its exact source passage or metric sample and return to their selection. |
| Ask follow-up questions | Keep the question thread alongside the selected records. Resolve references such as “those failures” within the thread and show which subset each answer used. A changed selection starts a new context; earlier answers retain their original scope. |
| Understand coverage | Show how many authorized records were selected, examined, and usable for the question. Explain missing baselines, incompatible metrics, retrieval limits, and partial processing. Never present a sample as a whole-set conclusion. |
| Retain control of disclosure | Apply current access and model-destination permissions on every turn. If inference is unavailable, preserve the selection and expose the available records and exact calculations. |

See the [execution contract](query-execution.md#selected-result-sets) and [implementation stage](implementation-plan.md#3e-summarize-and-question-selected-results).
