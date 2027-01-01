# Reading matching discussions

Search, Ask source excerpts, Explore (Relevant, Library and Timeline) and Projects share discussion cards. Browse by content and Hierarchy keep their exchange counts and offer View discussion from an indexed exchange. In the graph toolbar, **Active project** sets the working context and access policy. **Graph projects** lets you check several source projects and apply them to one graph. Knowledge graph uses these same reconstructed sections as its lowest chat nodes. Open a section to read the transcript and its exact citations. The graph samples at most 120 passages before grouping, so one sampled passage can represent a larger discussion. Topic references, individual citations and comparisons keep their exact source links.

- Read the opening question, a reply excerpt and, when available, a later response. These are extracts from the transcript. No model writes the preview.
- Open the discussion for chronological messages. Matched turns are highlighted. Open full chat shows the permitted user and assistant history around the match. Exact passage links preserve individual citations.
- Selecting or pinning matches uses the retrieved passages only. Reading adjacent messages does not add them to model input. Existing restrictions on model destinations still apply.

## Query contract

The workspace calls POST /api/evidence/discussions with account, calling project and up to 200 current chat passage IDs per preview request. Segment and chat requests also carry the returned revision. The server checks current source access and filing permissions and recomputes the grouping before returning text. A changed segment requires a fresh search. There is no new persisted data or backfill.

The existing exchange membership function resolves user turns and replies. Grouping walks exchanges in order. Shared terms or short follow-up prompts can continue a discussion. Project changes, unavailable exchanges, incompatible parent links, explicit topic changes, a gap over six hours or five exchanges end a segment. These heuristics can split a continuous discussion or join adjacent ones. The short follow-up rules target English. Full chat provides a way to check the boundary.

## Verification

Run test/discussions.test.mjs and test/classified-evidence.test.mjs with the Node test runner and disposable PostgreSQL. The discussions journey in test/workspace_browser.py checks grouping, neighboring exchanges, separate topics, context pinning, selection, the four tabs and stale revisions at desktop and phone widths. See the test header for dependencies.
