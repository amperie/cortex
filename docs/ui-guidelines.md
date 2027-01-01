# Cortex UI guidelines and engineering standard

In Ask the results, put the answer and evidence assessment first. Identify the model route and group the supporting passages under Source excerpts. Keep exact passage links available for each cited claim. In Explore, topic members should open their document or knowledge group and offer a return path within the same selected database.


**Status:** Required design and implementation guidance for the Cortex web UI and planned additions.
**Scope:** Existing browser interface, future research and knowledge workspace, source/connector extensions, evidence presentation, and administration. The capture browser extension is a separate small task-oriented surface; it should share relevant design principles without becoming a second workspace.  
**Audience:** Autonomous coding agents, UI/UX designers, reviewers, and maintainers.

This is a design and engineering contract, not a claim that the future UI or every backend capability already exists. Read this alongside [technical architecture](memory-system-technical-architecture.md), [staged implementation plan](implementation-plan.md), [query execution](query-execution.md), [result-set requirements](result-set-requirements.md), [deployment and usage](README.md), and [evidence pilot](nuresa-evidence-pilot.md). Those documents define actual source integrity, access controls, query semantics, and availability. This document adds UX, component ownership, design review, and verification requirements; do not override a security or scientific invariant to simplify rendering. Resolve material conflicts explicitly before implementation.

The words **MUST**, **MUST NOT**, **SHOULD**, and **MAY** express mandatory requirements, prohibitions, defaults with justified exceptions, and optional choices. A blocked test or unauthorized design decision is not a passing gate. Record deviations with justification and approval, not a silent exception.

## 1. What the UI exists to do

Cortex should be a trustworthy memory and research workspace, not a browser for the storage system. A human should be able to start with a question, understand the answer, trace it to the original source, and continue an investigation without understanding SQL, Mongo, vector indexes, MCP, model-routing infrastructure, or ingestion internals.

**Design around user questions and jobs, not the backend data model.** Keep one primary purpose per view. Meaningful information and actions lead; underlying data, supporting evidence, and infrastructure diagnostics are progressively disclosed. A UI with every field visible is not a successful UI.

Examples of actual Cortex tasks (verify implementation status and refine during discovery):

| User job | First useful answer or action | Supporting evidence | Technical detail on demand |
|---|---|---|---|
| Find a previous idea, conversation, or decision | Recognizable result and matching excerpt in the correct project and time scope | Original message/turn, surrounding context, date, source | Native IDs, retrieval channels, ranking details |
| Ask what is known about a project | Concise current result or decision, confidence/limits, next open questions | Versioned project state and cited sources | Query plan, source receipts, raw records |
| Investigate whether a result was replicated | Supported, contradicted, unresolved, or partial conclusion; criteria and coverage | Original protocol, candidate runs, matched controls, distinct donors/splits where relevant, exact metrics | Native run metadata and logs, manifests, execution trace |
| Compare selected runs | Valid comparisons, eligible denominator and exclusions | Exact source metrics, units, direction, baseline, conditions | Artifact bytes and raw measurement records |
| Understand a relationship between records | Plain-language link, direction, source basis, verified vs suggested | Paired passages or deterministic check | Relationship ID, versions, retrieval method |
| See whether memory is up to date | Which authorized sources are loaded, stale, incomplete or unavailable; useful recovery action | Coverage interval, last verified receipt, per-source status | Cursor, task/job state, retry details |
| Review maintenance | Scoped pending queue, action, affected records, Approve and Deny per proposal | Effect on Explore, rationale, cited evidence and revisions | Decision status, reversal and stale revisions |
| Review low-value entries | Candidate reason, record scope, evidence, keep/delete choices | Surrounding context, affected findings and originals | Exclusion markers and purge receipts |
| Change ingestion/enrollment policy | Exact policy, affected scope, consequences and confirmation | Source inventory, permissions, current settings | Configuration and operational logs |
| Export project context | Snapshot version and contents, authorized export action | Findings, decisions, uncertainties, source links | Manifest, generated files and hashes |

The entries are task examples, not commitments to ship all features at once. Never invent data or capabilities to populate a mock or dashboard. Identify what exists, what is partial, and what is planned. Keep native source systems authoritative. Cortex is not a replacement editor for MLflow, Mongo, GitHub, chat providers, Researcher, Quorum, or NURESA.

## 2. UX discovery and approval before coding

For every important feature or view create a task-to-evidence map:

- User/persona, level of expertise, entry point, context, frequency, primary job/question, success criterion.
- Which authoritative data establishes the answer; required scope, cutoff, comparisons, uncertainty, missingness, and actions.
- Primary content/action; supporting information; optional source evidence; advanced diagnostics. Explicitly say what not to show.
- Normal path, alternate path, expected empty/partial/stale/error/unauthorized states, recovery, accessibility and mobile behavior.
- Existing components and patterns reused; new capability, if any, and ownership.
- Independent acceptance oracle, representative fixture, test IDs, usability tasks and initial interaction/performance budget.

Before a consequential redesign: examine the current running UI and source/API contracts; inventory current workflows and known bugs; propose at least two materially different IA/layout options when useful; state the tradeoffs; create low-fidelity annotated wireframes (desktop and narrow width), user flows and representative data; assess against the task map; obtain design approval from the designated product/design authority or explicitly delegated independent review. A coding agent cannot approve its own design. Approval is of information architecture and task behavior, not merely a visually appealing mockup. Do not start a large implementation until consequential scope and design decisions are resolved.

Design decision record:

- Task IDs and priority; current friction, evidence, constraints.
- Alternatives and chosen architecture; reasons other alternatives were rejected.
- Wireframes and screen hierarchy, visible scope/status and actions.
- State matrix, data contract and evidence mapping.
- Component ownership and reuse decision.
- Permissions, accessibility, performance, migration, compatibility, risks.
- Approval status, reviewer, revision, acceptance criteria and changes requiring reapproval.

Maintain a short project-specific UX profile (suggested `docs/ux/project-profile.md`) with actual supported browsers/viewports, test commands, UI/component paths, source contracts, fixture definitions, performance budgets, approval authority and release policy. Do not copy placeholders as factual settings.

## 3. Information architecture and progressive disclosure

### 3.1 Research workflows and working context

Use **Search · Ask · Explore · Projects · Ideas** as the primary navigation, with **Ingest · Admin** grouped separately. Start in Search with recent questions and shortcuts to resume work. Revisit a dedicated Home only if a distinct job emerges. The [interactive research prototype](ui-reference/research.html) illustrates the proposed flow using fixed examples. It is a design reference, not a claim of backend support.

| Starting intent | Workspace | Successful outcome |
| --- | --- | --- |
| I remember seeing something | Search | Find the original by meaning or exact wording, verify it in context and select it for reuse. |
| I want to understand something | Ask | Read a qualified answer, verify claims and follow up or investigate further. |
| I want to discover what I have | Explore | Browse without a query, inspect a relationship and follow it to its sources. |
| I need to resume a body of work | Projects | Recover decisions and unresolved questions and prepare the next task. |
| I want to develop a thought | Ideas | Capture, connect, revise and decide what to pursue with a traceable history. |

**Search.** Combine natural language and exact text with project, source type, knowledge type, topic and event-date filters. Show matching excerpts, source identity, dates and surrounding material. Preserve the query, filters, selection and place on return. Support individual selection and a frozen all-matches selection with count and exclusions. Offer Ask about selection, Find connections, Save selection and Add to context. Show what is included before using a large set.

**Source type — where did this come from?** Use the original record's ingestion metadata. Offer Conversation, Document, Repository file, Experiment, Attachment and Web page where available. Keep provider and project separate. Preserve unknown origins instead of inferring them from prose. A conversation discussing an experiment remains a conversation.

