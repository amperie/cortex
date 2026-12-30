# Packet-transfer memory pilot

Run from the Cortex checkout with Researcher installed and Node on PATH.
Set `CORTEX_URL`, `CORTEX_ACCOUNT`, and `CORTEX_TOKEN` for an instance that
permits passage reads, document imports, and evidence questions. The supplied
campaign uses the codex-w11 account's saved ingest for its prior passage and
the live database's Unassigned project for the writebacks.

```sh
python -m researcher pilots/packet-transfer/campaign.json --db /path/to/pilot.db
```

The trial result is a retrospective transcription of the supplied brief in
[Call 3](../../packet-guidance-results.md#call-3). Passage 11254 supplies the
motivation for a scrambled control. Each typed record has a stable document
identity under researcher.invalid, a reserved namespace used only for local
identification. Retrying a save updates the same Cortex document.

The last step starts a new selection from live passage search and asks Cortex
the question without passing the Researcher journal, document receipts, or
counts. Inspect the cited passages and the model's claims before accepting the
answer. A journal can resume at a failed step. Use a separate journal to repeat
a completed campaign independently.
