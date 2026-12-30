# Source time in Cortex

Open **Queries → Browse knowledge → Timeline**. Choose a project, a saved topic, or a frozen selection. Each result identifies its source, event date, precision and date basis. Open a source to inspect its text or structured payload. Use the cursor for the next page. **Include project-wide date coverage** counts dated events by source type and basis across the selected projects, independently of the search terms and date range.

MCP clients call `memory_search_passages` with `strategy: "timeline"`. For example, the following finds events in March that Cortex already knew about by April 15. Remove `knownBy` to include later imports. Choose `order: "newest"` to look for recent work.

```json
{
  "strategy": "timeline",
  "eventFrom": "2025-03-01T00:00:00Z",
  "eventBefore": "2025-04-01T00:00:00Z",
  "knownBy": "2025-04-15T23:59:59Z",
  "order": "oldest"
}
```

## The two clocks

`event_time` dates the source. `first_observed_at` dates Cortex's observation of that source version or passage section. `time_basis` explains the origin of the event date. `time_precision` distinguishes an instant from a calendar year, month or day. Partial dates match overlapping ranges. The start of a month displayed in the API represents that month and establishes no order among events known only to the same month. `eventFrom` is inclusive and `eventBefore` is exclusive. Calendar boundaries use UTC.

| Source | Primary date and fallback |
| --- | --- |
| Codex, ChatGPT and Claude | Native message date when available. Exported creation and update times are stored separately when supplied. Attachments inherit the parent turn date. Undated imported turns can use the source file's creation time, followed by first observation. |
| MLflow | Run start or the first recorded metric sample. Run end and the full series of timestamped samples remain in the source payload. |
| Mongo state | BSON ObjectId generation time when the connector supplies it. This dates creation of the object, independently of a later experiment or modification. |
| Papers and articles | Saved arXiv revision or publication date. The web clipper reads declared publication metadata. A manual import can supply a publication date. |
| PDFs | A supplied source date takes precedence over a usable embedded creation date. |
| Drive | The revision's modified time, followed by the file's creation time. Both are retained when supplied. |
| Watched Markdown | An explicit front matter date takes precedence. For an undated file, use its filesystem creation time when consistent with the scan history. Preserve it through edits and renames inside the monitored root. If creation time is unavailable or predates the last complete scan of a newly arriving file, use first observation. Modification time is never substituted for folder arrival. |
| Undated sources | Earliest available observation, labeled `first_seen`. This is an upper bound on when the content could have originated. |

The investigation planner can request chronological or recent events. Guidance, discovery and maintenance receive source dates alongside evidence. A timestamp can support an ordering. Adoption, replacement and causal claims still require content evidence. Ordinary passage search retains relevance ordering. Current permissions and erasures apply to historical queries too.

## Existing databases

The server migrates its live database. The existing catalog reconciliation worker migrates initialized saved ingests and refreshes Hindsight in batches. Retained Hindsight IDs stay stable when corrected date metadata is sent again. The SQL timeline works independently of Hindsight availability.

Stored chat dates, run times, metric histories, archived Markdown front matter and saved arXiv metadata are immediately usable after migration. The first post-upgrade chat-worker scan checks its source files for timestamps older versions omitted. Drive refreshes missing date metadata on its next sync. For a PDF whose only creation date is inside the archived original, replay that PDF to read its metadata. Recapture a web article if only the original page still has its publication date. Saved ingests without the original metadata retain a labeled fallback until those specific sources are refreshed.

An exact arrival that occurred before monitoring and left no reliable timestamp cannot be recovered by another import. Date-only corrections made after upgrading retain their history for known-by queries. Older date corrections without surviving versions cannot be reconstructed.
