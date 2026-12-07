# Session 25 — Capstone Presentations & Course Review
> Twenty-five sessions ago, you opened a single text file line by line. Today you look across the entire map of modern Information Retrieval—and demo a hybrid, reranked, evaluated search engine you built from first principles.

## What you'll learn
- How all **25 sessions** connect across the six parts of the course
- How to present technical retrieval results clearly using **side-by-side ranked lists and NDCG**
- The **capstone grading rubric** (correctness, relevance, code quality, demo clarity)
- Where to go next: **RAG systems**, **LLM rerankers**, **click modeling**, and **multimodal search**

## Concepts

### 25.1 The complete 25-session course map

```mermaid
flowchart LR
    P1["Part I: Foundations<br/>S01–04<br/>File I/O, OS Cache, Indexing Idea"] --> P2["Part II: Lexical Retrieval<br/>S05–10<br/>Inverted Index, Boolean, TF-IDF, BM25, Eval"]
    P2 --> P3["Part III: Scale & Semantics<br/>S11–14<br/>Compression/WAND, Embeddings, Milvus/LanceDB"]
    P3 --> P4["Part IV: ML & Web<br/>S15–19<br/>Clustering, LTR, Polite Crawling, Mock Shop"]
    P4 --> P5["Part V: Production Hybrid<br/>S20–23<br/>MinHash/LSH, OpenSearch, RRF + Rerank, E2E"]
    P5 --> P6["Part VI: Capstone<br/>S24–25<br/>Clinic, Hardening, Live Demo"]
```

Every session added one essential layer:
- **Parts I–II (S01–S10)** gave you exact control over bytes, postings lists, BM25 saturation, and honest measurement (`metrics.py`).
- **Part III (S11–S14)** showed both systems efficiency (compression, skips) and dense meaning vectors (embeddings + ANN).
- **Parts IV–V (S15–S23)** taught you how real data enters an engine (polite crawling, deduplication), how ML optimizes ranking (LTR), and how modern engines fuse BM25 + vectors + cross-encoders inside OpenSearch.

Analogy: learning architecture by laying bricks first, then plumbing and wiring, then standing back to walk through the finished building. Key terms: **full-stack retrieval**, **evaluation-driven**, **hybrid architecture**, **capstone**.

### 25.2 Grading rubric & what makes a great live demo

<svg viewBox="0 0 680 170" width="100%" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="Capstone grading rubric breakdown">
  <rect width="680" height="170" rx="10" fill="#F8FAFC" stroke="#E2E8F0"/>
  <text x="340" y="30" text-anchor="middle" font-family="sans-serif" font-size="13.5" font-weight="700" fill="#0F172A">Capstone Assessment Breakdown (100%)</text>
  <rect x="40" y="54" width="600" height="40" rx="6" fill="#E2E8F0"/>
  <rect x="40" y="54" width="240" height="40" rx="6" fill="#0284C7"/>
  <text x="160" y="79" text-anchor="middle" font-family="sans-serif" font-size="12" font-weight="700" fill="#FFFFFF">40% Correctness</text>
  <rect x="282" y="54" width="178" height="40" fill="#0EA5E9"/>
  <text x="371" y="79" text-anchor="middle" font-family="sans-serif" font-size="12" font-weight="700" fill="#FFFFFF">30% Relevance (NDCG)</text>
  <rect x="462" y="54" width="118" height="40" fill="#059669"/>
  <text x="521" y="79" text-anchor="middle" font-family="sans-serif" font-size="12" font-weight="700" fill="#FFFFFF">20% Code</text>
  <rect x="582" y="54" width="58" height="40" rx="6" fill="#D97706"/>
  <text x="611" y="79" text-anchor="middle" font-family="sans-serif" font-size="12" font-weight="700" fill="#FFFFFF">10%</text>

  <text x="40" y="124" font-family="sans-serif" font-size="11.5" fill="#334155">• Correctness (40%): End-to-end pipeline runs cleanly &amp; idempotently</text>
  <text x="40" y="143" font-family="sans-serif" font-size="11.5" fill="#334155">• Relevance (30%): Measurable NDCG gain across stages + failure analysis</text>
  <text x="385" y="124" font-family="sans-serif" font-size="11.5" fill="#334155">• Code Quality (20%): Tests, types, config, README</text>
  <text x="385" y="143" font-family="sans-serif" font-size="11.5" fill="#334155">• Demo (10%): Clear 5–7 min story + 1 design choice</text>
</svg>

