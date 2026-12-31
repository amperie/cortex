# Deployment

Stop after pushing changes to GitHub. Never deploy to the Z440. Pablo handles all pulls and installs on that machine.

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
