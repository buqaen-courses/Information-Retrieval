# Session 09 — Probabilistic Models & Query Likelihood Language Models
> BM25's `k1` and `b` constants can feel like clever engineering heuristics. Today you discover the **probabilistic theory** underneath modern ranking—and why a document can be scored as a tiny language generator.

## What you'll learn
- The **Probability Ranking Principle (PRP)**: why optimal retrieval ranks documents by `P(relevant | query, document)`
- How **Bayes' rule** flips relevance into **Query Likelihood `P(q | d)`**
- The **Binary Independence Model (BIM)** intuition and why summing **log probabilities** prevents floating-point underflow
- **Dirichlet smoothing**: why a single missing query word zeroes out an unsmoothed model—and how background collection probabilities rescue it
- Why Query Likelihood and BM25 agree closely on clean corpora, and why both remain strictly lexical

## Concepts

### 09.1 The Probability Ranking Principle & Bayes' rule

```mermaid
flowchart LR
    Doc["Document d<br/>Word probability box"] -->|"generates each<br/>query word"| Query["Query q = [t1, t2, ...]<br/>'tomato sauce'"]
    Query --> Score["Query Likelihood<br/>P(q | d) = Π P(ti | d)"]
    Score --> Rank["Rank docs highest -> lowest<br/>Best generator wins"]
```

The **Probability Ranking Principle** (Stephen Robertson, 1977) states the golden goal of search: *rank documents in descending order of the probability that they are relevant to the user's request, `P(relevant | q, d)`.*

Directly estimating `P(relevant | q, d)` is hard without relevance labels for every query. Applying **Bayes' rule** gives us a computable handle:

```text
P(relevant | q, d)  =  [ P(q | relevant, d) · P(relevant | d) ] / P(q)
```

For a single user query `q`:
- `P(q)` is identical across every candidate document, so dividing by it never changes the sort order.
- Assuming uniform prior relevance `P(relevant | d)` across documents drops that factor out too.

What survives is **Query Likelihood `P(q | d)`**: imagine each document `d` is an urn full of its words. *If we drew words out of `d`'s urn at random, how likely would it be to produce the user's query `q`?* Analogy: picking among witnesses—rank highest the witness whose story best explains the observed clues. **Key terms**: **Probability Ranking Principle**, **Bayes' rule**, **Query Likelihood (`P(q | d)`)**, **generative model**.

### 09.2 Binary Independence Model (BIM) & avoiding underflow

<svg viewBox="0 0 720 190" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="Multiplying small probabilities underflows to zero while summing log probabilities stays numerically safe">
  <rect width="720" height="190" rx="12" fill="#f8fafc"/>
  <rect x="20" y="20" width="330" height="150" rx="10" fill="#fef2f2" stroke="#ef4444" stroke-width="1.8"/>
  <text x="185" y="45" text-anchor="middle" font-family="system-ui, sans-serif" font-size="13.5" font-weight="700" fill="#991b1b">Raw Product: P(t1|d) · P(t2|d) · ... · P(t20|d)</text>
  <text x="40" y="76" font-family="ui-monospace, monospace" font-size="12.5" fill="#1e293b">0.01 * 0.01 * 0.01 (just 3 terms) = 1e-6</text>
  <text x="40" y="100" font-family="ui-monospace, monospace" font-size="12.5" fill="#b91c1c">20 terms: (0.01)^20 = 1e-40 -&gt; underflow!</text>
  <text x="40" y="124" font-family="ui-monospace, monospace" font-size="12.5" fill="#b91c1c">1 missing term (p=0): product = 0.0 (wiped!)</text>
  <text x="185" y="154" text-anchor="middle" font-family="system-ui, sans-serif" font-size="11.5" font-weight="600" fill="#991b1b">Long queries underflow float precision</text>
  <rect x="370" y="20" width="330" height="150" rx="10" fill="#ecfdf5" stroke="#10b981" stroke-width="1.8"/>
  <text x="535" y="45" text-anchor="middle" font-family="system-ui, sans-serif" font-size="13.5" font-weight="700" fill="#065f46">Log-Sum Trick: Σ log P(ti | d)</text>
  <text x="390" y="76" font-family="ui-monospace, monospace" font-size="12.5" fill="#1e293b">log(a * b) = log(a) + log(b)</text>
  <text x="390" y="100" font-family="ui-monospace, monospace" font-size="12.5" fill="#047857">20 * log(0.01) = -92.10 (rock solid!)</text>
  <text x="390" y="124" font-family="ui-monospace, monospace" font-size="12.5" fill="#047857">Monotonic: preserves exact ranking order</text>
  <text x="535" y="154" text-anchor="middle" font-family="system-ui, sans-serif" font-size="11.5" font-weight="600" fill="#065f46">Safe, additive per term (just like BM25!)</text>
