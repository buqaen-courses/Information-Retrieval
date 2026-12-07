# Workshop 16 — Training LightGBM `lambdarank` (≈45 min)

Today you build a real Learning to Rank pipeline over the course corpus. You will extract features for `(query, doc)` pairs, train a `lambdarank` gradient-boosted model, and measure with Session 10's `metrics.py` whether it beats pure BM25 on held-out queries.

**What you will walk away with:** a working `ltr.py` trainer + evaluator, feature importance inspection, and an NDCG@10 comparison table (BM25 vs. LTR).

## Setup
Copy `session-10-evaluation/workshop/solution/metrics.py` into `workshop/` (per the course continuity rule, reuse it verbatim—do not re-implement NDCG). Use `datasets/corpus/` and `datasets/qrels.json`.

## The journey

### Stop 1 — Build `(query, doc)` feature rows (≈15 min)
For each query in `datasets/qrels.json`, gather candidate documents (all judged docs plus a few sampled negatives) and compute 5 numeric features per `(q, d)` pair:
1. `bm25_score` (from Session 8 formula)
2. `query_term_coverage` (fraction of query words present in doc)
3. `exact_first_line_hits` (matches in the document's opening line/title)
4. `doc_length` (total token count)
5. `sum_idf` (sum of IDF weights of matched terms)

Split the 10 queries cleanly: **first 7 queries → train**, **last 3 queries → test**, recording `train_groups` and `test_groups`.

**Checkpoint:** `sum(train_groups) == len(X_train)` and `sum(test_groups) == len(X_test)`.
*What you just learned: LTR models operate on tabular `(query, doc)` feature rows grouped strictly by query.*

### Stop 2 — Fit `LGBMRanker(objective="lambdarank")` (≈12 min)
Train the ranker on `(X_train, y_train, group=train_groups)`:

```python
import lightgbm as lgb

ranker = lgb.LGBMRanker(
    objective="lambdarank",
    metric="ndcg",
    ndcg_eval_at=[10],
    n_estimators=50,
    learning_rate=0.05,
    num_leaves=15,
    random_state=42,
)
ranker.fit(X_train, y_train, group=train_groups)
```

**Checkpoint:** `ranker.predict(X_test)` outputs one float score per test `(query, doc)` pair.
*What you just learned: LightGBM handles all listwise NDCG gradient math automatically once `group` is passed.*

### Stop 3 — Evaluate NDCG@10 vs. BM25 (≈15 min)
For each held-out test query, sort candidate doc IDs by (a) raw `bm25_score` and (b) `ranker.predict(...)`, then score both lists with `ndcg_at_k(..., k=10)` from `metrics.py`. Print a side-by-side results table and feature importances.

## Expected output
```text
Model        Mean NDCG@10 (test queries)   Mean P@10
-----------  ---------------------------   ---------
BM25         0.8421                        0.7667
LambdaMART   0.9104                        0.8333

Top features: bm25_score (42%), exact_first_line_hits (28%), query_term_coverage (18%)
```

## Stretch goals (optional)
- Add a 6th feature: semantic cosine similarity from Session 12's `all-MiniLM-L6-v2` embeddings.
- Plot training NDCG@10 across boosting iterations `1..50` using `eval_set=[(X_test, y_test)]`.

## Where this leads
In **Sessions 17–19**, you step back to the beginning of the pipeline—crawling web pages cleanly to collect real product data before indexing and ranking it.
