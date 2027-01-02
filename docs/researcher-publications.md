# Researcher publications in Cortex

Cortex consumes Researcher's versioned publication service. The producer owns the journal, scientific-state mapping, permitted evidence, corrections and withdrawals. Only the Cortex server needs a read grant. The worker, MCP client and browser never need Researcher credentials or its database URI.

## Enroll one dataset

Use Researcher commit `27651d4` or a compatible publication v1 server. Follow the producer's `docs/cortex-publications.md` to publish a reviewed dataset, provision a grant and obtain the instance, dataset and generation from describe. Confirm the producer has run an authoritative inventory before using counts to assess coverage. Configure a distinct grant per dataset.

The default [configuration](../config.yaml) has no enabled publication sources. Replace the empty map with the following shape using actual values. Keep tokens in server secrets. The platform renderer forwards the named environment variable only to the server. Use a canonical HTTPS origin without a path or trailing slash. HTTP is allowed only on loopback.

```yaml
researcherSources:
  study:
    enabled: true
    account: lab
    project: trial
    origin: http://127.0.0.1:8042
    instance: lab
    dataset: study
    generation: "replace-with-verified-generation"
    tokenEnv: CORTEX_RESEARCHER_STUDY
    refreshSeconds: 900
    trackers:
      primary:
        origin: https://tracking.example.org
        experiment: "7"
```

Use a dedicated project when consumers have different permissions. A binding is a grant to the Cortex service for the configured account and project. Every administrator with access to that scope can read the publication. On a no-auth installation this includes all clients that can reach the admin API. Do not enroll a more restricted dataset. No per-human Researcher authorization is delegated.

The optional tracker map must match the configured MLflow tracking URI and experiment ID in the same account and project. A matching visible run is returned as a linked Cortex version. A run link establishes lineage only. It does not verify a measurement or independently replicate a result. Missing runs stay unresolved. No mapping means no link.

## Read through REST or MCP

Use `memory_publications` in a live project MCP session or send JSON via authenticated POST to `/api/evidence/publications`. For REST, add `account` and `project` to each example. MCP supplies them from the session.

| Task | Arguments |
|---|---|
| List configured source names | `{}` |
| Browse higher-level records | `{"source":"study","limit":10}` |
| Search matching terms | `{"source":"study","query":"transfer accuracy"}` |
| Filter by type | `{"source":"study","kind":"measurement"}` |
| Read an exact citation | `{"source":"study","kind":"finding","id":"f","revision":3}` |
| Follow a typed link to its current target | `{"source":"study","kind":"paper","id":"p"}` |

The list reports configuration only. Reads require successful producer authorization. Results are project-specific, newest revision first. Default browsing omits individual states, measurements and artifacts. Specify their kind or a query to include them. Search uses PostgreSQL simple full-text matching on public fields, kind and identifier. Page size is 1–25. Merge the returned `next` fields into the same request to continue. Restart after a watermark conflict. This pagination is for live browsing, not a frozen result set.

Citations should retain account, project, source, instance, dataset, generation, object type, native ID and revision. Never reassign a source name to a different dataset. The exact revision carries producer provenance, locator, status and outgoing relationships. Incoming links describe the current index even for a historical read. Follow each target separately. Unsupported record shapes, unknown major versions, changed generations, inaccessible records and mismatched digests fail closed.

## Sync, retention and recovery

Every content read first synchronizes the authorized binding. Optional background refresh runs on server start and then 60–86,400 seconds after each prior sweep finishes. It does not launch experiments or refresh the upstream producer. Pause live ingest to block sync and dependent reads. Saved databases cannot silently access the live source.

Migration 0071 creates scoped PostgreSQL feed and reference tables. A binding lock serializes writers. Sync applies the entire bounded sweep in one transaction with its checkpoint. It starts from a pinned snapshot and subsequently follows ordered changes. Invalid cursors or policy changes trigger a new snapshot. Partial failures roll back. The connector limits each producer response to 8 MB and each sweep to 500 pages with a shared 45-second HTTP deadline. Split large datasets if these bounds are exceeded.

The index stores identifiers, status, link metadata, a record digest and searchable terms. Treat the terms as sensitive derived data. Full records are resolved from Researcher on demand and excluded from generic passages, Hindsight, model synthesis and saved selections. This release provides the dedicated REST and MCP read path. It does not present a new workspace UI or automatically infer cross-source scientific claims.

A denied grant purges the binding's derived index on the next sync attempt. Offline responses withhold results and leave the last committed checkpoint for retry. Disabling a binding stops access and refresh but does not delete its stored index. Revoke first and verify purge before removing configuration if retention requires removal. Live reset clears these tables. A rebuilt producer index requires an explicitly reviewed re-enrollment. Use a new dataset identity to avoid reusing an old citation namespace.

## Migration from legacy Mongo

1. Compare an authorized legacy baseline against an isolated shadow project. Match source IDs with producer state locators, then compare phase, campaign, tracking alias, run ID, metric names, values and missing records. Check both the revision time and the producer's last complete inventory. Resolve differences before switching.
2. Enable the approved binding on the target project. The native source-sync job excludes direct Mongo reads for that account and project. Manual and scheduled source inventory omit the legacy collection. Independent MLflow capture remains configured. This rule applies even during a Researcher outage.
3. Review old imports and citations independently. Enabling a binding does not migrate, hide or erase historical Mongo data already in Cortex. Retire old credentials and legacy enrollment after verifying parity. Do not re-enable raw reads as an outage workaround.

## Verification

Set `TEST_DATABASE_URL` to disposable PostgreSQL, `RESEARCHER_TEST_PYTHON` to the Researcher Python interpreter and `PYTHONPATH` to its checkout. Run `node --test test/researcher.test.mjs test/researcher-e2e.test.mjs test/mcp-parity.test.mjs`. Run `python -m unittest discover -s test -p test_source_sync.py` with PyYAML installed. The end-to-end fixture launches temporary loopback servers, creates real publications, resolves them through REST and MCP, and exercises corrections, withdrawal, policy refresh, revocation and restoration. No production credentials are needed.
