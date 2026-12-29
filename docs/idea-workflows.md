# Preserving and developing ideas in Cortex

Explore already persists discovered topics and their links to documents and knowledge groups for the selected ingest. Use those links to inspect evidence for an idea. Topic discovery records membership. A curated idea, its review and any decision to act on it remain separate parts of the workflow below.


Discussion draft. The proposed milestone is to recover an unfinished idea, develop it using material from elsewhere in the bank, and resume the work later. The existing capture, evidence and selected-result contracts still apply.

For cross-project inspiration, start from a question or source using the proposed [library discovery contract](memory-system-technical-architecture.md#shared-read-and-review-operations). A suggested analogy can be saved with its evidence and limitations. The owner can subsequently develop it into an idea. Promotion into agent guidance is a separate owner decision with explicit scope.

## Product requirements

| Capability | Acceptance condition |
|---|---|
| Preserve enrolled material | Disable inference, import a supported chat and file, and reopen their captured contents. Report skipped, missing or unavailable material. Reindexing does not change their addresses. Restore the archive and authored work together on a clean instance. |
| Find something half remembered | Starting without a provider or project name, find a known idea by paraphrase and independently by browsing. Show whether the match is in an original, a suggested group or saved work. Allow a search of authorized originals even when extraction missed the idea. |
| Navigate across sources | From one idea, open the exact chat turn, document passage or structured record behind it and return to the same place. A domain, project, topic or recent activity can each lead to the same idea. An idea may belong to multiple projects or none. |
| Capture an idea immediately | Save a thought in one's own words with zero sources, or highlight a single passage and add a note. Both get a stable address. Distinguish the user's wording from quoted evidence and generated suggestions. |
| Develop and combine ideas | Select any two ideas or passages, ask a follow-up and save a synthesis. Record the exact input revisions. Show what came from each input and what the author added. Allow separate branches, disagreement and later revision. |
| Resume and inspect history | Reopen a saved idea in a fresh session. Show its current wording, previous revisions, cited evidence, predecessors and later work that used it. Editing an input flags affected downstream work for review. Historical citations still resolve to the referenced version where authorized. |
| Control chat scope | Support whole-bank discovery and questions about a pinned selection. Show the scope, retrieval limits and evidence used. Follow-ups keep their selection. A generated suggestion becomes authored work through an explicit save. |
| Respect access and withdrawal | Apply current permissions to browse, chat, citations and saved derivatives. Test removing a source after synthesis, including cached excerpts and model context. Show an unavailable reference where permitted. Keep independently authored content under its own access policy. |
| Serve multiple consumers | The browser and an authorized assistant can resolve the same idea ID, inspect the same revision and follow the same evidence links through shared operations. |

## Proposed design

Keep the existing archive, passage search, structured evidence adapters and selection chat. Add a small authored layer in the existing PostgreSQL database. Start with stable idea IDs, immutable authored revisions, versioned references to inputs, and many-to-many project or domain membership. Record whether a reference means “derived from,” “supported by” or “challenged by.” Similarity can suggest a connection. Confirmation and evidence determine how it is presented.

Offer Save idea from an original passage, selection, answer or blank editor. Put saved ideas in the navigator and let them enter the same selection as source passages. On an idea page show the working text, evidence, revision history and work derived from it. Treat source hierarchy, curated domains and inferred topics as complementary ways into the bank. A new idea with one mention must be reachable before a model discovers a topic.

Default to preserving authorized enrolled originals before knowledge filtering. Keep selective capture available as an explicit retention choice and show its effect on recoverability. Use maintenance to suggest duplicates, stale claims and related work. Preserve user edits and make accepted consolidation reversible.

## First milestone

Use a real abandoned idea from one chat, a relevant file from a different project and a later contradictory observation. Record the expected evidence and relationship in advance. Have the owner recover the idea without remembering its source, combine the inputs, save an alternative interpretation and reopen both versions in a fresh session. Replay the imports and rebuild the indexes. Verify stable IDs, exact evidence, unchanged authored text and visible disagreement. Repeat once with an uncategorized single-source idea.

Record success, time to find the idea, wrong turns, citation errors and whether the saved synthesis explains its ancestry without rereading the original chats. Compare against today's navigator on the same tasks before investing in a broader graph or another extraction pipeline.
