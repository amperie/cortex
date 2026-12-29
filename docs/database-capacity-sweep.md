# Z440 database performance and capacity sweep

Use the figures below for the measured corpus. For an all-source deployment, budget separately for archived files, relational data and indexes in each retained ingest, and its Hindsight bank. The 51-chat comparison run also had 300 Drive entries and 13,763 passage vectors. Dividing its total storage by 51 would attribute document storage to chats. Measure these components separately before applying a per-chat estimate to a larger deployment.


The live Cortex archive contained 10 imported chats, 2,267 turns, and 1,238,645 UTF-8 transcript bytes. Five chats were enrolled in Hindsight. They accounted for 2,019 turns and 2,018 projected documents. PostgreSQL 16 relation sizes include allocated pages. KiB, MiB and GiB use powers of 1024.

## Live storage

| Component | Size | Interpretation |
|---|---:|---|
| Cortex database on disk | 10.84 MiB | Includes PostgreSQL catalogs and database overhead |
| Cortex application relations | 3.05 MiB | 1.96 MiB of tables and auxiliary storage plus 1.09 MiB of indexes |
| Chat-related Cortex relations | 2.70 MiB | Turns, chats, digests, links, attachment metadata, Hindsight enrollment and projection receipts |
| Turns alone | 1.89 MiB | 1.39 MiB of table storage plus a 512 KiB primary-key index |
| Hindsight database on disk | 68.47 MiB | Separate from Cortex |
| Hindsight application relations | 57.36 MiB | 23.41 MiB of table storage and 33.95 MiB of indexes |
| Hindsight links alone | 33.76 MiB | Includes 24.38 MiB of indexes |

The rows above overlap within each database. There were five attachment metadata records with zero recorded payload bytes, zero stored attachment blobs, and zero standalone documents. Hindsight bank stats reported 2,125 nodes, 83,450 links, and 2,018 documents. Its relation sizes are database-wide; PostgreSQL statistics showed one bank. The bank also reported 2,125 pending consolidations and zero observations, so this measures its present state before that work adds or changes data.

## Storage per chat

Rows are anonymized and sorted by transcript size. Transcript bytes are exact. PostgreSQL shares pages between chats. To estimate physical turns storage, apportion the table by each chat's measured stored row sizes and the primary-key index by its share of turns. These estimates sum to the physical turns relation and exclude shared graph, digest, and passage indexes.

| Chat | Turns | Transcript (KiB) | Estimated turns table + index (KiB) | Hindsight enrolled |
|---|---:|---:|---:|---|
| 1 | 11 | 6.6 | 10.9 | No |
| 2 | 15 | 12.0 | 14.8 | No |
| 3 | 39 | 25.3 | 36.0 | Yes |
| 4 | 81 | 34.7 | 63.2 | No |
| 5 | 70 | 45.6 | 67.5 | No |
| 6 | 143 | 57.5 | 115.4 | Yes |
| 7 | 71 | 62.6 | 80.4 | No |
| 8 | 192 | 108.6 | 166.1 | Yes |
| 9 | 819 | 348.4 | 632.5 | Yes |
| 10 | 826 | 508.3 | 749.1 | Yes |

Mean transcript size was 121.0 KiB and median was 51.6 KiB. Mean allocated turns storage was 193.6 KiB per chat. Across all chat-related Cortex relations, the average was 276 KiB per chat. Hindsight application storage averaged 11.47 MiB per enrolled chat, heavily influenced by the two longest chats. Individual graph storage cannot reliably be assigned to a chat because links and indexes are shared.

## Passage index sizing

The live archive had no Cortex passage or embedding tables. A rolled-back temporary-table build measured the pending lexical index using the actual turn boundaries, identifiers and text. There were 2,913 passages, of which 2,912 contained non-whitespace text. A separate native scratch database measured 2,912 synthetic dense 384-dimensional vectors with the deployment's model-key primary key and cosine HNSW index.

| Additional component | MiB for current corpus |
|---|---:|
| Passage sections, source locators and indexes | 1.06 |
| Passage rows, full-text vectors and indexes | 3.58 |
| Vector rows and model-key primary key | 4.82 |
| Optional HNSW cosine index | 5.70 |
| **Total incremental Cortex footprint** | **9.46 exact / 15.16 with HNSW** |

This is one embedding revision and current source versions only. Old passage revisions, model overlap during reindexing and update churn increase usage. The vector estimate measures physical allocation with synthetic values, so it approximates a production build.

## Production scenarios

