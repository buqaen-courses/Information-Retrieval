# Session 16 — Learning to Rank (LTR)
> BM25 looks at term frequency and document length. Embeddings look at semantic similarity. What if you also know a product's price, rating, popularity, and title match? Today you teach a machine learning model to combine all of those signals and optimize NDCG directly.

## What you'll learn
- Why hand-tuning weights (`0.6 * bm25 + 0.4 * semantic`) hits a wall
- The three LTR paradigms: **pointwise**, **pairwise**, and **listwise**
- How to engineer ranking features for `(query, document)` pairs
- How **LambdaMART / LightGBM `lambdarank`** optimizes **NDCG** (using Session 10's `metrics.py`)

## Concepts

### 16.1 The LTR pipeline: features in, ranked list out

```mermaid
flowchart LR
    Q["Query + Top-100 Candidates"] --> FE["Feature Extractor<br/>per (query, doc) pair"]
    subgraph F ["Feature Vector x(q, d)"]
        direction TB
        F1["BM25 Title & Body Score"]
        F2["Cosine Embedding Similarity"]
        F3["Exact Term Overlap Ratio"]
        F4["Doc Length / Popularity / Price"]
    end
    FE --> F --> M["LightGBM Ranker<br/>(LambdaMART)"] --> R["Re-ordered Top-10<br/>Maximizing NDCG@10"]
```

A real search engine rarely relies on a single formula. An e-commerce site cares about BM25 relevance, semantic match, exact brand match, price, stock availability, and historical clicks—all at once. Trying to hand-write `score = 0.7*bm25 + 0.2*sim + 0.1*log(clicks)` breaks quickly because signals have different scales and interact in non-linear ways.

**Learning to Rank (LTR)** treats ranking as a supervised ML problem: for every candidate `(query, doc)` pair, you build a small feature vector, and a gradient-boosted decision tree model learns how to combine them from judged examples (`qrels`) or click logs.

Analogy: hiring an admissions committee instead of one rigid formula—GPA, test scores, essays, and projects are weighed together based on past successful outcomes. Key terms: **Learning to Rank**, **feature vector**, **ranking signal**, **gradient boosting**.

### 16.2 Pointwise, Pairwise, and Listwise ranking

```mermaid
flowchart TB
    subgraph P1 ["1. Pointwise"]
        A1["Input: 1 doc (q, d1)"] --> B1["Predict score 0..2<br/>Ignores other docs in list"]
    end
    subgraph P2 ["2. Pairwise"]
        A2["Input: pair (d1, d2)"] --> B2["Predict: should d1 beat d2?<br/>Matches relative ordering"]
    end
    subgraph P3 ["3. Listwise (LambdaMART)"]
        A3["Input: full query list [d1..dn]"] --> B3["Optimizes NDCG directly<br/>Top swaps weighted heaviest"]
    end
```

There are three ways to train a ranking model, and each fixes the previous one's blind spot:
- **Pointwise**: Predict the relevance grade (`0`, `1`, or `2`) of each document independently, like standard regression. Problem: getting rank #99 vs #100 wrong costs the same as getting rank #1 vs #2 wrong.
- **Pairwise**: Take two documents for the same query and train a classifier on "should A rank above B?" Better, because ranking *is* relative ordering—but a query with 100 relevant docs generates thousands of pairs and swamps a query with 2 docs.
- **Listwise (LambdaMART)**: Look at the entire ranked list for a query at once and scale every pairwise gradient by **how much swapping those two docs changes NDCG**. Swapping position #1 and #2 moves the needle massively; swapping #48 and #49 barely matters.

Analogy: pointwise grades each runner's finish time alone; pairwise checks who beat whom in 1-on-1 races; listwise awards Olympic medals where 1st vs. 2nd matters far more than 18th vs. 19th. Key terms: **pointwise**, **pairwise**, **listwise**, **LambdaMART**.

### 16.3 Feature engineering & the `group` array

<svg viewBox="0 0 680 185" width="100%" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="LTR group boundaries in LightGBM">
  <rect width="680" height="185" rx="10" fill="#F8FAFC" stroke="#E2E8F0"/>
  <rect x="24" y="24" width="200" height="136" rx="8" fill="#E0F2FE" stroke="#0284C7"/>
  <text x="124" y="48" text-anchor="middle" font-family="sans-serif" font-size="13" font-weight="700" fill="#0369A1">Query q01 (group=4)</text>
  <text x="40" y="74" font-family="monospace" font-size="11.5" fill="#0F172A">row 0: [bm25, tf, len] y=2</text>
  <text x="40" y="96" font-family="monospace" font-size="11.5" fill="#0F172A">row 1: [bm25, tf, len] y=1</text>
  <text x="40" y="118" font-family="monospace" font-size="11.5" fill="#0F172A">row 2: [bm25, tf, len] y=0</text>
  <text x="40" y="140" font-family="monospace" font-size="11.5" fill="#0F172A">row 3: [bm25, tf, len] y=0</text>

  <rect x="246" y="24" width="200" height="136" rx="8" fill="#ECFDF5" stroke="#059669"/>
  <text x="346" y="48" text-anchor="middle" font-family="sans-serif" font-size="13" font-weight="700" fill="#065F46">Query q02 (group=3)</text>
  <text x="262" y="74" font-family="monospace" font-size="11.5" fill="#0F172A">row 4: [bm25, tf, len] y=2</text>
  <text x="262" y="96" font-family="monospace" font-size="11.5" fill="#0F172A">row 5: [bm25, tf, len] y=0</text>
  <text x="262" y="118" font-family="monospace" font-size="11.5" fill="#0F172A">row 6: [bm25, tf, len] y=1</text>

  <rect x="468" y="48" width="188" height="88" rx="8" fill="#FFFFFF" stroke="#CBD5E1"/>
  <text x="562" y="76" text-anchor="middle" font-family="sans-serif" font-size="12.5" font-weight="700" fill="#0F172A">group = [4, 3]</text>
  <text x="562" y="98" text-anchor="middle" font-family="sans-serif" font-size="11.5" fill="#475569">Never compare row 0 (q01)</text>
  <text x="562" y="116" text-anchor="middle" font-family="sans-serif" font-size="11.5" fill="#475569">against row 4 (q02)!</text>
</svg>

When training `LGBMRanker(objective="lambdarank")`, you pass a third input alongside `X` (features) and `y` (labels): **`group`**, a list telling the model how many rows belong to each query. Without `group`, LightGBM would compare a document for `"kettle"` against a document for `"football"`—which makes zero sense!

Analogy: scoring gymnastics—scores are ranked only *within* each event (`vault`, `rings`), never comparing a vault score directly to a rings score. Key terms: **query group**, **NDCG@10**, **query-document features**, **split by query**.

## Worked example
Train a minimal LightGBM `lambdarank` model across two query groups (`[3, 3]`) and score a new candidate list:

```python
import lightgbm as lgb
import numpy as np

# Features: [bm25_score, exact_title_match, doc_length]
X = np.array([
    [4.2, 1, 12], [2.1, 0, 40], [0.5, 0, 80],   # q1 (3 docs)
    [3.8, 1, 15], [3.5, 0, 20], [1.0, 0, 60],   # q2 (3 docs)
])
y = np.array([2, 1, 0,  2, 1, 0])
ranker = lgb.LGBMRanker(objective="lambdarank", n_estimators=20, min_child_samples=1, verbose=-1)
ranker.fit(X, y, group=[3, 3])
print("Predicted scores:", [round(float(s), 3) for s in ranker.predict(X[:3])])
```

Expected output shape (top doc scores highest):
```text
Predicted scores: [0.892, 0.145, -0.741]
```

## Environment
Assumes `lightgbm`, `numpy`, and Session 10's `metrics.py` (copied into `workshop/`—never reimplemented) are available in your local environment.

## How this connects to the workshop
In the workshop you copy Session 10's `metrics.py`, compute 5 ranking features per `(query, doc)` pair across `datasets/corpus/` and `datasets/qrels.json`, train `LGBMRanker`, and compare held-out NDCG@10 against the pure BM25 baseline.

## Common pitfalls
- **Splitting train/test by rows instead of by query**: Putting 3 docs from `q01` in train and 2 docs from `q01` in test leaks query structure and breaks `group` boundaries. Always split *whole queries* into train and test.
- **Forgetting `group` sums to `len(X)`**: `sum(group)` must equal `X.shape[0]`, and rows must be sorted so each query's candidates sit contiguously.
- **Re-implementing NDCG differently from Session 10**: Always reuse `metrics.py` from Session 10 so BM25, semantic, and LTR scores are compared on identical math.
- **Training on circular single-signal features**: Remember Session 10's finding—if `qrels` only grades term overlap and your only feature is term overlap, every ranker ties. Add length, title/first-line, and IDF signals.

## Self-check quiz
1. Why can a linear hand-tuned blend like `0.5 * bm25 + 0.5 * cosine` underperform a tree-based LTR model?
<details><summary>Answer</summary>Tree models like LightGBM automatically learn non-linear thresholds and feature interactions (e.g. boosting exact title matches only when the query is short) directly from judged data.</details>

2. What is the key difference between pairwise LTR and listwise LambdaMART?
<details><summary>Answer</summary>Pairwise treats every misordered pair equally, while LambdaMART weights each pair's gradient by how much swapping them improves list-level NDCG, focusing on top positions.</details>

3. What does the `group` array tell `LGBMRanker`?
<details><summary>Answer</summary>It specifies how many consecutive rows in `X` and `y` belong to each query so comparisons and NDCG gradients are computed strictly within each query.</details>

4. Why must you split train and test sets *by query* rather than randomly shuffling rows?
<details><summary>Answer</summary>Shuffling rows scatters a single query's candidates across train and test, breaking group structure and leaking query-specific signal into evaluation.</details>

5. Which Session 10 artifact must be copied into this workshop for evaluation?
<details><summary>Answer</summary>Session 10's `metrics.py` (`ndcg_at_k`, `mrr`, `precision_at_k`, `map_score`), ensuring consistent apples-to-apples evaluation against BM25.</details>

## Next
[→ Start the workshop](workshop/WORKSHOP.md)
