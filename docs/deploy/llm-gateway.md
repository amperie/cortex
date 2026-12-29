# Z440 LLM gateway deployment plan

The deployed configuration file is selected by `CORTEX_CONFIG`. Inspect the task profile, permitted destinations, local inference setting and remote inference setting when diagnosing routing. A busy local GPU can queue and retry a classifier request. Invalid classification output gets a local repair attempt before an eligible remote route. Result-set synthesis reports the route used and the strength of the selected evidence separately.


Status: proposed. The existing importer uses rules and cited excerpts. This plan introduces generation for import analysis and queries in stages. Cortex owns routing and durable job state in its PostgreSQL database. Hindsight retains its separate database. Mac and Windows collectors send eligible source data to Cortex and hold no inference credentials.

## Operator controls

### Run the Stage 0A probe

From the repository root, set `TEST_DATABASE_URL` to a disposable native PostgreSQL database and run `node --test test/llm-config.test.mjs test/llm-gateway.test.mjs`. The tests apply migrations and use loopback provider fixtures. The gateway tests skip when the database URL is absent.

For a qualification call use `node src/llm-probe.mjs query_plan` with `DATABASE_URL` pointing to the qualification database. The probe applies migrations, sends a fixed synthetic prompt, and prints a receipt. Any configured task name can replace `query_plan`. A pending receipt exits with code 2. The probe uses the normal dispatcher and never reads user chats.

- Local admission requires a dedicated lease-enforcing OpenAI-compatible loopback endpoint in `CORTEX_LEASED_CHAT_URL`. The runtime must reject a stale `x-cortex-lease` and have model auto-loading disabled. `CORTEX_PROBE_OBSERVATION` names a trusted controller file containing GPU UUID (`gpu`), exact `model`, `lease` holder UUID, `enabled`, `admitted`, and `expiresAt` in epoch milliseconds. The probe checks the matching unexpired PostgreSQL lease. Stage 0B supplies the live controller.
- Cloud dispatch requires an explicit comma-separated `CORTEX_PROBE_DESTINATIONS` allowlist, the catalog credential, a positive workspace ceiling in `CORTEX_PROBE_DAILY_USD`, and `CORTEX_PROBE_ROUTE_USD` as a JSON object mapping route aliases to conservative worst-case USD per call. Set bounds from the deployed model pricing and task limits. OpenRouter requires both its own destination and its configured downstream. Unconfigured cloud routes stay closed.
- The ledger charges the full reservation against UTC daily limits, including ambiguous failures. It records reserved cost and provider-reported token counts. This conservative accounting can exhaust the allowance ahead of the provider bill. Pending receipts contain identifiers, a retry time, and a reason. The calling worker owns source replay. Its publication callback must recheck current selection and source versions in the supplied PostgreSQL transaction.

Add **Models & GPUs** to the Z440 UI. Show GPU UUID and name, desired state, observed model and revision, Cortex-owned VRAM, active requests, experiment reservation, last observation time and the route a new request would take. Show **Release GPU** and **Enable local model** per Cortex-managed allocation. If a model spans devices, show and operate on the entire allocation.

| Operator action | Gateway and host behavior | What the UI reports |
|---|---|---|
| Release GPU | Commit desired state **off** and advance a generation counter. Fence new local leases immediately. Drain active requests for a configurable grace period (initially 30 seconds), then cancel remaining Cortex requests. A narrowly scoped host controller unloads the identified Cortex-owned model or stops its dedicated inference service. | Show **Draining**, then **Releasing**. Show **Released by Cortex** only after the runtime confirms unload and a fresh GPU observation confirms the owned allocation is gone. Display other processes’ aggregate usage separately. |
| Enable local model | Commit desired state **on**. Check the experiment scheduler’s reservation and acquire a lease for the target UUIDs before explicitly starting the configured model. Probe the model identity, residency and task capabilities before admitting work. | Show **Waiting for experiment**, **Loading**, **Ready**, or the actionable error. A queued enable remains cancelable. Release never expires automatically. |
| Controller offline or ownership unclear | Close local admission and reconcile against the latest desired generation on reconnect. Use read-only status for externally owned runtimes. Only explicitly enrolled, dedicated Cortex allocations support unload. | Show **State unknown** or **Externally managed** with last-seen time. An operator can disable routing to an external runtime, but freeing its VRAM requires its owner. |

The host controller and experiment launcher must share an allocation lease or reservation mechanism. A one-time free-memory check leaves a race. Experiment handoff completes only after release verification. At startup or after a database restore, keep admission closed until the controller reconciles current reservations and desired state. An ordinary inference request can use an already-resident model; only explicit operator enable may load it. The controller accepts named operations on enrolled model services through a private authenticated channel. Keep arbitrary commands, host-wide process termination and the Docker socket out of the web API. Restrict mutations to operators even when catalog browsing is open. Make commands idempotent and reject stale UI revisions.

## Configure models by task