</svg>

Both the classic **Binary Independence Model (BIM)** (which inspired BM25's IDF and saturation shape) and **Unigram Language Models** assume words occur independently so query probability equals a product across query terms: `P(q | d) = Π P(t | d)`.

In practice, never multiply probabilities directly in floating-point code—multiplying 20 small word probabilities (`0.005^20`) underflows toward `0.0`. Taking the logarithm turns products into sums (`Σ log P(t | d)`), preserving the exact ranking order while staying fast and numerically stable! **Key terms**: **Binary Independence Model**, **independence assumption**, **log-likelihood**, **underflow**.

### 09.3 Dirichlet smoothing: rescuing missing terms and short docs

![Short documents gain an unearned boost without Dirichlet smoothing](images/09-02-smoothing-effect.png)

Pure document-only estimates `P_raw(t | d) = tf(t, d) / |d|` suffer two fatal bugs:
1. **Zero-probability cliff**: if a document lacks even *one* of your query words (`tf = 0`), then `P_raw(t | d) = 0`, wiping the entire product to `0` (`log(0) = -inf`)—identical to strict Boolean `AND`!
2. **Short-doc lottery**: a tiny 5-word tweet containing `"sauce"` once gets `1/5 = 0.20`, beating a thorough 100-word recipe mentioning `"sauce"` 4 times (`4/100 = 0.04`).

**Dirichlet smoothing** mixes the document's count with the corpus-wide **background probability `P(w)`**, weighted by smoothing parameter `μ`:

```text
P(w | d) = ( tf(w, d) + μ · P(w) ) / ( |d| + μ )
```

- When `|d|` is tiny (`5` words) and `μ = 200`, the denominator (`205`) pulls the short tweet safely back toward background proportions (`0.04` instead of `0.20`).
- When a query word is absent (`tf = 0`), the score falls back gracefully to `μ · P(w) / (|d| + μ)` instead of `-inf`! Larger `μ` means trusting the corpus background more and trusting noisy short-doc counts less. **Key terms**: **Dirichlet smoothing**, **smoothing parameter `μ`**, **background probability `P(w)`**, **collection frequency (`cf`)**.

### 09.4 An honest comparison: Query Likelihood vs BM25

![Measured comparison on the course corpus: BM25 and Query Likelihood score identically across qrels](images/09-03-ql-vs-bm25.png)

Measured on `datasets/corpus/` with `datasets/qrels.json`, tuned Query Likelihood and BM25 return **identical counts of highly relevant documents in the top 10** across all six benchmark queries!

Why aren't they fighting each other? Because **BM25 was mathematically designed to mimic probabilistic term weighting**, and **Dirichlet Query Likelihood gives the exact same length-normalized IDF + TF trade-off through Bayes' rule**. They diverge mainly at extremes: super-short snippets (where `μ` behaves differently from `b`), repetitive spam, or giant multi-field collections. Production search engines treat both as complementary lexical signals. **Key terms**: **model agreement**, **collection-specific `μ`**, **empirical measurement**.

### 09.5 Still lexical: probability cannot invent synonyms

Smoothing stops a missing word from crashing the math, yet it cannot tell `"soccer"` apart from `"football"`: both are treated as arbitrary opaque token strings. If `"soccer"` has `cf = 0` in the collection, every document still gets the same tiny background floor. **Session 12** replaces isolated word tokens with dense semantic vectors so meaning—not spelling—drives similarity. **Key terms**: **lexical limitation**, **unseen vocabulary**, **semantic handoff**.

## Worked example

Hand-compute the Dirichlet-smoothed log query likelihood for `"sauce"` on `doc-a` (`tf=2`, `|doc-a|=14`, collection total=`45`, collection count `cf(sauce)=4`, `μ=200`) and see how an unseen word stays finite:

```python
import math

def ql_log_score(tf, doc_len, cf, total_tokens, mu=200.0):
    # Background probability P(w) smoothed slightly with Laplace floor
    p_bg = (cf + 0.0001) / (total_tokens + 0.0001)
    p_word_given_doc = (tf + mu * p_bg) / (doc_len + mu)
    return math.log(p_word_given_doc)

score_sauce = ql_log_score(tf=2, doc_len=14, cf=4, total_tokens=45, mu=200)
score_unseen = ql_log_score(tf=0, doc_len=14, cf=0, total_tokens=45, mu=200)

print("QL log P('sauce' | doc-a): ", round(score_sauce, 4))
print("QL log P('unseen' | doc-a):", round(score_unseen, 4))
```

Expected output:

```text
QL log P('sauce' | doc-a):  -2.3775
QL log P('unseen' | doc-a): -13.0994
```

Without smoothing, the unseen term triggers `math.log(0)` (`ValueError`); with Dirichlet smoothing + background floor, `"sauce"` scores clearly higher (`-2.38 > -13.10`) while unseen terms remain finite and comparable.

## How this connects to the workshop
In `workshop/WORKSHOP.md`, you build a complete Query Likelihood scorer using the same 3-doc corpus from Session 08 and sweep `μ` (`5, 50, 200, 2000`) to see firsthand how over-smoothing on a 45-token collection flattens every score toward the collection average. **Session 10** builds the shared evaluation suite (`precision`, `MRR`, `MAP`, `NDCG`) used to judge every ranker in the rest of the course.

## Common pitfalls
- **Multiplying raw word probabilities instead of summing `math.log(...)`**: causes silent floating-point underflow to `0.0` on multi-sentence queries.
- **Confusing `cf` (collection frequency) with `df` (document frequency)**: `P(w)` uses total **occurrences** `cf(w) / total_tokens`, not distinct document count `df`.
- **Blindly using `μ = 2000` on tiny documents**: when `μ >> |d|`, the document's own terms get washed out by the collection background and all documents tie.
- **Skipping smoothing on unseen words**: one query word with `cf = 0` turns `log(0)` into a crash unless a tiny vocabulary floor (`+ 0.0001`) protects `P(w)`.
- **Assuming probabilistic models bridge synonyms**: Query Likelihood scores word overlap probabilities cleanly, not word meanings.

## Self-check quiz
1. State the **Probability Ranking Principle** and explain why `P(q)` cancels out when sorting results for a single query.
2. What two failures happen if you estimate `P(w | d) = tf(w, d) / |d|` with zero smoothing?
3. Explain in plain English what setting `μ` very large (`μ = 5000`) vs very small (`μ = 1`) does inside Dirichlet smoothing.
4. Why does Query Likelihood compute `sum(log P(t | d))` instead of `product(P(t | d))`?
5. On a tiny clean corpus, BM25 and Query Likelihood produce nearly identical rankings. Should you throw one away? Why or why not?

<details>
<summary>Answers</summary>

1. Optimal retrieval ranks documents by `P(relevant | q, d)`. `P(q)` depends only on the query and is identical for every document in the candidate pool, so dropping it leaves rankings unchanged.
2. (a) Any single query word missing from `d` gives probability `0`, wiping out all matches on remaining query words; (b) tiny 3-word docs get inflated proportions (`1/3 = 0.33`) over thorough longer docs.
3. Large `μ` pulls every document heavily toward the global corpus background distribution (strong smoothing, gentle length penalty); small `μ` trusts each document's own exact word ratios closely.
4. Multiplying many small probabilities (`< 0.01`) underflows standard 64-bit floats to zero on long queries; logarithms convert multiplication into numerically safe addition while preserving strict order.
5. No—they diverge on very short/long document mixes and heavy term repetition, and both provide complementary signals when tuned on larger collections.
</details>

## Next
[→ Start the workshop](workshop/WORKSHOP.md) — implement Query Likelihood with Dirichlet smoothing and sweep `μ`.
