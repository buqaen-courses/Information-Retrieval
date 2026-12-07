# Session 22 — Hybrid Search & Reranking
> BM25 finds exact product codes and keywords, while embeddings find synonyms and intent. Today you combine both lanes with **Reciprocal Rank Fusion (RRF)** and then polish the shortlist with a **cross-encoder reranker**—the exact two-stage architecture behind modern production search.

## What you'll learn
- Why raw BM25 and cosine scores cannot simply be added together
- How **Reciprocal Rank Fusion (RRF)** merges two ranked lists using only rank positions
- The **two-stage retrieval funnel**: fast bi-encoder/BM25 recall → accurate cross-encoder reranking
- Evaluating lexical-only vs. hybrid vs. hybrid+rerank using Session 10's `metrics.py`

## Concepts

### 22.1 The two-stage retrieval funnel

```mermaid
flowchart TB
    Q["User Query: 'quiet travel kettle'"]
    Q --> L1["BM25 Lane (OpenSearch)<br/>Top 50 Lexical Hits"]
    Q --> L2["Semantic Lane (Vector DB)<br/>Top 50 Meaning Hits"]
    L1 --> RRF["Reciprocal Rank Fusion (Python)<br/>Merge into Top 50 Candidates"]
    L2 --> RRF
    RRF --> CE["Stage 2: Cross-Encoder Reranker<br/>ms-marco-MiniLM-L-6-v2"]
    CE --> Out["Final Top 10 Results"]
```

Searching 10 million documents with a heavy neural cross-encoder would take hours per query. Modern search solves this with a **two-stage funnel**:
- **Stage 1 (Candidate Recall)**: Run fast lexical search (BM25) and fast semantic search (kNN/ANN) in parallel to gather ~50–100 good candidates in `< 20ms`.
- **Stage 2 (Precision Reranking)**: Run an expensive, highly accurate **cross-encoder** *only* on those 50 candidates to produce the final Top 10.

Analogy: hiring for a job—first screen 500 resumes in seconds using keyword + topic filters (Stage 1), then hold deep 30-minute interviews with only the top 10 finalists (Stage 2). Key terms: **two-stage retrieval**, **candidate recall**, **precision reranking**, **funnel**.

### 22.2 Reciprocal Rank Fusion (RRF): fusing without score headaches

<svg viewBox="0 0 680 185" width="100%" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="Reciprocal Rank Fusion worked diagram">
  <rect width="680" height="185" rx="10" fill="#F8FAFC" stroke="#E2E8F0"/>
  <rect x="20" y="22" width="185" height="140" rx="8" fill="#FFFFFF" stroke="#CBD5E1"/>
  <text x="112" y="46" text-anchor="middle" font-family="sans-serif" font-size="13" font-weight="700" fill="#0369A1">BM25 Ranking</text>
  <text x="36" y="76" font-family="monospace" font-size="11.5" fill="#0F172A">#1 p-003 (score 11.4)</text>
  <text x="36" y="102" font-family="monospace" font-size="11.5" fill="#0F172A">#2 p-008 (score 9.2)</text>
  <text x="36" y="128" font-family="monospace" font-size="11.5" fill="#64748B">#3 p-012 (score 4.1)</text>

  <rect x="225" y="22" width="185" height="140" rx="8" fill="#FFFFFF" stroke="#CBD5E1"/>
  <text x="317" y="46" text-anchor="middle" font-family="sans-serif" font-size="13" font-weight="700" fill="#065F46">Vector Ranking</text>
  <text x="241" y="76" font-family="monospace" font-size="11.5" fill="#0F172A">#1 p-044 (cos 0.84)</text>
  <text x="241" y="102" font-family="monospace" font-size="11.5" fill="#0F172A">#2 p-003 (cos 0.79)</text>
  <text x="241" y="128" font-family="monospace" font-size="11.5" fill="#64748B">#3 p-019 (cos 0.71)</text>

  <line x1="418" y1="92" x2="446" y2="92" stroke="#0F172A" stroke-width="2"/>
  <polygon points="446,87 456,92 446,97" fill="#0F172A"/>

  <rect x="462" y="22" width="198" height="140" rx="8" fill="#E0F2FE" stroke="#0284C7"/>
  <text x="561" y="46" text-anchor="middle" font-family="sans-serif" font-size="13" font-weight="700" fill="#0369A1">RRF (k = 60)</text>
  <text x="476" y="76" font-family="monospace" font-size="11" fill="#0F172A">p-003: 1/61 + 1/62 = .0325</text>
  <text x="476" y="102" font-family="monospace" font-size="11" fill="#0F172A">p-044: 0    + 1/61 = .0164</text>
  <text x="476" y="128" font-family="monospace" font-size="11" fill="#0F172A">p-008: 1/62 + 0    = .0161</text>
  <text x="561" y="150" text-anchor="middle" font-family="sans-serif" font-size="11" font-weight="700" fill="#0369A1">Winner: p-003 (in BOTH!)</text>
</svg>

BM25 scores live anywhere from `0` to `25+` depending on query length. Cosine similarity lives between `-1` and `+1`. If you just add `bm25 + cosine`, BM25 bullies cosine completely!

**Reciprocal Rank Fusion (RRF)** throws away raw scores and uses **only rank position `r`** in each list:

`RRF_score(d) = sum over lists of 1 / (k + rank(d))` (typically `k = 60`).

