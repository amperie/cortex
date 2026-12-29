# Z440 phase 1 inventory

This is the original hardware and route survey. For current runtime settings and later hardware qualification, see the [controller runbook](gpu-controller.md) and [gateway configuration](llm-gateway.md).


Sample taken on 2026-12-27 at 08:40 UTC. GPU use changes independently of this inventory.

| GPU | UUID | VRAM used / total | GPU use | Observed compute owner |
|---|---|---|---|---|
| GeForce RTX 3060 | GPU-efcb87fd-5eba-cb62-46f5-ce3a84ecd552 | 0 / 12,288 MiB | 0% | None in sample |
| RTX 2000 Ada | GPU-0ba3b233-0c7f-9ea7-a2e0-b2141a30a83d | 14,441 / 16,380 MiB | 97% | NURESA transfer Python process, PID 816631 |

The personal-assistant Ollama service had no GPU device request, visible NVIDIA device, published host port or resident model. Its cached entries were an embedding model and a cloud model. It is externally owned. At the time of the survey, Cortex had no managed local runtime. The preferred candidate is a dedicated 3060 allocation with Qwen2.5 7B Instruct. Pull, startup, structured-output quality and throughput still require a dedicated allocation. The Researcher Linux guard uses nonblocking exclusive flock on `~/.researcher-execution/<GPU UUID>.lock` plus configured lock directories and checks GPU clients before launching. No shared lock covering the observed NURESA process was verified. Phase 3 must coordinate with all participating launchers and refuse admission on uncertain ownership.

The [route catalog](../../config.yaml) uses YAML. Run `node src/llm-config.mjs config.yaml` from the checkout for an offline, no-dispatch preview. Each list starts with the local model. Import relevance then prefers OpenRouter GPT-4.1 Mini (OpenAI downstream only), summaries and answers prefer Claude Haiku, and query planning prefers direct OpenAI GPT-4.1. Reflection is local-only. The limits are initial ceilings for evaluation. Provider keys, source permissions and a remaining budget must be supplied by the gateway. No provider credentials were identified by environment variable name in the running Cortex server and no provider inference was exercised.

Phase 1 verification used a disposable Z440 PostgreSQL database for a clean install and a concurrent upgrade from 0009. Lease constraints rejected disabled allocations and generation changes under an active lease. Resolver tests cover alias, capability and context validation, missing or intersecting destination permissions, and expired local admission. Inference dispatch, quota reservation, live GPU leasing and operator controls belong to subsequent phases.
