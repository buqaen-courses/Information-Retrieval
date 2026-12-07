# Workshop 22 — Hybrid RRF + Cross-Encoder Reranking (≈45 min)

Today you wire together the best of both worlds: lexical precision from OpenSearch BM25, semantic recall from embeddings, Python Reciprocal Rank Fusion, and a cross-encoder reranker—then prove with Session 10's `metrics.py` which combination wins.

**What you will walk away with:** a working `hybrid_search.py` pipeline and a side-by-side relevance comparison table across 4 retrieval strategies (BM25, Semantic, Hybrid RRF, Hybrid + Cross-Encoder).

## Setup
Copy `session-10-evaluation/workshop/solution/metrics.py` into `workshop/`. Ensure the `products` index is loaded in the OpenSearch endpoint (`http://localhost:3000` or `:9200`) and `datasets/fallback_products.json` is available.

## The journey

### Stop 1 — Fetch BM25 & Semantic candidates independently (≈12 min)
Write two helper functions for a query `q`:
- `fetch_bm25(q, top_k=50)`: queries OpenSearch (`match` across `name` and `description`) and returns ordered `[doc_id, ...]`.
- `fetch_semantic(q, top_k=50)`: queries Session 14's `SemanticSearch` and returns ordered `[doc_id, ...]`.

**Checkpoint:** On `"warm camping shelter"`, `fetch_semantic` ranks tents high even when `"shelter"` is absent, while on `"Wireless kettle 3"`, `fetch_bm25` locks onto the exact name.
*What you just learned: neither lane dominates every query—each covers the other's blind spot.*

### Stop 2 — Implement RRF fusion + Cross-Encoder reranking (≈15 min)
Fuse the two lists using `rrf_fuse([bm25_ids, sem_ids], k=60)` to select the top 50 candidates, then score `(query, doc_text)` pairs with `CrossEncoder("cross-encoder/ms-marco-MiniLM-L-6-v2", local_files_only=True)` and re-sort descending.

**Checkpoint:** Reranking 50 candidates completes in `< 1s` on CPU and promotes the best contextual match to rank #1.
*What you just learned: Stage 1 supplies fast recall; Stage 2 supplies joint query-document precision.*

### Stop 3 — Build the 4-way evaluation table (≈12 min)
Evaluate all 4 methods (`BM25`, `Semantic`, `Hybrid RRF`, `Hybrid + Rerank`) over a set of test queries with graded judgments using `ndcg_at_k` and `mrr` from `metrics.py`.

## Expected output
```text
Strategy              Mean MRR   Mean NDCG@10
--------------------  --------   ------------
BM25 only             0.7500     0.7812
Semantic only         0.7917     0.8104
Hybrid (RRF k=60)     0.8750     0.8690
Hybrid + Reranker     0.9583     0.9345
```

## Stretch goals (optional)
- Test tuning `k` (`k=10` vs `k=60` vs `k=100`) in RRF and see how much rank #1 sensitivity changes.

## Where this leads
You now have every core piece of a modern search engine working individually. In **Session 23**, you assemble them into one clean, config-driven, idempotent end-to-end application.