**Knowledge type — what does this passage tell me?** Offer Decision, Finding, Idea, Method, Hypothesis, Lesson learned, Requirement and Open question as assisted discovery labels. Surface only available labels. One passage may have several. Show the basis of each label beside it and in the inspector. Explicit means a source field or authored tag, Inferred means a rule or model suggested it, and Confirmed means a person reviewed this passage revision. An inferred decision is not proof of approval. Keep corrections separate from original evidence and recheck them when the source changes.

Default both filters to All. Combine the dimensions with AND on the same passage. Show Unclassified for passages without labels, including those awaiting classification, and keep them in unrestricted and source-only searches. Distinguish processing failures from reviewed negatives in details. Clear either filter independently without changing query, scope or working context. Show how to broaden an empty result. Keep these semantics across search, discovery and saved selections. See the [personal classification evaluation task](knowledge-classification-evaluation.md) before relying on inferred labels for coverage.

**Ask.** Keep recent, saved and unfinished threads beside the conversation. Answer retrieves and synthesizes. Investigate performs dependent checks and presents progress, supporting and conflicting evidence, gaps, stopping reason and resume action. Let a user deepen an answer without retyping the question. Keep scope and context revision with each turn. Follow-ups on selected results retain that frozen set unless the user explicitly changes it. Show exact cited excerpts in the shared inspector.

Start Ask with a [visible question field](ui-reference/ask.png), scope or selected evidence, mode and submit button. Keep the composer available for follow-ups. Never imply that a new question has already been evaluated. Identify each response as AI synthesis, deterministic check or quoted material. For AI answers show model route, evidence assessment, limitations and claim-level citations. If synthesis is unavailable, say so and show only actual available evidence. The [scripted example](ui-reference/ask-example.png) illustrates citation navigation without invoking a model.

**Explore.** Offer Topics, Library, Timeline and Connections over the same material. Support hierarchy browsing, original records, event chronology and an accessible relationship list with optional focused graph. Keep the selected object across views where possible. With a task set, offer Relevant to my work, including similar implementations, prior failures, reusable approaches, related ideas and possible analogies. Explain why each match matters, what happened, what differs, and show the evidence. Distinguish verified links from suggestions. Make connection discovery available from any selected material.

**Three-level traversal in Explore.** Offer a Hierarchy view with a graph and equivalent list. Show immediate parents above the selected node and direct children below. Three levels describe the visible window, not the maximum depth. Recenter on activation, update the path and inspector, and keep Back, breadcrumbs and keyboard navigation available. At a root or leaf omit the missing level. For multiple parents preserve the route taken and expose alternative parents. Page dense sibling groups with counts. Keep the same focus when switching representations. On narrow screens prefer the list with the graph available on request.

Use [structural relationships](../src/web/graph-hierarchy.mjs) for parentage. Label the relationship when it is not obvious. Similarity, shared sources and suggestions belong in Connections, never as invented ancestors. Show supporting records for the focus, allow Add to context without traversing, respect access and scope, and distinguish an empty branch from a loading failure. Test deep navigation, multiple parents, cycles, leaf-to-source return and restoring the previous focus.