Projected steady-state primary data in GiB, assuming the same turns and passage lengths per chat. All scenarios include the Cortex archive, full-text index and pgvector. The workload variable is the percentage of **turns** projected to Hindsight. Five of ten chats in the sample accounted for roughly 89% of turns. Chat enrollment percentage alone gives a misleading forecast.

| Share of turns projected | 1,000 chats | 10,000 chats | 100,000 chats |
|---|---:|---:|---:|
| 0% | 1.1 | 11.3 | 113.1 |
| 25% | 2.7 | 26.6 | 266.4 |
| Observed mix, about 89% | 6.6 | 65.9 | 658.7 |
| 100% | 7.3 | 72.6 | 726.0 |

This revision includes exact Cortex vector search, a sparse Hindsight entity index and metadata-only model traces. It retains every semantic and temporal edge, including self-links. The original 10,000-chat estimate at the observed mix was 73.4 GiB. With the optional HNSW index, the revised estimate is 71.4 GiB. The exact-search scenario with 30% illustrative operating headroom is 85.6 GiB. These are storage scenarios; latency at 10,000 or 100,000 chats has not been qualified.

The base is 12,148,736 bytes per ten sample-sized chats. The Hindsight allowance is 58,580,992 bytes per 2,018 projected turns, including Cortex receipts. The former subtracts the optional 5,971,968-byte HNSW index from the original base; the latter subtracts the measured live sparse-index saving of 901,120 bytes and an estimated 1,261,568 bytes from reducing diagnostic payloads (a compacted replica comparison). Metadata-only collection applies to future traces when the configuration rolls out. Existing trace pages depend on retention and space reuse. If full traces continue at the measured density, add about 1.2 GiB at 10,000 chats under the observed mix. No savings from a database rebuild or speculative graph pruning are assumed.

Size MinIO originals, structured experiment data and its indexes, additional revisions/models, backups, replicas, WAL and rebuild workspace separately. Ten chats and a single bank do not establish a production growth curve; chat lengths, link density, consolidation and trace retention can change it. The PostgreSQL volume had about 277.4 GiB available at measurement time, shared with other workloads.

## Hindsight and pgvector follow-up

**Why the graph is large.** The bank had 2,125 nodes and 83,450 directed links: 41,915 temporal and 41,535 semantic. There were zero duplicate keys, 2,125 semantic self-links, and 598 equal-weight reciprocal pairs. A reciprocal edge carries direction and is not a duplicate key. The uniqueness index alone occupied about 9.48 MiB; both directional traversal indexes had recorded reads. All entity keys were null. Replacing the dense entity index with a non-null partial index reduced the live index from 888 KiB to 8 KiB. Non-null entity/FK lookup still used an index-only scan on the replica.

**Text duplication.** The configured chunks extraction mode preserved the same text in all 2,125 memory units and their source chunks. For 1,951 chunks it also matched the entire source document (688,435 repeated logical bytes). Documents, chunks and units serve source resolution, chunk lookup and retrieval respectively. The production estimate retains all three. The full-trace table also had 2,027 input payloads. The deployment config now requests metadata-only traces.

**Paired recall tests.** The comparison used an isolated Hindsight 1.4.1 runtime and restored bank, ten experiment queries, then the same ten queries with an explicit date window. Baselines were repeatable within the replica. Replica and live rankings differed before edits, so compare each candidate with its own control. In the ordinary-query control there were 94 distinct top-ten document IDs summed across queries; the date-window control had 86. Ordered lists include all returned source document IDs.

| Change on replica | Ordinary recall | Date-window recall | Decision |
|---|---|---|---|
| Reduce stored diagnostic payloads and use sparse entity index | 10/10 full lists identical; 182 unique source documents verified | Not separately isolated | Use sparse index and metadata-only trace config |
| Remove semantic self-links only, after those changes | 10/10 full lists identical | 10/10 full lists identical; 241 unique documents verified | Keep live; approximately 0.68 MiB compacted saving alone does not justify changing vendor graph generation |
| Also remove temporal links | 10/10 full lists identical | 0/10 top-ten lists identical; 56/86 baseline top-ten documents remained | Keep temporal links |
| Remove semantic edges but keep temporal edges | 0/10 top-ten lists identical; 27/94 documents remained | Not tested | Keep semantic links |

The date window covered the bank's recorded event date. Results demonstrate sensitivity to temporal links even on this narrow time distribution. Useful-retrieval preservation was measured by ranking/identity regression and exact source text; there were no human relevance labels. The live sparse-index-only change separately preserved all ten full live rankings and all 169 distinct returned source documents matched their authorized original turns. The live graph retained all 83,450 edges.

