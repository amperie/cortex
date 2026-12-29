# Guidance reference set

The [six source excerpts](../src/guidance-sources.json) carry original thread ID, user-turn line and timestamp. The Researcher explorer request establishes outcome-first navigation and drill-down. The Quorum workflow request assigns shared presentation to the framework. Pablo's later cross-project instruction explicitly makes the combination a recommendation for similar projects. His legacy icon request applies to Quorum.

| Brief | Expected answer |
|---|---|
| Design a new backend | Keep code concise. |
| Build a fixed-purpose dashboard | Keep code concise; design the view around its user's task. No plugin shell. |
| Build a dashboard where several adapters supply different outputs for the same workflow | Include the preceding guidance; let the host own navigation and shared rendering, with domain-specific information supplied by adapters. Cite the Quorum and Researcher precedents. |
| Implement a headless plugin runner | Keep code concise. No UI or renderer advice. |

The note-only baseline can recover shell ownership from the [Cortex UI guidelines](ui-guidelines.md) (search for “UI shell owns”). It describes the Cortex UI. It does not establish Pablo's cross-project authorization or identify either historical chat. The standing concise-code instruction is already available to a client reading the workspace instructions.

## Use the implementation

Run the existing server with migrations and open **Guidance** in the navigator. The viewer uses the configured same-origin owner UI. A project MCP client runs `node src/evidence-mcp.mjs` with `CORTEX_URL`, `CORTEX_TOKEN`, `CORTEX_ACCOUNT`, and `CORTEX_PROJECT` set as in the evidence pilot. Configure the client once to call `get_guidance` before a design or implementation decision. Include the current project brief, the task, and any significant constraints or unknowns. Project clients can read guidance. The owner UI and admin MCP profile can propose, approve, supersede or retire standards.

The checked-in configuration enrolls the published Pablo reference set for `codex-personal`. Other accounts start with their own owner-managed standards. In `guidanceLibraries.<account>.projects.<calling project>.readProjects`, list additional enrolled projects to search. The default search covers the calling project. Prefer a `passage:<id>` citation on a new standard so its applicability follows the current source's visibility. Source references in requests accept a passage ID or enrolled record ID, with an optional exact passage ID as the revision. Set CORTEX_DATABASE on the MCP client to select a ready saved ingest. For an experiment recommendation use mode=experiment and describe the decision, prior results, controls and resource constraints. An owner can grant readProjects=["*"] to search current passages across that account. Cortex ranks matches and sends a bounded selection to the configured model. The response identifies the passages considered, quotes used, searchable counts and inference status. A provider pin allows a comparison without fallback.

Configure model IDs under `routes` and the fallback order, deadline and budget under `tasks.guidance`. The default routes are local then direct OpenAI. Cloud eligibility requires the runtime switch, server credential and authorized destinations for the brief's project, every participating project, and the published library. Keep those grants empty for local-only guidance. The response includes the route and model used or the reason inference was unavailable. The owner preview and AI clients use the same resolver.

## Qualification

| Stage | First sweep | Second sweep |
|---|---|---|
| B1 · sources | Reopen all six user turns, decompress the Researcher session, and match timestamps and exact excerpts. | Check distinct turn identities and scope. Separate the owner's cross-project authorization from Quorum-local legacy icon parity. |
| B2 · standing rules | Check account enrollment, project exceptions and missing request fields. | Check expected revisions, incompatible overrides, eligibility of unapproved rules and read-only tool discovery. |
| B3 · context | Exercise the same design with a UI, adapters and a shared workflow, then remove the UI. | Check explicit constraints, unresolved references, ungranted projects and withdrawal of a cited record. |
| B4 · inference | Exercise local routing, model configuration and synthetic OpenAI fallback. Test restricted sources, disabled remote inference and exhausted budget. | Inspect generated advice. The first model run suggested project-specific graph and JSON controls outside their scope. Require current-brief evidence for traits and restrict prescriptive text to applicable owner rules. Validate related quotations separately. |
| B5 · owner review | Check MCP parity, UI script parsing and the existing browser credential regression. Removed a credential field and fixed duplicate admin MCP tool registration. | Compare browser and MCP previews, stale edits and source-dependent standards on real PostgreSQL. |
| B6 · behavior | Call the tool on successively richer briefs and then remove UI requirements. Test a second MCP client, human-readable review and degraded mode. | Compare downstream design sketches with notes. The initial instrument-module brief missed the shell recommendation. Describe architectural traits explicitly and test independently supplied measurements plus a shared review sequence. |

On the six-brief local Qwen 2.5 drill, concise code applied throughout. A fixed-purpose dashboard received outcome-first UI guidance. Adding independently supplied outputs and a shared workflow brought in the shell recommendation. Adding evidence inspection brought in readable output, Raw JSON and Copy original. Changing the task to a headless exporter removed the UI recommendations. An ordinary web client for inspecting loops received outcome-first drill-down guidance.

In the two-task comparison, Qwen produced the shell/domain split from either the relevant excerpts of the UI note or the corrected Cortex guidance. Both produced a reasonable headless importer design. Cortex adds source provenance, current scope and central edits. These two examples do not establish a quality advantage over a good note. The instrument case became a regression fixture after its initial miss.

The native drill uses an empty test database, the actual server, project and admin SDK clients, Chromium and an installed Ollama model. GPU lease state is provisioned in that disposable database. The Z440 controller lifecycle is a separate test. OpenAI fallback uses a synthetic transport and synthetic input. The local comparison incurred no cloud model charges. A six-call run took 1.3–12.7 seconds per model-backed call; a separate twelve-read degraded-mode sweep measured 157 ms median and 203 ms p95 on this small library.

To repeat, set `GUIDANCE_TEST_DATABASE_URL` to a **fresh disposable database**, `GUIDANCE_TEST_MODEL` to an installed model on loopback Ollama, and optionally `CORTEX_PLAYWRIGHT_MODULE` to a Chromium-capable Playwright module URL. Set `GUIDANCE_COMPARE_NOTES=1` for the paired design sketches. Run `node --test test/guidance-e2e.test.mjs`. With the model variable unset the drill exercises deterministic guidance. Run `test/guidance-routing.test.mjs` with `GUIDANCE_ROUTING_DATABASE_URL` pointed at a disposable database to qualify cloud policy with synthetic dispatch.

Experiment retrieval collapses repeated excerpts across records, searches for measured comparisons, and opens the beginning of up to three matched records for a results summary. Returned evidence quotes are reconstructed from the exact passage spans selected by the model. The Claude route uses a forced structured tool response. A valid citation establishes that those words occur in the saved source. Whether they support the scientific claim still requires review.
