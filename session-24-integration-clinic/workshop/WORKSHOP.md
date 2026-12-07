# Workshop 24 — Debugging Broken Pipelines & Hardening (≈45 min)

Today is the Integration Clinic. Before Demo Day in Session 25, you hunt down three classic silent bugs planted in a search pipeline, fix each with a unit test, and measure your latency budget.

**What you will walk away with:** a hardened capstone pipeline with latency instrumentation, graceful error handling, a clean README, and one chosen polish enhancement for Demo Day.

## Setup
Inspect the three seeded bug scenarios below against your Session 23 pipeline.

## The journey

### Stop 1 — Diagnose & fix 3 seeded bugs (≈20 min)
1. **Bug A (Polarity Inversion)**: Candidate scores from L2 distance `d` were sorted descending without converting `1 / (1 + d)` or `(2 - d) / 2`. *Fix:* Convert to cosine similarity and assert `"kettle"` beats `"tent"` for query `"boil water"`.
2. **Bug B (Analyzer / Field Mismatch)**: Category filter used `match` on a multi-word category or `term` on an analyzed uppercase field (`"Electronics"` vs `"electronics"`). *Fix:* Map `category` as `keyword`, lowercase consistently, and verify with `_analyze`.
3. **Bug C (Cold-Start Reload)**: `SentenceTransformer` was instantiated inside `search()`. *Fix:* Move model loading to `__init__` and cache once.

**Checkpoint:** Latency drops from `> 1,500ms` to `< 100ms`, and NDCG@10 jumps back to `>= 0.90`.
*What you just learned: silent ranking bugs and cold-start reloads only show up when you inspect intermediate ranks and stage timings.*

### Stop 2 — Profile latency across 20 queries (≈12 min)
Run 20 varied queries (skipping query #1 warm-up), record per-stage durations, and compute `p50` and `p95` total latency. Verify `rrf` + `rerank` stay under your 100ms budget by tuning `stage1_k` (`25` vs `50`).

### Stop 3 — Hardening & homework feature plan (≈10 min)
Add graceful fallback if OpenSearch is unreachable, write a crisp capstone `README.md`, and pick **one novel feature** to showcase in Session 25:
- Synonym expansion (e.g., `"couch" → "sofa"`)
- Faceted category/price filter UI
- Live NDCG evaluation dashboard

## Expected output
```text
Clinic Audit:
  [PASS] Bug A fixed: similarity polarity verified
  [PASS] Bug B fixed: keyword filter matches strictly
  [PASS] Bug C fixed: model cached at startup
Warm Latency (20 queries): p50 = 48.2 ms, p95 = 74.6 ms (within 100ms budget)
```

## Stretch goals (optional)
- Add a query result cache (LRU dictionary) and measure `p50` latency on repeated popular queries.

## Where this leads
Your system is fast, accurate, and battle-tested. Next up is **Session 25 — Capstone Presentations**, where you demo your engine live!