A memorable technical demo doesn't read source code line by line. It shows **one concrete query** (like `"warm waterproof gear for winter camping"`) across four columns—BM25, Semantic, Hybrid RRF, and Cross-Encoder Reranked—and explains *why* the winning item moved up at each stage, backed by NDCG and latency numbers.

### 25.3 Where modern IR goes next: RAG & LLM retrieval

```mermaid
flowchart LR
    Q["User Question"] --> Ret["Your Hybrid Retriever<br/>(BM25 + Vector + RRF + Rerank)"]
    Ret --> TopK["Top-5 Grounded Passages"]
    TopK --> LLM["Language Model"]
    LLM --> Ans["Cited, Grounded Answer"]
```

Every modern RAG (Retrieval-Augmented Generation) assistant, code search tool, and AI agent stands directly on the retriever you built in this course:
- **RAG Chunking & Grounding**: Choosing passage boundaries so retrieved context fits LLM token budgets without hallucinating.
- **LLM-as-Reranker / Judge**: Using language models for listwise reranking or generating synthetic `qrels` judgments.
- **Learning from Clicks**: Handling position bias (users click rank #1 more simply because it is #1) when training LTR on behavioral logs.
- **Multimodal & Cross-Lingual Search**: Mapping text and images into shared embedding spaces (e.g., CLIP) so text queries retrieve product photos directly.

Analogy: you didn't just learn how to drive one car—you learned how engines, transmissions, and steering work so you can build whatever comes next. Key terms: **RAG**, **grounding**, **listwise LLM reranking**, **multimodal search**.

## Worked example
A clean 5-minute demo runner that prints Stage-by-Stage rankings and NDCG for one showcase query:

```python
stages = {
    "BM25":       (["p-012", "p-007", "p-002"], 0.62),
    "Semantic":   (["p-002", "p-019", "p-007"], 0.78),
    "Hybrid RRF": (["p-002", "p-007", "p-012"], 0.85),
    "Reranked":   (["p-007", "p-002", "p-019"], 0.94),
}
for name, (hits, ndcg) in stages.items():
    print(f"{name:<12} top3={hits}  NDCG@10={ndcg:.2f}")
```

Actual output:
```text
BM25         top3=['p-012', 'p-007', 'p-002']  NDCG@10=0.62
Semantic     top3=['p-002', 'p-019', 'p-007']  NDCG@10=0.78
Hybrid RRF   top3=['p-002', 'p-007', 'p-012']  NDCG@10=0.85
Reranked     top3=['p-007', 'p-002', 'p-019']  NDCG@10=0.94
```

## Environment
Verify your final repository passes all tests cleanly offline before stepping up to present.

## How this connects to the workshop
In the workshop you run your final pre-demo checklist, deliver a 5–7 minute live demo comparing all four retrieval stages with your Session 24 polish feature, and review peers using the rubric.

## Common pitfalls
- **Reading code slides instead of running a live query**: Show real terminal or web results first, then explain the design choice behind them.
- **Hiding failure cases**: Showing one query where BM25 beats Semantic (e.g. an exact SKU or number) proves you genuinely understand hybrid retrieval!
- **Skipping latency numbers**: Always mention both relevance (`NDCG@10`) and speed (`p50/p95 ms`).
- **Forgetting reproducibility**: Make sure another student can run your setup and query demo with one command.

## Self-check quiz
1. Why is showing *both* a semantic win and a lexical win stronger in a demo than showing only successes?
<details><summary>Answer</summary>It demonstrates mastery of the trade-off between exact term matching and meaning matching—explaining why hybrid RRF exists in the first place.</details>

2. What four weighted dimensions make up the capstone grading rubric?
<details><summary>Answer</summary>Correctness (40%), Search Relevance / NDCG (30%), Code Quality (20%), and Demo Presentation (10%).</details>

3. Why is the retriever often the true bottleneck in a production RAG system?
<details><summary>Answer</summary>An LLM can only reason over the passages supplied to its prompt; if the retriever misses the relevant document, even the strongest LLM hallucinates or fails.</details>

4. What is "position bias" when training Learning to Rank from user clicks?
<details><summary>Answer</summary>Users disproportionately click top-ranked results simply because they are at the top of the page, not necessarily because they are the most relevant—requiring debiasing before training.</details>

5. Look back at Session 1 vs. Session 25: what single pipeline connects the entire course?
<details><summary>Answer</summary>Crawl → Parse → Index → Query → Rank → Evaluate → Hybrid + Rerank → Capstone Demo.</details>

## Next
[→ Start the final workshop](workshop/WORKSHOP.md)
