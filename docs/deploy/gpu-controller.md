# Native Z440 GPU control

On the Z440, the last collusion-answer GPU retest was blocked in the NVIDIA driver. NVIDIA workers and telemetry were waiting in kernel locks on driver 580.196.07 and kernel 6.8.0-155. The original trigger is unknown. A CPU answer verified the application path only. After an operator maintenance window, verify GPU telemetry, run the question on the local GPU, check the route and citations, and confirm ingestion is still stopped.


To serve independent requests on two GPUs, set `localRuntime.gpuMode: replicated` and list both GPU UUIDs under `localRuntime.gpus`, primary first. Each GPU must fit the full configured model and its generation workspace. The controller reserves both cards together and publishes one lease after both copies finish loading. Each free replica takes work from the shared FIFO. The batch limit applies separately to each replica. Switching local inference off drains the allocation and releases both cards. Replication is the default. Set `gpuMode: sharded` to launch one worker across the listed devices.

The host reads `/home/pablo/cortex/config.yaml`. The API container mounts the same file at `/etc/cortex/config.yaml`. Set `CORTEX_CONFIG` to select it for native processes. The API and controller read it at startup. `gpu` selects the primary card. `localRuntime` sets placement, engine, quantization, reservation directories, port and queue limits.

Set `localRuntime.maxBatchRequests` to 2 to batch queued Transformers ingestion classifications, or 1 for serial inference. An idle GPU starts its first request immediately. When the GPU frees up, consecutive ingestion requests with the same lease and output budget can share a forward pass. Each has its own prompt, attention mask, result and database commit. Interactive requests keep their FIFO position and run individually. Ollama uses a single request per generation. Cloud fallback retains the task's configured concurrency limit.

The model queue has 32 waiting places by default and a 12-second admission timeout. Workers separately upload up to `ingestion.uploadTurns` chat turns per HTTP request (default 12).

Before moving tokenized inputs to CUDA, the Transformers worker estimates workspace for the padded group from its prompt width, output budget, model dimensions, KV cache, eager attention and MLP temporaries. It compares this to free VRAM on each selected GPU after allowing `localRuntime.vramReserveMiB` (default 512). It retries a smaller group if necessary. A single request that cannot fit receives HTTP 413. Allocator fragmentation and competing GPU processes can still cause an OOM.

Start Cortex with `DATABASE_URL`, `ADMIN_TOKEN`, `WORKERS`, and `CORTEX_CONFIG` set. The API applies the GPU migrations and enrolls the catalog GPU with local inference Off by default. Sign in with the administrator token to open **Models & GPUs**. The switch changes the desired state. **Ready** and **Released by Cortex** report observed state. A disconnected controller shows **Awaiting controller**.

Run `python deploy/gpu-controller.py` on Linux as the account sharing the experiment reservation files. Its Python environment needs PyYAML, psycopg 3 and access to `nvidia-smi`. Use a dedicated database login with read access to GPU control and write access to the GPU lease and observation tables. The controller never needs a cloud credential. Give it these settings:

| Setting | Value |
|---|---|
| `DATABASE_URL`, `CORTEX_CONFIG` | Same Cortex database and validated catalog as the API |
| `localRuntime.modelPython` | Python executable with CUDA PyTorch and Transformers |
| `localRuntime.ollamaBinary`, `localRuntime.ollamaCache` | Optional Ollama executable and weights cache. The controller starts its own loopback server. |
| `localRuntime.lockDirs` | List of existing lock directories used by launchers for this GPU. On the qualified Z440 these were `~/.researcher-execution:~/.nsr-execution` |
| `localRuntime.port` | Dedicated loopback port, default 48931 |
| `localRuntime.drainSeconds` | Grace period for admitted requests, default 30 seconds |