Keep the versioned baseline in the Z440 deployment's `config.yaml`. Define named routes with provider, exact model or deployment ID, accepted capabilities, context limit, downstream destinations and secret reference. Bind each task to an ordered list of those routes. In the UI, operators can inspect effective routes, reorder or disable eligible fallbacks per task and workspace, preview a change against a synthetic request, and activate or revert a version. Store overrides and audit history in Cortex PostgreSQL. Deployment allowlists and source permissions bound every override. Jobs record the configuration revision used; recheck current restrictions and the GPU switch before every dispatch.

Illustrative routing configuration. Route names are aliases; resolve them to tested model IDs and credential references during deployment.

```yaml
llm:
  tasks:
    import_relevance: { routes: [z440_json, openrouter_fast, claude_fast], output: evidence_json }
    chat_summary:     { routes: [z440_long, claude_long, openai_long], output: cited_summary }
    query_plan:       { routes: [z440_reasoning, openai_reasoning, claude_reasoning], output: plan_json }
    answer_synthesis: { routes: [z440_long, claude_long, openrouter_long], output: cited_answer }
    memory_reflect:   { routes: [z440_json], output: evidence_json }
```

Multiple local aliases may point to the same resident model if it passes the respective tests. Configure each task’s timeout, context/output budget, maximum attempts, concurrency and cloud spending ceiling. Give interactive queries priority over backfill. Keep embeddings separately pinned; changing an embedding model requires a versioned reindex. Enable Hindsight generation only when its requests carry the task and authorized bank scope through the gateway.

**Fallback algorithm.** Resolve the task profile, then intersect workspace, project and all included source policies. Skip routes with missing credentials, incompatible schemas, insufficient context, exhausted budget or an open circuit. For OpenRouter, constrain downstream destinations as well. Attempt the first eligible route. On local disable, lost residency, contention or timeout, advance within the original deadline. On provider throttling or outage, respect retry delays and temporarily suppress the failing route. Validate structured output and source citations before accepting a result; cap repair attempts within the same job budget. Never silently truncate evidence to fit a fallback. Avoid automatic replay of an already streamed answer; mark it interrupted and offer a fresh attempt. Use job and source-version keys so duplicate completions cannot publish twice.

If every route is unavailable, imports remain pending with a reason and retry time. Queries can return directly retrieved evidence with a visible partial status. Record task, route, exact model, revision, latency, usage, cost and fallback reason. Keep prompts and source bodies out of routing logs. Show the next eligible route and estimated cloud exposure before the operator releases a GPU.

## Implementation and deployment sequence

| Phase | Deliverable | Gate before enabling the next phase |
|---|---|---|
| 1. Inventory and configuration | Map GPU UUIDs, runtime ownership, model lifecycle calls and experiment reservation authority on the Z440. Add a validated route catalog and task profiles. Add ordered SQL migrations for desired state, command generations, route overrides, job attempts and leases. | Run migrations on a clean and upgraded Cortex database. Validate alias resolution, reject unsupported profiles, and prove the resolver selects no cloud destination for local-only input. |
| 2. CPU-side gateway | Add a private gateway and analysis worker to the Compose deployment, mount scoped secrets, and publish pinned release images through CI. Implement provider adapters, deadlines, quotas and idempotent commits. Start with synthetic inputs and simulated failures. | Exercise local success, unavailable model, 429, outage, malformed JSON, budget exhaustion and overlapping source restrictions. Verify the selected provider, model, reason and number of attempts for each task. |
| 3. GPU controller and UI | Install a least-privilege host service for the verified runtime, add operator endpoints and display desired versus observed state. Deploy first against a dedicated test allocation. | Release during a request, verify VRAM reclamation, reserve the GPU for an experiment, request enable during the reservation, then release the reservation and confirm local routing resumes. Repeat with duplicate clicks, stale commands, an unrelated GPU process and controller restart. |
| 4. Import canary | Route analysis of the five NURESA chats through the gateway in shadow mode. Compare local and authorized fallback models on the same labeled windows. Publish preview decisions and citations while the existing importer remains authoritative. | Review false skips, unsupported claims, exact citation resolution, latency and cost. Prove that a failed model call cannot mark a passage skipped. Enable knowledge-focused writes per project after reviewing results. |
| 5. Query rollout and operations | Enable planning, synthesis and then optional Hindsight generation independently. Display pending work, route health, cloud spend, and GPU release failures. Alert on sustained backlog or failed release. | Run a release/enable drill during active import and query traffic. Verify each task’s configured fallback and local-only queuing, then verify resumption without duplicate summaries or projections. |

Run two bug sweeps between phases: one for functional behavior and data integrity, then one for concurrency, permissions and recovery. Promote only the tested image digests and configuration revision. For rollback, disable the affected task flag, restore the preceding routing revision, stop new analysis dispatch and preserve pending work for replay. Keep the last operator GPU release in effect across rollback. Roll schema fixes forward using new migration files.
