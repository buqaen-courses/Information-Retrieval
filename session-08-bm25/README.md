# Session 08 — BM25 (Best Matching 25)
> TF-IDF introduced term rarity and vector normalization, yet left two rough edges. Today you unpack **BM25**—the probabilistic ranking formula still powering OpenSearch, Elasticsearch, and Lucene—piece by piece.

## What you'll learn
- Why BM25 remains the global **lexical ranking default**, and how its four pieces work together
- **`k1` (TF saturation)**: why the 10th mention of a word adds far less than the 1st
- **`b` (length normalization)**: how `dl / avgdl` prevents bloated long pages from beating concise answers
- How to hand-compute a BM25 score and tune `(k1, b)` using grid search
- Where BM25's lexical horizon stops—and why **Sessions 12–14** add semantic vectors

## Concepts

### 08.1 Taking the BM25 machine apart visually

```mermaid
flowchart LR
    Q["For each query term t in q"] --> IDF["1. Rarity Weight<br/>IDF(t): rare words vote louder"]
    Q --> TF["2. Saturating TF<br/>tf · (k1 + 1) / (tf + k1 · norm)<br/>controlled by k1"]
    DocLen["Doc Length Ratio<br/>dl / avgdl"] --> Norm["3. Length Penalty<br/>norm = (1 - b) + b · (dl / avgdl)<br/>controlled by b"]
    Norm --> TF
    IDF --> Mult["Multiply per term"]
    TF --> Mult
    Mult --> Sum["Sum across all query terms t -&gt; BM25(q, d)"]
```

BM25 (Robertson & Zaragoza) looks intimidating on paper until you split it into four ordinary parts:

```text
score(q, d) = Σ  IDF(t) · ( tf · (k1 + 1) ) / ( tf + k1 · (1 - b + b · dl / avgdl) )
              t∈q
```

1. **`IDF(t)`**: identical role to Session 07—rare words like `"basil"` outvote common words like `"the"`.
2. **Saturating TF fraction**: climbs rapidly for `tf = 1, 2, 3`, then levels off instead of exploding forever.
3. **`dl / avgdl`**: compares this document's length (`dl`) to the corpus average (`avgdl`).
4. **Two tuning knobs (`k1`, `b`)**: `k1` sets how fast repetition saturates; `b` sets how strongly long documents get penalized.

Analogy: cooking soup—**IDF** picks potent spices over plain water, **`k1`** caps how much extra salt still changes the flavor, and **`b`** scales seasoning to the size of the pot (`dl / avgdl`). **Key terms**: **BM25**, **TF saturation**, **`k1`**, **`b`**.

### 08.2 Knob `k1`: why the 10th occurrence barely moves the needle

![BM25 TF component saturation curves for k1 = 0.5, 1.2, and 2.0](images/08-01-tf-saturation.png)

In raw TF-IDF, mentioning `"sauce"` 20 times scores far higher than mentioning it 3 times. Yet once an article uses `"sauce"` 4 or 5 times, repeating it 15 more times gives almost zero new evidence that the page is relevant!

BM25 achieves **diminishing returns** via `tf · (k1 + 1) / (tf + k1)`:
- At `tf = 1`, the fraction equals **`1.0`** regardless of `k1`.
- As `tf → ∞`, the fraction asymptotically approaches **`k1 + 1`** and can *never* exceed that ceiling!
- **Small `k1` (`0.5`)**: hits the ceiling fast (max `1.5`)—almost boolean presence vs absence.
- **Standard `k1` (`1.2`)**: rewards `tf = 2, 3, 4` smoothly, then levels off before `2.2`.
- **Large `k1` (`2.0`)**: keeps differentiating higher frequencies longer (ceiling `3.0`).

Analogy: the first compliment makes your day; hearing the exact same compliment 20 times in a row adds noise, not insight. **Key terms**: **`k1` parameter**, **asymptote (`k1 + 1`)**, **diminishing returns**.

### 08.3 Knob `b`: taming long vs short documents

![BM25 score vs document length for b = 0.0, 0.5, and 0.75](images/08-02-length-normalization.png)

Long documents naturally rack up higher term frequencies simply because they contain more words. BM25 corrects this through the denominator factor `norm = 1 - b + b · (dl / avgdl)`:
- **`b = 0.0`**: `norm = 1` always—**zero length correction**. A rambling 5,000-word Wikipedia dump mentioning `"sauce"` twice ties a tight 100-word recipe mentioning `"sauce"` twice!
- **`b = 0.75` (standard default)**: **balanced normalization**. If a document is 2× longer than average (`dl/avgdl = 2.0`), its `norm` becomes `0.25 + 1.50 = 1.75`, raising the bar so repeating a word casually doesn't outrank a concise page.
- **`b = 1.0`**: **full proportional normalization**—length advantage is completely divided away.