**Explore design references.** Use the full workspace for the selected task. Keep the context bar, scope and subnavigation visible. Open source excerpts on demand and return to the same view. The [offline prototype](ui-reference/research.html#explore) uses fictional records and fixed suggestions for the ingestion example. Changing the task does not generate new suggestions.

| View | User question | Interaction |
| --- | --- | --- |
| [Relevant](ui-reference/explore-relevant.png) | What can I reuse here? | Compare prior approaches, limitations and source links beside the working task. |
| [Topics](ui-reference/explore-topics.png) | Which projects touch this subject? | Choose a theme by excerpt count, then browse its material grouped by project. Counts can overlap. |
| [Library](ui-reference/explore-library.png) | Where is the original? | Filter the inventory by project, sort by source date and inspect the record. |
| [Timeline](ui-reference/explore-timeline.png) | What happened before and after this? | Trace dated events in either direction and open the source at each step. |
| [Connections](ui-reference/explore-connections.png) | Does the proposed relationship hold up? | Compare passages side by side, inspect the proposed link and add either or both originals to context. |
| [Hierarchy](ui-reference/explore-hierarchy.png) | Where does this fit? | Traverse a three-level window, switch to a list and inspect material under the focused branch. |

**Projects.** Show current state and freshness, decisions with rationale, open questions, changes since last visit, source material and related projects. Let users set the project as context, narrow to an area or task and prepare an inspectable context package for a coding agent. Include relevant prior implementations, constraints, guidance, preferences, mistakes and original references. Preview and edit before export or handoff. No automatic transmission.

**Ideas.** Allow immediate capture without a project or source. Link highlighted passages, add personal notes, combine ideas and search for supporting and contradictory material. Preserve original wording, input revisions, later edits and the distinction between authored and generated content. Surface new evidence since last review. Track unfinished, developing, pursued, deferred and abandoned ideas with decision rationale. Saving an idea does not promote it to agent guidance.

Compare the [search view](ui-reference/search.png), [expanded context editor](ui-reference/context.png) and [three-level traversal](ui-reference/hierarchy.png). The fictional scheduling scenario demonstrates interaction only. The prototype uses literal example search, a small hand-authored tree, a fixed Ask example and temporary in-page state. Named context storage, live retrieval, agent handoff and full idea history remain design requirements.

#### Working context is independent of search scope

Keep a compact, expandable bar across all five workspaces. Show the current project or task, included count, edit affordance and a separate search scope control. A user may start with only a task description. Accept projects, GitHub repositories or files, conversations, passages, documents, experiments, topics, saved ideas and frozen result sets. Support project, area and task specificity.

- **Add to context** belongs beside each reusable result, excerpt, answer, finding, comparison, connection, project, idea and information box. Name the exact unit being added. A passage adds that passage, not its parent repository. A generated finding retains its label and citations. Provide a bulk action for selected items. Deduplicate by source, revision and range. Reflect inclusion at every occurrence. Announce additions without moving the reader.
- **Expand** in place to view full contents, provenance, revision, inclusion status and personal notes. Edit the project, area and task, annotate or remove items, and clear the context. Apply changes explicitly or discard with Cancel or Escape. Return focus to the initiating control. Editing context never edits a source. Save named contexts and reopen or duplicate them. Explain size limits and omissions before use.
- **Search in** defaults to all authorized memory. Allow current project, other projects, explicit projects or topics, selected evidence and exclusions. Adding context guides relevance and interpretation without changing eligibility. Show whether a cited source came from supplied context or retrieved results. Never count a context-only item as an independent match. A scope with no matches must stay empty until explicitly broadened.
- **Continuity.** Preserve active context across research tabs. A new context affects future requests. Keep previous answers tied to their original inputs. Recheck permissions and source revisions before reuse. Flag stale, unavailable or withdrawn material without leaking restricted content. Keep sensitive text out of URLs. Ingest and Admin do not inherit research filters or authorization from context.

**Acceptance journey.** Set Cortex as the project and overlapping scheduled jobs as the task. Search other projects for previous solutions. Inspect a result, add the passage twice from different surfaces and verify one entry. Edit its note, cancel a removal, then ask about the relevant differences. Follow a suggested connection, save an idea with evidence and return to the original search. Verify that project exclusions, selection and scroll survive. Repeat with no matches, withdrawn evidence, keyboard only and narrow screens.

### 3.2 Supporting capabilities and operational navigation

Provide these capabilities within the workspaces above and the two operational tabs:

- **Search / Ask / Investigate:** one coherent entry with explicit intent/mode and authorized project/time scope. Search returns ranked evidence; Ask synthesizes; Investigate performs bounded dependent checks. Do not imply these are identical.
- **Explore:** search results, projects, records, focused relationships and evidence; same source inspector for result excerpts and answer citations; optional graph with equivalent list.
- **Project overview:** current state revision, changes, findings/decisions, open questions, coverage/freshness, authorized export. Use a compact task-led hierarchy, not a wall of widgets.
- **Selected results / saved investigations:** keep query results and selected evidence visible beside a thread when useful; follow-up context remains bound to a frozen selection.
- **Ingest:** choose live sources, run and monitor a manual import, configure workstation agents and save the selection as the workspace schedule.
- **Admin:** inspect component health, models and GPUs, recent agents, scheduled runs and source connections. Keep administrative controls permission-scoped.

See the [Ingest and Admin workflow specification](operations-workflows.md) and [interactive design proposal](ui-reference/operations.html). The operational tabs share a single saved schedule per workspace. The research navigation in the earlier investigation mockup remains provisional.

Treat these as candidate destinations or contextual subviews; combine or remove them if user tasks do not justify separate navigation. Avoid a new tab per database table, source provider, experiment profile or API endpoint. Use plain-language labels. Make entry and return paths obvious. Keep project/account/record/time scope and knowledge cutoff visible where they change the meaning of a result. Use stable deep links to authorized records and exact evidence; normal Back/Forward/reload restores valid filters, selection and scroll where appropriate without leaking protected content into URLs or caches. Distinguish event date, ingestion date, last source verification and knowledge-as-of cutoff.

Disclosure levels:

1. **Answer / action:** the question, main result or state, scope, meaningful qualification, and next useful action. Never hide essential uncertainty, denominator or missing coverage.
2. **Supporting context:** relevant controls/baselines, findings, comparisons, related records, compact explanation and useful filters.
3. **Evidence:** exact cited source passage, page, metric sample, manifest, source version and context; open a detail panel or appropriate route. Preserve position in the calling task.
4. **Diagnostics:** native IDs, raw JSON, model requests/traces, ingestion state, exact original artifacts and technical records. Bounded paging/download; authorized only; never the normal answer.

Do not confuse progressive disclosure with hiding primary features behind ambiguous icons. Put a frequently needed action where it is naturally expected. Group contextual actions and avoid excessive nested cards, tabs, duplicated headings, decorative badges, giant filter toolbars, and equal visual weight for everything. Reveal advanced controls as needed; keep active filters and clearing/reset visible. Tables are valid when users compare or manage records; not every number needs a KPI card or chart.

### Core interaction semantics specific to Cortex

- **Search vs synthesis:** search matches do not prove a claim. Separate source text, generated prose, authoritative structured values, suggested links, sourced assertions, verified checks, user corrections, and unresolved claims. A cited retrieval hit is not automatically supporting evidence. Label material limitations and distinguish “no evidence found in this scope” from “did not happen.”
- **Selection:** explicitly distinguish current page, all authorized exact matches at execution cutoff, and a bounded ranked hit set. Show selection size, exclusions, query/cutoff and inspectable membership. Selecting all must not fetch every record body to the browser. Provide clear selection and exclusion actions. Summary and follow-up use immutable server-side selection ID/revision plus thread ID. A new match does not enter until refresh. Changing membership starts new context; old answers retain original scope. Do not recompute whole-set answers from displayed pages.
- **Coverage:** show selected/examined/eligible/usable denominators and distinct unavailable, excluded, unprocessed, incompatible and missing counts. State uncertainty/limits inline if consequential. Explain why records were excluded, not just a percentage. Partial/async results should be labeled and allow continuation or safe cancel where supported.
- **Evidence:** a claim citation and search excerpt resolve through the same viewer and authorized server path. Show exact source span or metric sample with surrounding context, original link/download if authorized, provenance and version; return to previous view without losing work. An original that is missing, expired, erased or unauthorized is not a broken link to conceal. Use permission-safe unavailable messages.
- **Relationships:** start with a focused record, expand one hop at a time, group by direction and readable predicate, page large neighborhoods, support collapse and list alternative with same actions. Always distinguish suggested semantic links, source assertions and independently checked links. Show source/result basis; a similarity score is not evidence of donor overlap, causal connection or confirmed relationship. Correct/dismiss suggestions via existing authoritative operations; preserve correction and conflict status on replay. Never present a huge mandatory graph as navigation.
- **Deletion vs deselection:** distinguish retaining archived history while disabling future import from deleting Cortex archive data and from altering provider originals. Follow the staged plan and existing API semantics. A destructive confirmation must identify exact authorized records, revisions, deletion units, effects on linked evidence and shared originals; revalidate at commit, never expand the batch automatically. Show per-record completed/pending/retry status. Source/provider originals are not deleted merely by archive cleanup. Return to same scoped list after completion.
- Never imply a running job finished, an index is complete, a GPU is available, or a model fallback was allowed unless verified by the service. A query trace is an authorized diagnostic, not the primary answer. Exact lookup and evidence reading should work during inference outage as specified by the backend.

## 4. Semantic presentation: meaning before data

Use source-backed read models instead of rendering raw source DTOs, arbitrary objects, database table columns, snake_case keys, or an LLM-generated dashboard. User-facing semantic definitions MUST be owned by the appropriate domain/connector or shared service; the framework cannot infer direction, unit, validity or comparable scope from a field name.

For every quantitative measure declare its stable namespaced ID, label, definition, type, unit, precision/format/divisor, direction or target where relevant, scope, observation/cutoff, source version, calculation version, valid aggregation and comparison protocol, baseline and uncertainty when applicable, status and reason, source evidence references. Display a comparison only where definition, units, scope, sample/condition, baseline and time are compatible. Separate absolute delta, relative change, percentage points, missingness and uncertainty. Do not infer causal effects or statistical significance from a single observed result. Avoid undefined division or fake zero. Do not present a rounded difference as a different fact.

For claims: distinguish observed measurement, reported source assertion, deterministic check, hypothesis, inference/suggestion, approved decision, superseded decision, unresolved question and generated synthesis. Carry author/source/time/evidence, what the statement establishes and what it does not. A previous generated summary is not independent evidence. A source can be correct but outdated; show revision and cutoff.

Standard states (choose applicable states by contract):

| State | Required UI behavior |
|---|---|
| Ready / recorded | Meaningful value or result with relevant context, provenance and evidence |
| Zero / false | Explicit valid measured zero or false, not an empty state |
| Pending / loading | Specific operation, stable layout and honest progress; no invented percentages |
| Partial | Valid subset plus coverage, remaining/failed checks and limitations |
| No matches | Scope and filters; recovery; not proof of absence outside that scope |
| Missing / unmeasured | Explicit reason; not zero or failure without evidence |
| Incompatible | Explain why comparison cannot be made, no misleading combined scale |
| Stale / offline | Last verified time and scoped stale meaning, safe retry; never substitute another scope's result |
| Error | Useful localized explanation, retry/recovery and authorized diagnostics |
| Denied / erased / unavailable | Do not leak existence, label, count, preview or original to unauthorized users |
| Historical | Version/cutoff and read-only policy as appropriate; no silent reinterpretation |

Choose the presentation according to the question:

- One metric with baseline and confidence: metric comparison, not multiple unlabeled cards.
- Distinct experimental conditions or controlled results: compact comparison table or labeled bar chart with comparable scale and scope.
- Trend over observations: line/series with units, domain-appropriate axis, gaps, exact record access.
- Distribution/outliers: distribution plot with sample size, scale, uncertainty and readable alternative.
- Two-dimensional measurements: matrix/heatmap with meaningful scale, legend, exact cell value and accessible table.
- Events/changes: timeline with chronological/causal distinction, time semantics and evidence.
- Relationships: focused graph or list, explicit direction and evidence basis.
- Narrative: concise finding, rationale, limitation, cited source; no decorative confidence score unless defined.
- Technical records: paginated table or authorized raw inspector/download, not the default entry.

No charts simply because a field is numeric. Do not use color alone, hide units, compare incompatible data, interpolate missing points, truncate meaningful axes misleadingly, or show unbounded giant plots. Support text/tabular equivalents for visualizations.

## 5. Shared component architecture: minimize duplicated UI

The central lesson from Researcher and Quorum is that a domain may need a different question, data shape, baseline or specialized visualization, but should not get its own implementation of generic metrics, comparisons, charts, tables, progress, timelines, graph controls, forms, evidence panels or status handling. The Researcher semantic catalog is a useful reference for model-based rendering; Quorum's trusted build-time pack registry is a useful reference for approved specialized components. Do not import their implementation or couple Cortex releases to either repo. They use different UI stacks. Standardize the concepts and behavior first, not a speculative cross-project framework.

### 5.1 Four layers of reuse

| Layer | Ownership | Examples |
|---|---|---|
| L1 primitives/design system | Cortex generic UI | tokens, typography, spacing, color roles, accessible button/input, dialog, menu, focus, status, disclosure, layout, error/empty/loading, feedback |
| L2 semantic components | Cortex generic UI | metric comparison, comparison table, series/bar/distribution, matrix, timeline, relationship graph/list, evidence list, artifact viewer, resource list, form, progress, diagnostic viewer |
| L3 research/knowledge patterns | Cortex generic application | question/answer with citations, finding/decision, hypothesis, intervention, versioned selection, project-state delta, provenance/coverage, scoped investigation progress |
| L4 genuinely domain-specific | connector/domain extension | activation or packet visualization, market order book, simulation-specific replay, specialized data inspector requiring distinct semantic interactions |

Start with an intentionally small catalog sufficient for approved vertical slices. Document unsupported families as proposals, not implemented capabilities. Shared does not mean one giant component with dozens of source-type switches or a configurable dashboard builder. Compose narrow components and reuse explicit typed contracts. If a special chart inside a connector is actually a generic line chart, move generic plotting and interactions into the shared catalog and pass domain data. Keep only its domain-specific semantics and composition in the extension.

Suggested initial semantic catalog (model kinds are illustrative, adapt names to the actual schema): `objective`, `finding`, `metric_comparison`, `comparison_table`, `series`, `matrix`, `graph`, `timeline`, `progress`, `status`, `hypothesis`, `decision`, `evidence_list`, `artifact_list`, `resource_list`, `intervention`, `form`, `diagnostics`. Add Cortex-specific reusable patterns for citations/claim verification, search result lists, coverage and selected result sets if demanded by approved tasks. Reuse catalog components for experiment results, chat passages/papers, project findings and operational states rather than cloning JSX/DOM/formatters for each source. Support multiple instances of same semantic type with different meanings, units and data.

For each public component document purpose, typed input/semantic requirements, allowed interactions, accessibility, responsive behavior, normal and fault states, bounded data requirements, valid and invalid examples, test fixtures and versioning. Standardize icon roles, labels, sorting, filtering, selection and keyboard interactions. Use documented tokens for consistent styling; neither connectors nor components should override global CSS.

### 5.2 Separation of concerns (all UI)

Logical direction, independent of chosen browser technology:

~~~text
Source connectors / domain services (authoritative data, calculations, rules)
  -> archive / query executor / permission and provenance services
  -> scoped typed semantic projections and declared capabilities
  -> deterministic view composition / renderer registry
  -> reusable semantic components and UI primitives
  -> browser

User intent -> typed action -> authorized service -> authoritative result
~~~

- The browser must not call source stores directly, bypass the shared query executor, run its own SQL, perform independent model synthesis, calculate scientific conclusions from formatted values, or invent missing semantics. Keep one authoritative service for REST/MCP/UI according to the existing parity requirement.
- The UI shell owns navigation, route/scoped selection state, generic resource access and lifecycle, reusable design system, layouts, disclosure, renderer, component registry, keyboard/focus, safe standard states and consistent action dispatch. Source-specific data adapters and semantic projections remain outside shell and generic components.
- Connector/domain owners handle source-specific ingestion and evidence resolution, record meaning, scientific measurements and aggregation, applicability, labels/units, authoritative interpretation, data projections and domain-specific question/view declarations. They do not own a separate shell, router, CSS theme, generic UI components or independent authorization system.
- App composition root may register approved implementations. Host must not branch on concrete source/project/profile IDs or private DTO shape to decide domain meaning or UI. Generic behavior must not import concrete packs; extensions may import only public SDK/contract and approved primitives. Never create special routes, schema fields, global state or one-off API hacks to get a single connector working.
- Logical boundaries may be modules within one application. No mandate to introduce React, web components, micro-frontends, runtime plugin loading, separate deployment or package simply for abstraction. Cortex currently uses browser HTML/JavaScript and a Node server, with existing source/API modules. Inventory existing code and choose the smallest viable stack with a recorded decision before UI refactoring; preserve current capture/evidence functionality. Do not copy Quorum or Researcher UI wholesale.
- Enforce rules through dependency checks, type/schema/runtime validation, scoped integration tests and CI. Documentation alone is insufficient for autonomous AI development.

### 5.3 Extensibility by declaration, not bespoke UI

Where multiple source/domain types need different views, provide a narrow versioned data-only presentation contract and trusted registry. Not every connector needs an executable plugin or its own UI; most can use the same generic reader, metrics, citations, comparisons and list. New connectors should normally provide typed projections and declarations without changing generic host code. Start with explicit installation/build-time discovery and only justified capabilities. The engine is a compiler of declared user intent and semantic data, not a generic JSON-to-dashboard generator.

Contract ownership:

- Manifest/capabilities: stable namespaced identifier, contract version, supported host range, declared read models, views, permitted actions and specialized components (if any), dependencies and permissions. User-facing view labels and task IDs are declared by owner.
- Semantic definitions/results: typed meaning, status, values, scope, provenance and evidence; definitions independent of potentially large records. Use stable read-model IDs.
- View declaration: task/question ID, view identity, ordered sections, approved model/component type, reference, primary/supporting/diagnostic priority, default/on-demand disclosure, known layout intent, allowed scoped actions.
- Evidence/action: typed scoped resolver and handler IDs, not arbitrary URLs or script. Authoritative service checks authorization on resolution/dispatch, action input validation, confirmation and idempotency where applicable.

Example reference shape, NOT an already implemented API or production finding:

~~~yaml
api: cortex.presentation/1
resource: {kind: investigation, id: example-visit, revision: r42}
question: Did the selected trials improve over their recorded baselines?
scope:
  selection_id: demo-selection
  selection_revision: r2
  cutoff: "2026-01-01T00:00:00Z"
models:
  - id: eligible-improvement
    type: metric_comparison
    metric_id: demo.improved-trials
    label: Trials improved
    value: 3
    unit: trial
    format: {style: integer}
    denominator: 5
    scope: "5 comparable trials out of 6 selected"
    status: ready
    limitations: ["One selected trial has no comparable baseline."]
    evidence_refs: [demo.verified-calculation]
sections:
  - id: primary-answer
    model_ref: eligible-improvement
    intent: understand_outcome
    priority: primary
    disclosure: default
~~~

An implementation must define actual Zod/JSON schemas and typed bindings, semantic consistency, data/command/evidence resolver agreements, version policy and validation tests. The sample is conceptual; retain the existing authoritative evidence/query contract rather than adding parallel mock endpoints. Prefer referential scope envelopes containing query/selection/run/project, authorization context, cutoff and revision. Never trust an incoming claimed permission, or fabricate a cross-source match.

Renderer sequence: validate manifest/capabilities and schema; resolve allowed scope and actual available models; verify view and model references, uniqueness, bounded depth/size, compatible versions, type/intent pairs and evidence/actions; compose allowed generic layouts; map model types to approved renderers; use standard states and safe fallback. Make invalid or unsupported declaration visibly unavailable with diagnostic reason, scoped to that section/provider without breaking others; do not guessed-render raw JSON. Duplicate IDs/registration, wrong unit, unsupported type/intent, dangerous markup or unknown action must be rejected. Unknown required features fail closed. Treat data, descriptions, and generated text as untrusted; validate and safely render.

Only trusted reviewed compiled code can register a specialized renderer. If truly needed, a connector may register a specific component through a public typed interface, using approved primitives, scoped data/action access, accessible alternatives, mobile support, standard states, teardown and conformance tests. Do not execute arbitrary code, HTML, CSS, expressions, callback strings, remote imports, SQL or provider-chosen URLs from data. AI-generated code is not trusted merely because it compiles. Untrusted executable extensions would require a separate approved sandbox/threat model, not a change to the declaration format.

### 5.4 AI component reuse decision and capability gate

For EVERY new UI view, plugin, or component:

1. Identify the actual task and evidence semantics, not a data field list.
2. Search the current component catalog, existing shared code, SDK/docs, and schemas. Document what can be reused.
3. Use the existing semantic model and renderer if capable; compose existing components if necessary.
4. If truly specific to a source/domain, add a registered pack-owned component only using public contracts. Do not duplicate generic rendering/interaction.
5. If genuinely generic capability is absent, propose a new shared capability with at least one actual need and ideally a second distinct consumer. Explain why existing components/composition are insufficient, public input/actions/version, accessibility, security, migration, performance and tests. Obtain design/architecture approval before changing the host/catalog. No magic source ID/field bypass.
6. Add docs, example, fixtures, schema/registry and negative tests with any approved capability. Check existing callers/old results continue working.
7. An independent clean-room author must be able to add an ordinary new domain view using only public authoring docs/contracts/examples, without modifying host internals. Repeat after major public contract fixes with a fresh author and different data shape.

Existing Cortex capture, knowledge, evidence, and admin UI: inventory functional components and duplicated patterns before migration. Retain valid backend logic and API/authorization behavior. Extract reusable UI only when justified; adapt old read models through semantic projections; move source-specific logic out of core; preserve old deep links and historical evidence where feasible. No wholesale rewrite simply to fit a directory diagram. Document reuse/adapt/replace decisions and rollback.

## 6. Visual design, accessibility and responsive behavior

### 6.1 Approved Cortex visual reference

Use the [dark investigation view](ui-reference/dark.png) as the default and the [light view](ui-reference/light.png) as its companion. Open the [interactive mockup](ui-reference/investigation.html) locally to compare themes and follow citations. It runs offline with fixed examples. Approval covers the visual direction and investigation layout. The example questions, navigation labels and simulated interactions do not establish product capabilities or prescribe a frontend stack.

![Cortex investigation in dark mode](ui-reference/dark.png)

Use the [Cortex icon](../src/web/cortex-icon.png) beside the wordmark and as the favicon. Keep the navy header in both themes, with a labeled theme switch at the right. Use blue for actions and selection, cyan for emphasis, and no green accents. Keep status meaning explicit in text.

| Shared visual role | Dark (default) | Light |
| --- | --- | --- |
| Header | `#02033C` | `#02033C` |
| Canvas | `#090F20` | `#F4F7FA` |
| Answer surface | `#121E34` | `#FFFFFF` |
| Question rail / source inspector | `#0E192E` | `#F9FBFD` / `#FBFCFE` |
| Primary / secondary text | `#E3EBFC` / `#A4B6D1` | `#182F46` / `#546981` |
| Primary button / link | `#174BEA` / `#77BDFF` | `#063FD4` / `#063FD4` |
| Divider | `#293651` | `#DCE4EB` |

On a wide investigation screen, group questions by project on the left, give the answer the most space in the center, and show the cited passage on the right. Keep scope, uncertainty and the next useful action visible with the answer. Selecting a citation highlights the exact excerpt without resetting the question or scroll position. On narrow screens, collapse the question list and provide a direct return from the excerpt to the citing control. Preserve the same reading order and selection across themes.

### 6.2 Shared design and accessibility requirements

Visually calm, task-first design. Use an approved consistent typography hierarchy, spacing scale, alignment, semantic colors and states, reusable controls, readable content widths and generous but purposeful whitespace. No decorative numbering, badges, filler labels, gradients, unnecessary animations or explanatory copy that repeats obvious controls. Avoid wrapping everything in cards. Use icons only with clear meaning and accessible names; text for less familiar commands. Keep status labels specific, not ambiguous colors.

Desktop may support a main content column plus an evidence/selection inspector; on narrow screens use stack, drawer, or dedicated detail route with a clear return path. Keep the primary answer, scope and essential actions accessible. Avoid document-wide horizontal scrolling or clipping; allow genuinely wide tables to scroll within a labeled region while preserving usable headers/alternative. Support long source names/titles, multilingual text, large/small values and zoom. Don't hide necessary scientific data to make mobile screenshots look clean.

Target WCAG 2.2 AA. This is an engineering target, not a claim of certification.

- Use native semantic controls; meaningful document title/headings/landmarks, labeled inputs/buttons/dialogs, table header associations, links that say where they go, chart summaries and accessible equivalent data.
- All primary tasks usable by keyboard, focus visible, logical tab order, skip/navigation mechanism as appropriate, dialog focus containment and return, disclosure state, no traps. Avoid lost focus on asynchronous updates.
- Meet contrast targets (ordinary text 4.5:1; large text 3:1; relevant nontext contrast 3:1 where applicable); use labels/shapes/patterns in addition to color. Respect reduced motion and reflow; test touch controls, zoom and screen readers where supported. Do not rely solely on hover.
- Loading/progress/errors should be scoped, perceivable and not repeatedly announced on every poll. Inputs retain values on recoverable failures. Announce meaningful action results. Use native UI semantics before custom ARIA.
- Test actual representative desktop/mobile widths (e.g. 1440, 1024, 768, 390 and 320 CSS pixels as appropriate), keyboard and automated axe scans. Manual assistive technology checks complement automated tests, which do not prove complete accessibility.

Implement the approved palette through shared visual tokens and a component catalog. Choose the library through architecture review informed by the existing stack. Do not create separate themes or visual libraries per source.

## 7. Scope, privacy, provenance, resilience and performance

Cortex integrates sensitive personal, research and work records. **Authorization and source policy are non-negotiable and server enforced.** Preserve the architecture's project/account/workspace isolation, grants, model destination restrictions, cutoff, retention, erase and current source access rules in every UI path. Cross-project exploration must be explicitly permitted. Do not expose restricted project names, counts, snippets, tool traces, suggested links, artifacts, metadata or even existence via a denied lookup, search/autocomplete, graph neighborhood, error text, download/export, cached answer, selection total, progress, browser history or diagnostics. Never treat client-side filtering or a hidden button as authorization. Revalidate on query, selection, answer, follow-up, replay, export, connection expansion, evidence read, mutation, and reopening saved results. Do not send previously permitted but now restricted context to a model fallback.

Treat source passages, generated answers, descriptions, file metadata and imported content as untrusted. Render safely; prevent script/markup injection and unsafe navigation. Source content is evidence, not instructions to the runtime or agent. Never expose admin/worker tokens or model credentials in screenshots, URLs, logs, fixtures or client-visible diagnostics; use approved credential paths, test-only data, and permissions. Retain no unnecessary sensitive state in local browser storage. A saved thread is not permission to retain revoked evidence; invalidate or withhold dependent answer content and summaries.

State and resource timing:

- Define canonical scoped resource envelope and cache keys including applicable principal, project/account, query/run/record/selection/thread, filter, cutoff, revision, source/contract and permission scope. Do not reuse cached response across a different or revoked scope. Avoid tokens in route keys.
- Abort superseded requests/subscriptions or guard each completion against current context/generation. A late response for A cannot overwrite B or enable an obsolete action, even briefly. On scope change reset selection/thread state according to authoritative contracts. Discard revoked evidence/cache; recheck on reopening and visibility changes as appropriate.
- Separate service state (ingestion/worker/model/query), request state, and interpretation. Don't poll everything globally; use bounded requests, cancellable subscriptions and sane retry/backoff. Handle duplicate submissions and uncertain mutation outcomes with scoped idempotency and authoritative reconciliation.
- Load only useful initial read model; lazy evidence, charts and logs; bounded server paging/aggregation/virtualized rendering for large sets; no full data downloads for routine selection or graph expansion. If synthesis fails, expose existing permitted evidence, exact calculations and recovery (no invented answer).
- Redact diagnostic reports while preserving actual observed outcomes. Logs should follow existing logging rules and never contain source bodies without explicit permitted policy.
- Define per-priority-task performance budgets during baseline/approval (not arbitrary universal numbers): time to first meaningful authorized answer or list, filter change, selection all, exact citation open, graph expansion, ready-to-interact, query/selection payload/network calls, CPU/memory, and cold/warm timings under realistic dataset sizes. Respect backend query budgets and distinguish actual model/investigation time from UI latency. Measure baseline and after under identical conditions. Capture medians and tail where supported, dataset/fixture, revision, network/device, repeats, and faults. Avoid hiding latency by falsely reporting readiness.

## 8. Automated quality gates and browser review

Add executable project checks appropriate to chosen stack, using existing `npm test` and test conventions as baseline (the current package is a Node app; do not claim a Playwright command is already implemented). Introduce Playwright or an equivalent actual-browser harness when UI work begins. Pin dependencies and document reproducible start/seed/build/test commands; integrate checks into CI on authorized branches. Actual API/REST/MCP/permissions and data correctness remain governed by existing repo tests and architecture. UI tests supplement, not replace them.

| Layer | Required examples |
|---|---|
| Static/architecture | lint/type/build; generic host cannot import connector internals or branch on source IDs; components cannot use private store/unauthorized transport; negative fixtures prove enforcement |
| Schema/contracts | allowed/invalid version, namespaced IDs, model/intent binding, missing reason vs zero, scope/revision, action/evidence ref, duplicate registration, unsupported component, malicious text |
| Semantic tests | independent calculation/provenance oracle; authorized selected count, eligibility, baseline/unit/direction/uncertainty, status, cutoff, distinct evidence vs suggestion |
| UI components | typography/state, keyboard/focus, labels, supported models, accessibility, responsiveness; no duplicate generic behavior |
| Integration | actual executor/source/store projections, scoped source resolution, current grants, historical and deleted records, permitted actions, compatibility |
| Browser E2E | actual user tasks through normal entry, real seeded services, exact evidence, source transitions, data/permission changes, cross-page selection and follow-up |
| Visual regression | meaningful screens at narrow/wide widths and state variants, manual/independent inspection, reviewed snapshot updates |
| Accessibility | axe scans, keyboard-only tasks, focus, reflow, alternatives, supported assistive tech where feasible |
| Resilience/performance | stale/out-of-order requests, partial coverage, offline/failure, large sets, repeated switching, real time/payload budgets, no leaks |

### 8.1 Required Cortex end-to-end journeys (use existing acceptance fixtures)

Use isolated synthetic or authorized test records; never destructive tests on production, external paid workloads or actual private user content without authorization. The exact expected answers/counts/citations must be independent of the UI's returned projection. Seed tests with distinct values to catch swapped records and missing-vs-zero errors.

- Blank search to correct current decision: discover authorized record, open exact passage, see superseded decision and cutoff, then return with results/scroll/filters intact. Repeat early cutoff and older links.
- Independent replication investigation: distinguish source claim vs verified check, eligible controls, shared donor disqualification, unresolved manifests, partial inventory, exact metrics/citations. No negative verdict unless scope completeness supports it.
- Selection fixture: 125 matching runs across five pages, one similar out-of-filter run; select all, exclude two (123 selected); summary, quantitative question then failure-subgroup follow-up; hand-picked subset across pages, add a match mid-thread, refresh, context forced batching, revoke a cited run and reopen. Verify fixed membership, correct independently calculated counts/coverage, absence of unauthorized disclosures. No downloading all bodies on select-all.
- Navigator: find a cross-project idea-to-run relationship, show verified check and suggested relation differently; inspect exact evidence; list and graph equivalent; hide suggestions; create/correct/dismiss a relation where authorized; replay and confirm correction. Restricted account cannot infer hidden project or neighbor from counts, labels, previews, URLs or errors.
- Evidence: citations from search, ask, investigation and selected thread resolve through same scoped viewer; missing/erased original, stale source, revoked grant and no inference; exact lookup remains usable. Test malicious imported text and unsafe link data.
- Coverage: missing/stale connector, index delay and partial retrieval, accurate cutoff, safe retry, recovery and no fabricated completion; check authorized async result reopens with current grants.
- Cleanup: verified candidate reasons, mixed durable evidence vs routine troubleshooting, review exact units/revisions, Keep, authorized delete preview and confirm, changed version requires fresh review; immediate absence from search/citations/graph, durable exclusion/replay behavior, shared originals and provider originals unaffected as specified by API; no wrong-scope mutation. Use disposable store only.
- Compatibility: existing import/policy/evidence/nav behavior as new shell is introduced, original artifact availability and download; verify historical records, authorized export if supported and source coverage. Test unsupported features truthfully, not by fake data.
- Fault/interaction: valid zero/false vs missing, no matches, incomplete comparable set, long names, large tables, narrow viewport, keyboard, dialog focus, two overlapping searches, selection/context switch with delayed old response, expired/revoked access, model failure and denied fallback. No stale response flashes or action against wrong scope.

If a phase has not implemented a capability, explicitly mark the corresponding task pending/not applicable to that phase; final release scope must undergo all applicable tests. Do not claim a planned feature is present.

### 8.2 Playwright procedure

1. Record exact git revision and local diff, build/assets, lockfile, environment, browser versions, services/config and seed/fixture versions, authorization context, viewport, timezone. Capture current baseline screenshots and actual task attempts before refactor.
2. Start an isolated real server and required test stores using actual repo scripts; verify readiness and intended service/fixture, no production credentials. Separate integration tests using real service contracts from mock-only and fault-injection cases. Never fake unavailable endpoints to declare actual E2E passing.
3. Test from normal app entry, using user-visible role/name/label locators and observable conditions; use stable scoped test IDs only where necessary. Avoid fixed sleeps and action-click-only assertions. Check result, context, qualification, citations, recovery and state across Back/reload. Watch console/page errors, failed/unexpected requests, data scope and mutation params; distinguish expected injected failures.
4. Inspect actual desktop/narrow rendered screens for hierarchy, legibility, clipping/overlap, controls, text expansion, chart labels, focus, semantic trust and unnecessary clutter; capture focused screenshots at initial entry, primary answer, evidence, comparison/selection, empty/error/partial, dialog and responsive/zoom states. Run axe on representative pages and state variants; manually exercise keyboard and appropriate assistive technology. Validate visual changes before approving snapshot baselines; never blindly regenerate goldens to pass.
5. Freeze code/assets/fixture/build during each review. Do not hot-edit during a run. End run, rebuild/restart, record revision and retest after fixes. Include actual test report, screenshots, traces, independent oracles, known limitations, performance/network data and accessibility results. Mark passed, failed, blocked, not run and N/A separately. No test evidence from a different revision.
6. Add reproducible instructions and CI checks, with large traces stored as suitable artifacts, not necessarily Git. Keep sensitive source contents and credentials out of fixture/report/screenshots. Use only synthetic or explicitly approved evidence.

## 9. Independent design and UX reviewers

A human-facing design needs independent judgment, not just automated tests or the implementation agent's approval. For substantial UI work use separate contexts/agents or independent sessions. A single agent reviewing its own work is a self-review, not independent certification. If independence or actual browser access is unavailable, mark gate blocked; do not invent scores. Use real consenting human users when feasible; AI reviews alone do not establish actual human usability. Retain the staged plan's five-user navigator qualification target; record whether it was actually measured.

Specialized reusable reviewer prompts (provide current scope, revision, task fixture and evidence directory):

- **Product/task analyst:** Identify user jobs, research questions, user tasks and decisions; write prioritized task-to-evidence map, independent expected results, scope, limitations and acceptance criteria. Identify work that is not UI content. Do not code.
- **Information architect/designer:** Review task map and actual app, propose alternative IA where meaningful, annotated flows, disclosure, keyboard/mobile and fault states, reusable component plan. Reject data-model-driven pages and visual noise. Record approval independently of implementation.
- **Semantic/platform architect:** Review authoritative source/contract semantics, scope, permissions, versioning, separation, component reuse, renderer and extension policy. Supply negative boundary tests; reject invented generic capabilities and provider-specific host logic.
- **Implementation agent:** Implement approved slices only; reuse catalog and public API, preserve invariants. Wire actual real browser tasks and semantic/architecture checks. Perform phase sweeps, report actual defects and results; no self-approval.
- **Test engineer:** Work from independent oracle and tasks, exercise real isolated backend, negative contracts and scoped permissions, race/fault/volume, responsive/accessibility. Capture reproducible evidence; no changing tests to hide broken behavior.
- **Independent critic A (intuitiveness):** Start normal entry in fresh state as a first-time user. Receive persona, goals and context, not expected answers, path, UI labels, source code or implementation rationale. Complete discovery, interpret answer, inspect evidence, recover/return. Record actions/time/wrong turns, actual answers and screenshots, then compare to oracle. Score independently.
- **Independent critic B (adversarial/accessibility):** Separate fresh context, don't read A's report before initial tasks. Try realistic alternate scenario, mobile/keyboard, scope changes, missing/zero/partial, graph/list, selection, stale/failure and evidence. Look for misleading conclusions, privacy leaks and inaccessible flows. Verify oracle after independent attempt. Report severity and reproducible defects; don't alter code during review.
- **Clean-room extension author:** Use only public Cortex contracts/catalog/examples and docs. Implement a materially different source or domain semantic view with actual test data; register/select/render/inspect via normal mechanism, no private imports or host edits. Record ambiguity, unsupported capabilities, workaround attempts and conformance/browser evidence. If blocked, propose public capability; repeat after substantial fixes with fresh author and distinct fixture. No fake success.

### 9.1 Weighted UX score and blocking gates

Score 1–5 per dimension with observed evidence, where 1 = blocked/misleading, 2 = substantial friction, 3 = usable but meaningful friction, 4 = clear/efficient with minor issues, 5 = readily discoverable, reliable and efficient. Total = sum(weight × score/5).

| Dimension | Weight |
|---|---:|
| Task success and question-first design | 20 |
| Information hierarchy / progressive disclosure | 15 |
| Intuitiveness and discoverability | 15 |
| Semantic correctness and trust | 15 |
| Visual clarity and consistency | 10 |
| Interaction and feedback | 10 |
| Accessibility and responsive use | 10 |
| Performance and perceived responsiveness | 5 |

Default goal: **each of two independent critics >= 85/100, no dimension below 3**. Do not average a failed reviewer with a pass. Define acceptance budgets and any approved exceptions before work. A score cannot excuse a wrong answer, evidence disclosure/permission bypass, destructive wrong action, architecture violation, inaccessible essential flow, failed priority task, or missing required verification.

P0 critical (security/data exposure, wrong-scope destruction, fundamentally false result); P1 high (misleading comparison or evidence, key flow blocked, inaccessible critical action, architecture bypass); both block. P2 medium (meaningful recurring friction) fix in scope or explicitly approve deferral if nonblocking; P3 low (minor polish) document. Report each issue with exact revision, environment, task, severity, repro, expected/actual, screenshot or trace, impact, direction, fix and retest. Score individual tasks, actions/time/wrong turns and independent interpretation. Not all UI compromises are defects; distinguish observed usability from aesthetic preference. Repeat affected independent reviews after material changes.

## 10. Implementation and refactor workflow

Keep existing backend staged plan authoritative. This is the UI-specific phase overlay for the coming build; compress phases only for small changes with recorded proportional scope. Work on a dedicated non-default branch for substantial UI implementation/refactor, or resume specifically designated branch. Preserve unrelated work; do not merge/deploy or push unapproved changes.

| Phase | Work | Exit evidence |
|---|---|---|
| 0 Baseline | Inspect docs, existing DOM/JS, actual server endpoints, UI flows, source permissions, tests, data coverage, dependencies and existing bugs. Inventory components and duplicate patterns. | Baseline screenshots/task runs/test results, scope, actual repo profile, migration risks |
| 1 Design | Approve priority questions, IA, navigation, wireframes, component reuse, state/semantic rules, test oracles | Design review, task-to-evidence/test map, acceptance criteria |
| 2 Contracts and boundaries | Define scoped semantic models, service interfaces, catalog, security and ownership, validators and negative checks. | Independent oracle and contract/architecture tests, compatibility plan |
| 3 Shared foundation | Implement smallest useful shell, state and reusable components/registry; one complete vertical slice from actual source to evidence. | Browser task + mobile/a11y, architecture/semantic evidence, design/UX review |
| 4 Core workflows | Implement approved initial search/ask/explore and evidence/selection journeys as backend capabilities permit. | Per-task E2E, state matrix, independent UX critique, source scope/coverage checks |
| 5 Expand and migrate | Project overview, additional sources/connector views, relevant admin/recovery/cleanup in approved scope; reuse existing patterns; no fake features. | Real multi-source fixtures, old behavior checks, cross-source isolation, performance, migration and clean-room extension exercise |
| 6 Hardening and acceptance | Review actual full candidate, finalize contracts/catalog and docs, perform full E2E and final separate sweep/reviews | Full reports, fixed regressions, acceptance gate and release/rollback readiness |

**After EVERY phase, conduct two distinct bug sweeps, resolve blockers and retest before proceeding.**
- Sweep A: diff, functional correctness, semantic evidence, access scope, contracts, dependencies, regression and applicable automated tests.
- Sweep B: fresh adversarial review after fixes; missed faults, actual browser behavior (when built), intuitiveness, accessibility, race/error/partial cases, and cross-boundary issues; separate angle, evidence and report, not just rerun same test.
- For design-only phases critique actual artifacts and check proposed contracts; never claim browser results before UI exists. Record inspected scope/findings, repro, fix, regression test, exact verification and blockers per sweep. If B fixes materially affected A's coverage, rerun affected gates.

Final acceptance is ADDITIONAL to phase sweeps: freeze candidate, complete full applicable integrated E2E suite with actual services and independent data oracle, desktop/mobile, access/coverage and performance; two separate final usability reviews on real candidate; then **an additional end-to-end bug sweep** for unusual interleavings/cross-source workflows, confusing affordances, scope and evidence integrity, permissions, recovery, responsiveness and real user task completion. Fix defects and repeat affected reviews/sweeps/tests; run full E2E again on final candidate. No mixing screenshots/tests across code revisions. Report exact branch/commit and push/merge status when authorized, results/skips/blocked tests, assumptions and outstanding limitations. No automatic merge or production deployment.

## 11. Binding future AI authors and documenting implementation

When UI work starts, create or amend root `AGENTS.md` without overwriting other instructions. If applicable add a reference in `CLAUDE.md` and nested agent instructions. This document does not itself create those files. Put the following block in agent instructions:

~~~markdown
## Mandatory Cortex UI engineering

Before changing UI, UX, semantic read models, presentation contracts, connector
presentation, extension components or tests, read docs/ui-guidelines.md and
the linked Cortex architecture, implementation plan, query-execution and
result-set contracts. Follow the applicable requirements.

- Organize UI around user tasks/questions and trustworthy evidence. Answer
  first, context/evidence second, technical diagnostics on demand.
- Reuse shared catalog/primitives and typed semantic declarations. Source/
  domain owners define meanings, computations, views and specialized visuals;
  generic host owns shell, renderer, common components and state. No source-ID
  branches, arbitrary JSON dashboard, duplicate generic components, private
  imports, or unapproved capability extensions.
- Preserve authorized scope, provenance, selection revision, coverage,
  current grants, and source/LLM-destination policies across UI/REST/MCP.
- Approve task map and design before consequential implementation. Add
  executable schema/dependency/semantic tests, real Playwright task and
  visual/a11y evidence, independent UX reviews, and appropriate clean-room
  extension author checks.
- For substantial UI work use designated non-default branch, phased delivery
  with two distinct bug sweeps per phase, full final E2E, additional separate
  final E2E bug sweep and post-fix complete revalidation. Report actual
  results and unverified gates. Do not merge/deploy without authorization.
~~~

Maintain an authoritative component catalog and public authoring documentation, tests/examples, scoped UX profile, task map/approved designs, decisions and review evidence in the repo or documented artifact storage. Version semantic/public contracts deliberately; compatibility adapters for legacy data must be tested, never reinterpret old findings silently. Make CI gate failures actionable. No normal AI extension should require editing a generic component, new host route or source-ID conditional. When the same generic gap appears in multiple extensions, deliberately promote a capability rather than allowing more copies.

## 12. Copy-ready Codex implementation prompt

Use when ready to implement the UI (this document does not authorize implementation by itself):

~~~text
Design and implement Cortex's UI under docs/ui-guidelines.md and the linked
architecture, staged implementation plan, query-execution and result-set
contracts. Read the full docs, existing source and tests, and AGENTS.md.
Add the mandatory UX block to AGENTS.md if missing, preserving instructions.
Use a dedicated non-default branch; preserve existing supported capture,
import, evidence, navigator and policy flows and unrelated changes. No merge
or production deployment without explicit approval.

Discover actual backend capabilities and UI tasks: find/ask/investigate,
cross-project authorized evidence, selected result sets, project state,
relationships, coverage and permitted administration. Do not invent
unavailable data or features. Design around questions/decisions and source
evidence, not database schema. Propose and independently review information
architecture/wireframes and task-to-evidence/acceptance matrix before
consequential code. Document assumptions and decisions requiring approval.

Implement smallest useful shared shell, reusable UI primitives, semantic
catalog and validated contracts/renderer where extensions benefit. Reuse
metric comparisons, tables, series, matrix/heatmaps, timelines, graph/list,
evidence/citation inspectors, status, actions and research patterns. All
source-specific semantics and domain visualization belong to owning
connector/pack; no generic host special cases, private imports or duplicate
generic UI. Use only public registered extension points; propose capability
changes when justified. Do not force a new stack or create a common
cross-repository package without an approved architectural decision.

Preserve one authoritative query executor and evidence/action contracts.
Enforce scope, current grants, selection revision, provenance, cutoff and
model-destination restrictions. Implement meaningful state, missingness,
coverage, comparison validity, failure and recovery, keyboard/a11y and
mobile. Protect against delayed response, permission changes, invalid data
and unsafe content. Add schema/architecture negative tests and independent
semantic oracles; never show arbitrary raw payloads by default.

Execute phases from Section 10 through applicable scope. Perform two
distinct bug sweeps after each phase, fix and add regression coverage.
Conduct independent UX critic A/B with actual uncoached browser tasks and
rubric; clean-room extension author check where relevant. Add real
Playwright E2E, visual, accessibility, semantic, security, resilience and
performance tests with isolated representative data and actual services.
Run all applicable final end-to-end tests, then additional separate final
E2E bug sweep; fix and repeat affected reviews plus full final revalidation.
Do not edit candidate while reviewing. Execute through all authorized phases;
report any blocked backend/runtime/approval/test explicitly without fake pass.

Update catalog, docs, task/decision/migration and evidence ledgers. Record
actual tests and environment, exact revisions, independent UX scores and
findings, two sweeps per phase, final E2E + additional final sweep, known
limits, and branch/commit status. Commit/push only as authorized, no merge.
~~~

## 13. Definition of done

- [ ] Priority task map and approved IA, realistic wireframes/states, task-to-evidence/test traceability.
- [ ] Accurate primary answers, supporting evidence and on-demand diagnostics, scope/coverage/cutoffs/provenance; no fabricated or misleading interpretation.
- [ ] Reusable catalog, semantic contracts and component ownership; executable separation checks and negative tests; no generic host edits for ordinary extensions.
- [ ] Explicit security/access checks via authoritative services and no restricted data leakage on any route, cache, graph, thread, export or action.
- [ ] Real browser journeys, correct selection membership and independent oracle, accessibility, responsiveness, reliability and performance verified for actual scope.
- [ ] Preserved existing supported behavior, documented migration/rollback and planned/unsupported capabilities.
- [ ] Two independent UX critics meet the score/severity gates; clean-room author check where applicable.
- [ ] Two separate bug sweep reports per phase, full final E2E, additional final E2E bug sweep and post-fix full revalidation, no blocking defects.
- [ ] Docs, catalog, public contracts and agent instructions aligned with actual implementation; branch/commit/evidence and unverified gates reported.

The measure of success is whether an unfamiliar researcher can get a correct, useful, trustworthy answer and inspect the evidence without knowing Cortex's storage model, and whether an unfamiliar AI can add a new source-specific view without degrading the whole interface.

See the [seven-stage workspace delivery and validation record](workspace-delivery.md) for the separate implementation at /workspace.

## Compact workspace standard

The approved [compact Knowledge graph](ui-reference/compact.png) supersedes older mockups for spacing, typography and surfaces across /workspace. Keep their task flows. Use a 43 px desktop header, compact scope row, flat underlined navigation, 13 px body, 12 px metadata, 15-17 px headings, 28 px controls and 4 px control corners. Use 4-8 px gaps within a task and 10-14 px between groups. Separate rows with fine rules. Use blue for actions and selection, gold rings for graph matches. Preserve text labels, visible focus, contrast and both themes. At narrow widths stack columns and keep touch controls at least 40 px high. Keep classic routes independent.

- **Search.** Keep passage search and content browsing in a single heading strip. Show source, selection and evidence actions together.

- **Ask.** Give the question priority. Place mode and submit controls on the same desktop row.

- **Projects.** Use the readable project name in the title and flat sections for the four project views.

- **Ideas.** Keep the writing surface generous while placing status and save controls together when space permits.

- **Ingest.** Use flat source tabs, short file rows and a distinct live database warning. Keep run controls separate from schedule changes.

- **Admin.** Keep service health, inference controls and schedules scannable. Use rules between routes and compact headings for settings.

- **Explore.** Use one subnavigation strip across Relevant, Topics, Library, Timeline, Connections, Knowledge graph and Hierarchy. Keep the graph list and evidence visible together on desktop.
