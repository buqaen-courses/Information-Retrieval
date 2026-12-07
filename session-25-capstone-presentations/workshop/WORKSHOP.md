# Workshop 25 — Capstone Demo Day & Pre-Flight Checklist (≈45 min)

Congratulations—you have built every piece of a modern search engine from raw text I/O up to hybrid semantic reranking. Today you finalize your demo script, verify every metric, and present your engine in 5–7 minutes.

**What you will walk away with:** a portfolio-ready search repository, a crisp 4-stage live demo, and peer/instructor rubric feedback.

## Setup
Run your end-to-end pipeline one final time from a fresh state to verify idempotency and warm query timing before presenting.

## The journey

### Stop 1 — Pre-demo checklist (≈10 min)
Confirm all five checks pass:
1. Repository `README.md` clearly lists run commands and architecture.
2. Idempotent indexing produces consistent document counts (`128` or canonical count).
3. Four-way comparison (`BM25`, `Semantic`, `Hybrid RRF`, `Hybrid + Rerank`) prints cleanly with `metrics.py` NDCG@10.
4. Your Session 24 polish feature (synonym expansion, filter UI, or eval dashboard) works live.
5. `p50` and `p95` query latency are measured and ready to quote.

### Stop 2 — 5–7 minute demo script (≈25 min)
Structure your presentation in four tight acts:
1. **The Problem & Architecture (1 min)**: Show the end-to-end flow (`crawl → dedup → OpenSearch + Vector DB → RRF → Cross-Encoder`).
2. **Live Query Walkthrough (2.5 min)**: Run one meaning-heavy query and one exact-term query, showing how the top-5 ordering shifts across all 4 stages.
3. **Evaluation & Latency (1.5 min)**: Share your NDCG@10 table and `p50/p95` latency budget.
4. **One Proud Design Decision + Polish Feature (1–2 min)**: Explain one tricky bug you caught (or your Session 24 novel feature) and answer questions.

### Stop 3 — Peer rubric & retrospective (≈10 min)
Score demos against the 100-point rubric:
- **40 pts** — End-to-end correctness & idempotency
- **30 pts** — Search relevance (`NDCG@10`, failure analysis)
- **20 pts** — Code quality, tests, and documentation
- **10 pts** — Clear, concise demo delivery

## Expected output
```text
=== CAPSTONE DEMO: "lightweight waterproof gear" ===
BM25         NDCG@10=0.71 | Top-1: p-012
Semantic     NDCG@10=0.83 | Top-1: p-007
Hybrid RRF   NDCG@10=0.88 | Top-1: p-007
Reranked     NDCG@10=0.94 | Top-1: p-007
Warm Latency: p50=46.1ms | p95=72.8ms | Polish feature: category filter + synonym expansion
```

## Stretch goals (optional)
- Connect your hybrid retriever as the retrieval step of a local RAG question-answering script over your product catalog.

## Where this leads
You now own the complete engineering stack behind modern search, vector databases, and RAG retrieval. Keep building!