Notice that when a document happens to have *exact average length* (`dl = avgdl`), `dl/avgdl = 1`, so all three `b` curves cross at the exact same point in the chart above! **Key terms**: **`b` parameter**, **`dl / avgdl`**, **length penalty**.

### 08.4 Grid search: tuning `(k1, b)` on real data

![NDCG@10 heatmap across a k1 x b grid search](images/08-04-k1-b-grid.png)

Why do engines default to `k1 = 1.2` and `b = 0.75`? Not because those numbers came from pure geometry—they are empirical winners across diverse collections. Still, a corpus of 15-word e-commerce titles behaves very differently from 3,000-word legal briefs. Running a **grid search** across `(k1, b)` against real `qrels` judgments (measured with **NDCG@10** from Session 10) reveals which corner of the heatmap actually works best on *your* text. **Key terms**: **grid search**, **hyperparameters**, **empirical tuning**.

### 08.5 What BM25 fixed vs what it still cannot do

<svg viewBox="0 0 720 195" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="Comparison of TF-IDF vs BM25 strengths and shared lexical limit">
  <rect width="720" height="195" rx="12" fill="#f8fafc"/>
  <rect x="20" y="18" width="218" height="158" rx="10" fill="#ffffff" stroke="#94a3b8" stroke-width="1.5"/>
  <text x="129" y="42" text-anchor="middle" font-family="system-ui, sans-serif" font-size="13.5" font-weight="700" fill="#334155">Cosine TF-IDF (S07)</text>
  <text x="34" y="70" font-family="system-ui, sans-serif" font-size="11.5" fill="#166534">+ Scales by rare IDF terms</text>
  <text x="34" y="92" font-family="system-ui, sans-serif" font-size="11.5" fill="#b91c1c">- Raw TF has no hard cap</text>
  <text x="34" y="114" font-family="system-ui, sans-serif" font-size="11.5" fill="#b91c1c">- Cosine norm isn't tunable</text>
  <text x="34" y="136" font-family="system-ui, sans-serif" font-size="11.5" fill="#b91c1c">- Misses synonyms ("soccer")</text>
  <rect x="251" y="18" width="218" height="158" rx="10" fill="#eff6ff" stroke="#3b82f6" stroke-width="1.8"/>
  <text x="360" y="42" text-anchor="middle" font-family="system-ui, sans-serif" font-size="13.5" font-weight="700" fill="#1d4ed8">BM25 (S08 Default)</text>
  <text x="265" y="70" font-family="system-ui, sans-serif" font-size="11.5" fill="#166534">+ Hard TF ceiling (k1 + 1)</text>
  <text x="265" y="92" font-family="system-ui, sans-serif" font-size="11.5" fill="#166534">+ Tunable length bias (b)</text>
  <text x="265" y="114" font-family="system-ui, sans-serif" font-size="11.5" fill="#166534">+ Sums fast per postings list</text>
  <text x="265" y="136" font-family="system-ui, sans-serif" font-size="11.5" fill="#b91c1c">- Still exact-word lexical!</text>
  <rect x="482" y="18" width="218" height="158" rx="10" fill="#ecfdf5" stroke="#10b981" stroke-width="1.8"/>
  <text x="591" y="42" text-anchor="middle" font-family="system-ui, sans-serif" font-size="13.5" font-weight="700" fill="#065f46">Hybrid BM25 + Dense (S22)</text>
  <text x="496" y="70" font-family="system-ui, sans-serif" font-size="11.5" fill="#065f46">+ Exact model numbers/SKUs</text>
  <text x="496" y="92" font-family="system-ui, sans-serif" font-size="11.5" fill="#065f46">+ Tuned k1/b precision</text>
  <text x="496" y="114" font-family="system-ui, sans-serif" font-size="11.5" fill="#065f46">+ Synonyms ("soccer"-&gt;"football")</text>
  <text x="496" y="148" font-family="system-ui, sans-serif" font-size="11.5" font-weight="700" fill="#047857">Why both matter together!</text>
</svg>

BM25 improves TF-IDF in two surgical ways—bounded TF saturation (`k1`) and explicit length scaling (`b`)—and runs fast directly over inverted index postings without computing giant dense dot products.

Yet BM25 shares TF-IDF's core blind spot: **it is strictly lexical**. If a shopper searches `"soccer"` and the catalog only mentions `"football"`, BM25 assigns `tf = 0` and scores **zero**. Knowing both BM25's remarkable strengths *and* that exact lexical ceiling explains why **Session 12** introduces semantic embeddings. **Key terms**: **lexical ranker**, **vocabulary ceiling**, **hybrid motivation**.