Set the dispatcher's `CORTEX_LEASED_CHAT_URL` to the controller's loopback `/v1/chat/completions` endpoint. Use the database-backed allocation reader. On Enable, the controller acquires all enrolled locks, checks for external compute, loads the model into a dedicated process, probes generation, and checks its PID's VRAM before issuing short-lived leases. On Off, the API revokes admission in the desired-state transaction. The controller drains or cancels its worker, verifies that its PID has disappeared from GPU telemetry, then releases the experiment locks. Off persists across restarts. Cloud fallback still requires the task’s configured grants and budget.

## Reproduce the host drill

The local route's `model` is a Hugging Face repository ID. Use `localRuntime.repository` when the GGUF distribution lives in a different repository from the original weights. A repository can publish multiple quantizations. For example, this catalog section selects a particular GGUF variant:

```json
"localRuntime": {
  "engine": "ollama",
  "repository": "bartowski/microsoft_Phi-4-mini-instruct-GGUF",
  "quantization": "Q4_K_M",
  "gpus": ["GPU-efcb87fd-5eba-cb62-46f5-ce3a84ecd552"],
  "queueSize": 32,
  "queueSeconds": 12
}
```

Set the catalog's `gpu` and the first UUID in `gpus` to the chosen primary GPU. Append the second UUID to reserve both and request model spreading. The controller acquires experiment locks for every selected GPU before launching. Verify placement on each card with `nvidia-smi`. Turning inference off revokes the lease and prevents waiting requests from running.

For Transformers checkpoints (including safetensors), use `engine: "transformers"` and an optional Hugging Face commit in `revision`. The default `auto` honors a checkpoint's embedded quantization and otherwise loads FP16. Set `fp16`, `int8`, or `int4` for ordinary weights. The low-bit modes need bitsandbytes and Accelerate in the model environment. Multi-GPU Transformers uses Accelerate's balanced device map. Model downloads require Hub connectivity on the first load. Apply catalog changes to the API and controller together.

### Z440 qualification

On the RTX 2000 Ada, the FP16 Phi model completed 0.501 ingestion requests/s at cap 1 and 0.765/s at cap 2. Interactive p95 under a mixed burst fell from 17.957 to 13.770 seconds. Peak card memory sampled every 100 ms rose from 7,477 to 7,489 MiB. There were 40 ingestion-only measurements and 15 interactive measurements per cap. At cap 2, 30 of the 40 ingestion requests ran in pairs. The benchmark allows 180 seconds in the queue to measure the tail. Reproduce it on an idle GPU with `CORTEX_CONFIG=/home/pablo/cortex/config.yaml python3 deploy/benchmark-local-batch.py GPU-<uuid>`.

Phi-4-mini-instruct GGUF Q4_K_M generated an uncached topic description on the RTX 3060 during ingestion. Switching Off with three requests in flight returned HTTP 200 for the admitted request and HTTP 403 for both waiters. Reusing the old lease returned HTTP 403 and observed Cortex VRAM stayed at zero. On the two-card allocation, Qwen2.5-1.5B-Instruct GGUF Q4_K_M served both concurrent clients. Its runner used 794 MiB on the RTX 3060 and 1,016 MiB on the RTX 2000 Ada. Native Transformers Phi also generated responses in 4-bit and 8-bit modes on the Ada, using 3,418 and 4,712 MiB respectively in that test. These are workload observations, not capacity limits.

Use a dedicated native test deployment and a disposable PostgreSQL database. Start the API and controller and set the allocation Off before the drill. Set `CORTEX_HANDOFF_DRILL=1`, `PORT`, `ADMIN_TOKEN`, the controller settings above, and optionally `CORTEX_PLAYWRIGHT_MODULE` to an installed Playwright module. With headless Chromium installed, run `node --test test/gpu-handoff.test.mjs`.

The fixture signs in through Chromium, loads the real model, submits inference, switches Off, and compares GPU telemetry. A separate process acquires the experiment locks and performs a CUDA matrix multiplication. The fixture requests On while the experiment owns the allocation, then verifies local inference resumes when the experiment exits. Cloud fallback uses a loopback OpenAI-compatible test provider with a synthetic credential.