**Cortex query and index results.** Only 22 of 2,565 real 384-dimensional embeddings duplicated another vector exactly. Sharing them would add mapping complexity for less than 1% deduplication. The existing scoped plan sorted exact distances and did not use the 5,218,304-byte HNSW index. The new passage view separates the chat and document permission paths. The embedding primary key starts with passage ID for erasure and model-specific lookup. New deployments use exact search by default. Larger deployments can explicitly build [the ANN index](../deploy/passage-embeddings-ann.sql) after measuring latency and filtered recall. Reapplying the base profile preserves an existing HNSW index; removing it from an existing deployment is a separate operator decision.

Ten vector queries with 40 results each retained all 400 ranked positions, with deterministically ordered ties. Each excerpt matched the live source turn at its character offsets before and after. Fifty warm scoped SQL searches measured median/p95 of 48.06/72.17 ms initially and 30.04/46.51 ms after the view, key and index changes. These timings exclude embedding and network costs and do not isolate the speedup of any single change. The live-bank MCP test after the changes also resolved all 20 returned citations to their exact source spans.

The [Cortex migration](../src/migrations/0021_scoped_passage_lookup.sql) adds indexes for scope-specific change cutoffs, selection threads and queued jobs. PostgreSQL chose each corresponding index on 50,000-row fixtures (0.039, 0.055 and 0.082 ms respectively). The [Hindsight index script](../deploy/hindsight-sparse-entity-index.sql) checks the vendor definition before replacement and is safe to rerun on the tested version. The sparse index was applied live; the Cortex migration, exact/ANN profiles and trace configuration are repository deployment changes.

## Read performance

### Z440 production rollout

Release `exact-58a1d7174f73ac26` deployed migration 0021 and its prerequisites, exact cosine search, a loopback CPU encoder and a five-minute systemd user indexing timer. The PostgreSQL backup was restored and migrated before live cutover. The new server image needed an explicit read-permission fix for its non-root runtime, caught by the side-by-side readiness check. Hindsight restarted on its prior image with effective `llm_trace_detail=metadata`. This changes future diagnostic writes. The complete ordered document lists for ten live recall queries matched the pre-restart baselines.

The production archive contained 2,913 current passages. All 2,912 nonblank passages had embeddings; an unchanged replay indexed zero across four scopes. The vectors and primary key occupied 5,087,232 bytes. Production has no passage HNSW index. Thirty warm, scoped, exact cosine reads had a median of 42.63 ms and p95 of 44.34 ms.

The [deployed MCP verifier](../test/deployed-ranking.test.mjs) compared ten ordered results of 20 hits each with independently computed lexical, exhaustive vector, and live Hindsight rank fusion. All 200 positions and original source spans matched. Across those results, full-text contributed to 56, pgvector to 141, and Hindsight to 85. Contributions overlap. End-to-end MCP search median/p95 were 706/2,836 ms for ten queries; exact citation opening was 11.6/16.6 ms for 200 opens. The two native regression sweeps passed 30 and 31 tests, respectively, with four opt-in skips in each. The second included the browser drill; the live ranking drill ran separately on the production endpoint.

The release and its npm-installed stdio server are under `~/cortex/releases/exact-58a1d7174f73ac26` on Z440. The protected pre-cutover dump and configuration copies are under the matching `~/cortex/rollback/` directory. The encoder uses the NURESA native Python runtime and the pinned snapshot copied into `~/cortex/models/`. The two persistent units are `cortex-passage-encoder.service` and `cortex-passage-index.timer`. A rollback to the old application's ten-migration schema requires database recovery as well as changing the image. Preserve subsequent writes before any such recovery.

### Initial archive benchmark

Measured locally on the Z440 with five warm-ups and 30 measured reads per operation. Times include fetching the results into a Python PostgreSQL client. Buffer counts come from a separate warm EXPLAIN ANALYZE run.

| Operation | Median | p95 | Shared blocks hit / read |
|---|---:|---:|---:|
| Fetch and order the largest chat, 826 turns | 5.29 ms | 5.63 ms | 132 / 0 |
| Count turns for every catalog chat, 10 chats | 0.96 ms | 0.98 ms | 92 / 0 |
| Fetch one exact turn by primary key | 0.29 ms | 0.36 ms | 3 / 0 |

The exact-turn path used three cached blocks. Catalog counting touched 92 blocks for ten chats and performs a count per returned chat. Measure a paginated catalog on a larger corpus before serving the full inventory on each refresh. No production latency extrapolation follows from these warm, single-client measurements. For the next sizing checkpoint, record new turns, passages, retained versions, bank nodes and links alongside actual table and index growth, especially after consolidation.