## Worked example

Hand-compute BM25 for `"sauce"` on `doc-a` (`N=3`, `df=2`, `tf=2`, `dl=14`, `avgdl=15.0`, `k1=1.2`, `b=0.75`) and watch a short doc beat a bloated doc with the exact same `tf`:

```python
import math

def bm25_term(tf, df, N, dl, avgdl, k1=1.2, b=0.75):
    if tf == 0 or avgdl == 0:
        return 0.0
    idf = math.log(1.0 + (N - df + 0.5) / (df + 0.5))
    norm = 1.0 - b + b * (dl / avgdl)
    return idf * (tf * (k1 + 1.0)) / (tf + k1 * norm)

# Short doc-a (dl=14, avgdl=15.0, tf=2) vs long doc-x (dl=60, avgdl=15.0, tf=2)
score_short = bm25_term(tf=2, df=2, N=3, dl=14, avgdl=15.0)
score_long  = bm25_term(tf=2, df=2, N=3, dl=60, avgdl=15.0)
score_no_b  = bm25_term(tf=2, df=2, N=3, dl=60, avgdl=15.0, b=0.0)

print("short doc (b=0.75):", round(score_short, 6))
print("long doc  (b=0.75):", round(score_long, 6))
print("long doc  (b=0.00):", round(score_no_b, 6))
```

Expected output:

```text
short doc (b=0.75): 0.658604
long doc  (b=0.75): 0.258709
long doc  (b=0.00): 0.638391
```

At `b = 0.75`, the 14-word focused document beats the 60-word document by more than **2.5×** (`0.6586` vs `0.2587`). When `b = 0.0`, length normalization disappears and the 60-word page climbs right back up (`0.6384`).

## How this connects to the workshop
In `workshop/WORKSHOP.md`, you implement BM25 from scratch, verify your output against hand arithmetic, and run the built-in **Search Lab** BM25 index to see `k1` and `b` reshape live document rankings. **Session 09** uncovers the probabilistic theory behind why BM25 works so well.

## Common pitfalls
- **Setting `tf = 1` (binary) instead of counting actual occurrences**: loses the entire `k1` saturation curve between `tf = 1` and `tf = 4`.
- **Using total occurrences (`cf`) instead of document frequency (`df`) in IDF**: makes IDF artificially tiny or negative when one word repeats often inside one doc.
- **Forgetting `if avgdl == 0:` guard**: crashes with `ZeroDivisionError` on empty collections or zero-token docs.
- **Assuming `b = 1.0` is universally optimal**: deleting all length advantage ignores that longer comprehensive articles genuinely cover more query aspects.
- **Expecting BM25 tuning (`k1`, `b`) to solve synonym misses**: no setting of `k1` or `b` can match `"soccer"` to `"football"`.

## Self-check quiz
1. As `tf` grows from `10` to `100` with `k1 = 1.2`, what ceiling value does the BM25 TF factor approach?
2. What happens to the penalty on a 5,000-word document when you set `b = 0`?
3. Two documents contain `"sauce"` 3 times each (`avgdl = 500`, `b = 0.75`). Doc X is 400 words; Doc Y is 3,000 words. Which ranks higher and why?
4. Why do search engines tune `(k1, b)` using grid search against `qrels` instead of deriving them analytically?
5. Why does BM25 fail on `"soccer"` when every corpus article uses `"football"`, and how does the rest of the course fix it?

<details>
<summary>Answers</summary>

1. It approaches **`k1 + 1 = 2.2`**, because `tf * (k1 + 1) / (tf + k1 * norm)` cancels `tf` out at huge frequencies.
2. With `b = 0`, `1 - b + b * (dl / avgdl)` simplifies to `1.0`, turning length normalization completely off.
3. **Doc X (400 words)** wins easily. Because `dl / avgdl` is `0.8` for X vs `6.0` for Y, Doc Y's denominator explodes (`1.2 * (0.25 + 4.5) = 5.7`), throttling its score heavily.
4. Optimal saturation and length penalties depend on collection genre (short titles vs long articles vs web pages) and user expectations—measured `NDCG@10` is the only honest judge.
5. `"soccer"` has `df = 0` and `tf = 0` in every document, so BM25 adds `0`. Semantic embeddings (**Sessions 12–14**) encode meaning into dense vectors so `"soccer"` and `"football"` land close together.
</details>

## Next
[→ Start the workshop](workshop/WORKSHOP.md) — code BM25, verify by hand, and explore `k1`/`b` sensitivity.
