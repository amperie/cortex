# Source layout

The service, worker, MCP server and command-line entry points remain at the top level.

| Directory | Responsibility |
|---|---|
| guidance | Owner standards, project briefs, precedent retrieval, experiment proposals |
| investigation | Planning, tool execution, graph paths, external discovery, reasoning audit |
| search | Account scope, passage retrieval, evidence sets, topics |
| ingestion | Source adapters, documents, attachments, folders and knowledge extraction |
| inference | Model dispatch, task routing, GPU allocation and accounting |
| maintenance | Ingest databases, curation and review |
| web | Browser pages, scripts and shared display models |
| migrations | Ordered PostgreSQL schema changes |
