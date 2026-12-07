# Workshop 23 — End-to-End Hybrid Search Pipeline (≈45 min)

This is the capstone integration build. You take a pre-scaffolded pipeline and wire together every component you mastered across the course: product loading (S19), deduplication (S20), semantic vector indexing (S14), OpenSearch bulk indexing (S21), RRF + cross-encoder reranking (S22), and metrics evaluation (S10).

**What you will walk away with:** a single runnable end-to-end hybrid search application with `config.json`, idempotent indexing, stage latency logging, and side-by-side ranked terminal output.

## Setup
Check that `datasets/fallback_products.json` (or S19 `products.json`), `metrics.py` (from S10), and the OpenSearch-compatible endpoint (`http://localhost:3000` or `:9200`) are reachable.

## The journey

### Stop 1 — Wire config + idempotent indexing (≈15 min)
Load `config.json` (`opensearch_url`, `index_name="products"`, `rrf_k=60`, `stage1_k=50`, `top_k=5`), load products, deduplicate canonical IDs, index vectors into `SemanticSearch`, and bulk-index into OpenSearch using explicit `_id = product["id"]`.

**Checkpoint:** Running the indexing step **twice in a row** reports `OpenSearch count = 128` (or deduplicated canonical count) both times—never `256`.
*What you just learned: explicit IDs make re-indexing completely safe.*

### Stop 2 — Wire the hybrid query + rerank pipeline (≈15 min)
Implement `run_query(query, category=None, max_price=None)`:
1. Query OpenSearch BM25 (with optional `term`/`range` filters) → top 50 IDs
2. Query `SemanticSearch` (with pre-filter) → top 50 IDs
3. Fuse via RRF (`k = 60`)
4. Rerank top 25–50 candidates with the cross-encoder
5. Log latency in ms for each stage and return top `top_k`.

**Checkpoint:** Query `"affordable kitchen kettle"` with `max_price=50` prints stage timings and ranks `Wireless kettle 3 ($12.60)` at #1.
*What you just learned: splitting offline indexing from online retrieval keeps interactive queries crisp.*

### Stop 3 — Add side-by-side comparison & eval summary (≈12 min)
Display BM25 vs. Semantic vs. Hybrid+Rerank side-by-side for 3 test queries and compute NDCG@10 via `metrics.py`.

## Expected output
```text
[INDEX] Loaded 128 products -> OpenSearch (128 docs) + SemanticSearch (128 vecs)
[QUERY] "lightweight kettle for tea" (max_price=60)
  BM25: 3.1ms | Semantic: 8.4ms | RRF: 0.2ms | Rerank: 42.0ms | Total: 53.7ms
  #1  p-003  Wireless kettle 3   $12.60   [electronics]
  #2  p-008  Wireless kettle 8   $391.86  (excluded by max_price=60)
```

## Stretch goals (optional)
- Expose your end-to-end `run_query()` as a clean interactive CLI loop or web endpoint on your local search server.

## Where this leads
Your pipeline works on the happy path. In **Session 24 (Integration Clinic)**, you learn how to diagnose and harden it when real-world bugs and latency spikes strike!