Documents appearing near the top of **both** lists receive two strong rank contributions and jump straight to #1. Items missing from one list contribute `0` from that list. Running RRF in 10 lines of Python is simple, transparent, and avoids fragile score normalization.

Analogy: Olympic decathlon points or tournament standings—instead of adding apples (seconds) to oranges (meters), you award points for 1st, 2nd, and 3rd place in each event. Key terms: **Reciprocal Rank Fusion**, **rank position**, **`k = 60`**, **score normalization**.

### 22.3 Bi-encoder vs. Cross-encoder reranking

```mermaid
flowchart LR
    subgraph BI ["Bi-Encoder (Stage 1 — Fast)"]
        direction TB
        BQ["Query"] --> BM1["Embed q → vec(q)"]
        BD["Doc"] --> BM2["Pre-embedded vec(d)"]
        BM1 --> Dot["Single Dot Product (~0.01ms)"]
        BM2 --> Dot
    end
    subgraph CR ["Cross-Encoder (Stage 2 — Accurate)"]
        direction TB
        CQD["[CLS] Query [SEP] Document [SEP]"] --> Attn["Full Self-Attention Across Every Word Pair"]
        Attn --> Prob["Direct Relevance Score (~20ms for 50 docs)"]
    end
```

Why is a **cross-encoder** (`cross-encoder/ms-marco-MiniLM-L-6-v2`) so much smarter than a bi-encoder?
- A **bi-encoder** compresses the entire document into one 384-number vector *before ever seeing the query*. Subtle interactions—like `"not waterproof"` vs `"waterproof"`—get blurry inside one fixed vector.
- A **cross-encoder** reads `[query + document]` **together in a single transformer pass**, letting every query word attend directly to every document word. That cross-attention catches negation, word order, and fine constraints—making it the biggest relevance boost per line of code in modern IR!

Analogy: bi-encoder compares two pre-written book summaries from across the room; cross-encoder reads the exact question side-by-side with the candidate paragraph. Key terms: **bi-encoder**, **cross-encoder**, **cross-attention**, **latency budget**.

## Worked example
Fuse a BM25 list and a Semantic list in pure Python using Reciprocal Rank Fusion (`k = 60`):

```python
def rrf_fuse(ranked_lists, k=60):
    scores = {}
    for docs in ranked_lists:
        for rank, doc_id in enumerate(docs, start=1):
            scores[doc_id] = scores.get(doc_id, 0.0) + 1.0 / (k + rank)
    return sorted(scores.items(), key=lambda pair: -pair[1])

bm25 = ["p-003", "p-008", "p-012"]
semantic = ["p-044", "p-003", "p-019"]
for doc_id, score in rrf_fuse([bm25, semantic]):
    print(f"{doc_id}: {score:.4f}")
```

Actual output:
```text
p-003: 0.0325
p-044: 0.0164
p-008: 0.0161
p-012: 0.0159
p-019: 0.0159
```

## Environment
Uses pre-cached `cross-encoder/ms-marco-MiniLM-L-6-v2` (from `setup/`), OpenSearch BM25 + Session 14 `SemanticSearch`, and **Session 10's `metrics.py`** (copied verbatim).

## How this connects to the workshop
In the workshop you build `hybrid_search.py`: fetching BM25 + semantic candidates separately, fusing with RRF in Python, reranking top-50 candidates with the cross-encoder, and measuring all four setups (BM25, Semantic, RRF, RRF+Rerank) with `metrics.py`.

## Common pitfalls
- **Adding raw BM25 and cosine scores directly**: Because BM25 ranges `0..20` and cosine ranges `0..1`, raw addition essentially ignores the semantic lane. Always use RRF or careful min-max normalization.
- **Running the cross-encoder over the entire corpus**: Cross-encoders scale as `O(N)` neural forward passes per query—keep Stage 2 strictly to the top 20–50 candidates.
- **Passing only `doc_id` instead of full text to the cross-encoder**: The cross-encoder needs `(query, f"{name}. {description}")` pairs.
- **Re-implementing NDCG differently from Session 10**: Copy Session 10's `metrics.py` directly so every stage's numbers stay strictly comparable.

## Self-check quiz
1. Why can't you run a cross-encoder directly across 1,000,000 documents per query?
<details><summary>Answer</summary>Unlike a bi-encoder, a cross-encoder cannot pre-compute document vectors; it must run a full transformer forward pass jointly on every <code>(query, document)</code> pair at query time.</details>

2. What information does Reciprocal Rank Fusion (RRF) need from each search lane?
<details><summary>Answer</summary>Only each document's ordinal rank position (1st, 2nd, 3rd, ...), completely ignoring incompatible raw score scales.</details>

3. What does the constant `k = 60` do in `1 / (k + rank)`?
<details><summary>Answer</summary>It smooths out extreme drops between rank #1 and #2 so high ranks stay balanced across lanes while still strongly rewarding items that appear near the top of multiple lists.</details>

4. How does a two-stage retrieval pipeline balance speed and relevance?
<details><summary>Answer</summary>Stage 1 uses fast BM25 + ANN vector search for high recall over millions of items in milliseconds; Stage 2 uses a slower cross-encoder on just the top ~50 candidates for high precision.</details>

5. Which artifact from Session 10 ensures your evaluation numbers stay honest?
<details><summary>Answer</summary>Copying <code>metrics.py</code> directly into the workshop without altering its NDCG/MRR/P@k math.</details>

## Next
[→ Start the workshop](workshop/WORKSHOP.md)
