# Native Z440 GPU control

Start Cortex with `DATABASE_URL`, `ADMIN_TOKEN`, `WORKERS`, and `CORTEX_LLM_CONFIG` set. The API applies the GPU migrations and enrolls the catalog GPU with local inference Off by default. Sign in with the administrator token to open **Models & GPUs**. The switch changes the desired state. **Ready** and **Released by Cortex** report observed state. A disconnected controller shows **Awaiting controller**.

Run `python deploy/gpu-controller.py` on Linux as the account sharing the experiment reservation files. Its Python environment needs psycopg 3 and access to `nvidia-smi`. Use a dedicated database login with read access to GPU control and write access to the GPU lease and observation tables. The controller never needs a cloud credential. Give it these settings:

| Setting | Value |
|---|---|
| `DATABASE_URL`, `CORTEX_LLM_CONFIG` | Same Cortex database and validated catalog as the API |
| `CORTEX_MODEL_PYTHON` | Python executable with CUDA PyTorch and Transformers |
| `CORTEX_MODEL_SNAPSHOT` | Operator-verified local snapshot directory of the catalog's local model, pinned to the intended revision |
| `CORTEX_GPU_LOCK_DIRS` | Colon-separated existing lock directories used by launchers for this GPU. On the qualified Z440 these were `~/.researcher-execution:~/.nsr-execution` |
| `CORTEX_GPU_PORT` | Dedicated loopback port, default 48931 |
| `CORTEX_DRAIN_SECONDS` | Grace period for admitted requests, default 30 seconds |

Set the dispatcher's `CORTEX_LEASED_CHAT_URL` to the controller's loopback `/v1/chat/completions` endpoint. Use the database-backed allocation reader. On Enable, the controller acquires all enrolled locks, checks for external compute, loads the model into a dedicated process, probes generation, and checks its PID's VRAM before issuing short-lived leases. On Off, the API revokes admission in the desired-state transaction. The controller drains or cancels its worker, verifies that its PID has disappeared from GPU telemetry, then releases the experiment locks. Off persists across restarts. Cloud fallback still requires the task’s configured grants and budget.

## Reproduce the host drill

Use a dedicated native test deployment and a disposable PostgreSQL database. Start the API and controller and set the allocation Off before the drill. Set `CORTEX_HANDOFF_DRILL=1`, `PORT`, `ADMIN_TOKEN`, the controller settings above, and optionally `CORTEX_PLAYWRIGHT_MODULE` to an installed Playwright module. With headless Chromium installed, run `node --test test/gpu-handoff.test.mjs`.

The fixture signs in through Chromium, loads the real model, submits inference, switches Off, and compares GPU telemetry. A separate process acquires the experiment locks and performs a CUDA matrix multiplication. The fixture requests On while the experiment owns the allocation, then verifies local inference resumes when the experiment exits. Cloud fallback uses a loopback OpenAI-compatible test provider with a synthetic credential.
