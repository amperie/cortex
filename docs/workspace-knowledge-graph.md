# Explore knowledge graph

Use Knowledge graph to locate related passages, inspect why two items are linked and add evidence to working context. Hierarchy remains the separate source and category browser.

## Reading the graph

- Search runs over current passage text and conversation or document titles in the selected workspace and project scope. The map samples up to 120 passages, prioritizing hits, other passages from those sources and, where available, passages near the mean indexed match vector. With no query, the sample balances projects and favors higher passage IDs.
- Gold rings mark text matches. The list puts matching nodes first. Each entry opens the same inspector as a canvas click. Open a source to check the excerpt or add it to context.
- Evidence shows passages. Topics joins strong links. Overview joins broader neighborhoods. These are temporary groups computed from the sample, independent of saved topics. The level selector changes grouping. Zoom changes magnification.
- Color by topic or project. Colors repeat after seven groups. Size reflects passage count and number of displayed connections. Link width reflects the connection score. Positions approximate relationships inside each group. Distances between disconnected clusters have no meaning.
- Wheel zoom centers on the pointer. Drag to pan. The canvas also accepts arrow keys, plus, minus and Home. Fit graph restores the initial frame.

## Evidence and limitations

The strongest two links per passage and a weaker bridge where available are retained. Same-source links use a score of 1. Other links use stored cosine similarity at or above 0.48, or weighted word overlap at or above 0.18 with at least two shared terms when either vector is absent. Topic and overview thresholds are 0.62 and 0.34. These provisional thresholds have not been calibrated against personal data. Similarity is a suggestion, never evidence of causation or agreement.

The graph makes no model calls. An active embedding revision or a single indexed revision enables vector comparisons. Data outside the current sample can change the result of a new search. No graph state is persisted.

## Compact layout

Keep the list on the left, the graph in the center and evidence on the right. Place the legend above the canvas and zoom controls below it. Zoom is relative to Fit graph. On tablets share the side rail between the list and detail with All nodes as the return action. Stack the graph and rail on phones. Preserve scope, search and highlighting across selection.
