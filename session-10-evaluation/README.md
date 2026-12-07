# Session 10 — IR Evaluation Metrics
> Everything so far has ranked documents using intuition and math. Today you build the measuring stick—and discover why a **perfect 1.0 score** can actually mean a broken test!

## What you'll learn
- Why reporting **Precision@k** without **Recall@k** (or vice versa) hides the full picture—and how **F1** balances them
- **R-precision**: the parameter-free cutoff metric tied to total relevant docs `R`
- **MRR** vs **MAP**: matching the metric to whether a user wants *one* fast answer or *every* relevant answer
- **NDCG@k**: handling **graded relevance** (`0, 1, 2`) and logarithmic position discounting (`1 / log2(rank + 1)`)
- How **circular `qrels`** and tiny `k` ceilings (`10 / 34 = 0.2941`) fool careless engineers

## Concepts

### 10.1 Precision@k vs Recall@k: the eternal tug-of-war

```mermaid
flowchart TB
    M["IR Evaluation Metrics"] --> Set["Set Metrics (ignore rank order inside top-k)<br/>Precision@k · Recall@k · F1"]
    M --> Bin["Order-Aware Binary Metrics (rel = 0 or 1)<br/>R-Precision · MRR (1st hit) · MAP (all hits)"]
    M --> Grad["Order-Aware Graded Metrics (rel = 0, 1, 2)<br/>DCG@k · NDCG@k (normalized 0..1)"]
```

<svg viewBox="0 0 720 220" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="Precision at k vs Recall at k on the 10-doc worked list with relevant hits at ranks 3,4,5,6,8">
  <rect width="720" height="220" rx="12" fill="#f8fafc"/>
  <text x="235" y="25" text-anchor="middle" font-family="system-ui, sans-serif" font-size="13" font-weight="700" fill="#0f172a">Precision@k vs Recall@k (Hits at ranks 3, 4, 5, 6, 8; R = 5)</text>
  <line x1="65" y1="180" x2="425" y2="180" stroke="#334155" stroke-width="1.8"/>
  <line x1="65" y1="180" x2="65" y2="40" stroke="#334155" stroke-width="1.8"/>
  <text x="56" y="45" text-anchor="end" font-family="ui-monospace, monospace" font-size="11" fill="#475569">1.0</text>
  <text x="56" y="112" text-anchor="end" font-family="ui-monospace, monospace" font-size="11" fill="#475569">0.5</text>
  <text x="56" y="183" text-anchor="end" font-family="ui-monospace, monospace" font-size="11" fill="#475569">0.0</text>
  <text x="85" y="196" text-anchor="middle" font-family="ui-monospace, monospace" font-size="10.5" fill="#475569">1</text>
  <text x="121" y="196" text-anchor="middle" font-family="ui-monospace, monospace" font-size="10.5" fill="#475569">2</text>
  <text x="157" y="196" text-anchor="middle" font-family="ui-monospace, monospace" font-size="10.5" fill="#475569">3</text>
  <text x="193" y="196" text-anchor="middle" font-family="ui-monospace, monospace" font-size="10.5" fill="#475569">4</text>
  <text x="229" y="196" text-anchor="middle" font-family="ui-monospace, monospace" font-size="10.5" fill="#475569">5</text>
  <text x="265" y="196" text-anchor="middle" font-family="ui-monospace, monospace" font-size="10.5" fill="#475569">6</text>
  <text x="301" y="196" text-anchor="middle" font-family="ui-monospace, monospace" font-size="10.5" fill="#475569">7</text>
  <text x="337" y="196" text-anchor="middle" font-family="ui-monospace, monospace" font-size="10.5" fill="#475569">8</text>
  <text x="373" y="196" text-anchor="middle" font-family="ui-monospace, monospace" font-size="10.5" fill="#475569">9</text>
  <text x="409" y="196" text-anchor="middle" font-family="ui-monospace, monospace" font-size="10.5" fill="#475569">10</text>
  <polyline fill="none" stroke="#f97316" stroke-width="2.5" points="85,180 121,180 157,152 193,124 229,96 265,68 301,68 337,40 373,40 409,40"/>
  <polyline fill="none" stroke="#2563eb" stroke-width="2.5" points="85,180 121,180 157,133 193,110 229,96 265,87 301,100 337,92 373,102 409,110"/>
  <circle cx="121" cy="180" r="3.5" fill="#2563eb"/>
  <circle cx="337" cy="40" r="4" fill="#f97316"/>
  <circle cx="409" cy="110" r="4" fill="#2563eb"/>
  <rect x="448" y="38" width="252" height="156" rx="10" fill="#ffffff" stroke="#cbd5e1" stroke-width="1.5"/>
  <text x="466" y="64" font-family="system-ui, sans-serif" font-size="12.5" font-weight="700" fill="#ea580c">— Recall@k = hits / total_relevant</text>
  <text x="466" y="84" font-family="system-ui, sans-serif" font-size="11.5" fill="#334155">Climbs from 0.0 at k=2 to 1.0 at k=8</text>
  <text x="466" y="112" font-family="system-ui, sans-serif" font-size="12.5" font-weight="700" fill="#2563eb">— Precision@k = hits / k</text>
  <text x="466" y="132" font-family="system-ui, sans-serif" font-size="11.5" fill="#334155">Peaks at k=6 (0.67), falls to 0.50 at k=10</text>
  <text x="466" y="164" font-family="system-ui, sans-serif" font-size="11.5" font-weight="600" fill="#065f46">F1 = 2·P·R / (P+R) punishes lopsided scores</text>
  <text x="466" y="181" font-family="system-ui, sans-serif" font-size="11" fill="#475569">Returning the entire corpus gives R=1, P≈0!</text>
</svg>

- **Precision@k**: *"Of the `k` results shown to the user, what fraction were actually relevant?"* (`hits_in_top_k / k`).
- **Recall@k**: *"Of all `R` relevant documents that exist, what fraction did we find?"* (`hits_in_top_k / R`).

Reporting only one cheats easily: return 1 lucky hit (`k=1`) for `Precision = 1.0`, or return the entire library (`k=10,000`) for `Recall = 1.0`. The harmonic mean **`F1 = 2 · P · R / (P + R)`** stays high *only* when both are strong. Analogy: fishing with a net—precision is how much of your catch isn't trash; recall is how many of the lake's real fish you actually caught. **Key terms**: **Precision@k**, **Recall@k**, **F1 score**, **trade-off**.

### 10.2 R-precision: the cutoff-free metric

Notice that choosing `k = 5` vs `k = 10` feels arbitrary when one query has 2 relevant pages and another has 50. **R-precision** sets the cutoff `k` dynamically to **`R`**—the exact number of relevant documents for that query—and measures precision at rank `R`.

On our worked list (`R = 5`, top-5 = `[bad, bad, hit, hit, hit]`), **3 out of 5** are relevant so `R-precision = 0.60`, whereas an ideal ordering scores `1.00`. Notice it requires **zero magic `k` parameter**. **Key terms**: **R-precision**, **relevant count (`R`)**, **parameter-free metric**.

### 10.3 MRR vs MAP: modeling two different users

![MRR reciprocal rank curve showing score falling 1.0 -> 0.33 -> 0.10 by first hit rank](images/10-03-mrr-example.png)

Precision@10 ignores **where** inside the top 10 a hit landed—rank 1 and rank 10 get the same credit! Two binary order-aware metrics fix that for different user behaviors:
- **MRR (Mean Reciprocal Rank)**: computes `1 / position_of_first_hit`, averaged across queries. If a user just wants *one* factual answer (e.g., `"python zip syntax"`), finding a hit at rank 1 scores `1.00`; at rank 3 scores `0.33`; at rank 10 scores `0.10`. Everything *after* the first hit is ignored!
- **MAP (Mean Average Precision)**: computes precision at *every* relevant document's rank (`hits_so_far / rank`) and averages across all `R` relevant items. On our worked list (`hits` at ranks `3, 4, 5, 6, 8`), `MRR = 0.3333` (terrible top-2!) while `MAP = (1/3 + 2/4 + 3/5 + 4/6 + 5/8) / 5 = 0.5450`.

Analogy: **MRR** asks *"How fast did the clerk hand me one working screwdriver?"*; **MAP** asks *"How cleanly did we pack every item on a 10-item shopping checklist?"* **Key terms**: **MRR**, **MAP**, **first-hit metric**, **rank-aware evaluation**.

### 10.4 NDCG: graded relevance and log position discount

![NDCG logarithmic position discount curve compared to 1/rank](images/10-02-ndcg-discount.png)

Binary `0/1` judgments pretend a mediocre match (`grade = 1`) equals a bullseye answer (`grade = 2`). **NDCG@k (Normalized Discounted Cumulative Gain)** handles graded stars (`0, 1, 2`) using two rules:
1. **Exponential Gain**: `2^rel - 1` (grade `2` gets `3` points vs grade `1` getting `1` point).
2. **Log Position Discount**: divide gain at position `rank` by `log2(rank + 1)`. Rank 1 keeps `1.00` weight while rank 10 drops to `0.29`—matching real user eye-tracking (swapping #1 and #2 hurts massively; swapping #18 and #19 barely registers).

Dividing actual **DCG@k** by the **Ideal DCG@k** (best possible sorted order of the same relevant docs) normalizes every query onto a clean `[0.0, 1.0]` scale so queries with 3 vs 30 relevant answers can be averaged fairly. **Key terms**: **NDCG@k**, **graded relevance**, **position discount**, **IDCG normalization**.

### 10.5 Comparing all 6 metrics—and spotting the circular-evaluation trap

<svg viewBox="0 0 720 225" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="Comparing 6 metrics on worked list vs perfect list and illustrating the recall@10 ceiling on 34 relevant docs">
  <rect width="720" height="225" rx="12" fill="#f8fafc"/>
  <rect x="20" y="18" width="338" height="188" rx="10" fill="#ffffff" stroke="#cbd5e1" stroke-width="1.5"/>
  <text x="189" y="42" text-anchor="middle" font-family="system-ui, sans-serif" font-size="13" font-weight="700" fill="#0f172a">Worked List vs Perfect Order (no legend clash)</text>
  <text x="36" y="68" font-family="ui-monospace, monospace" font-size="11.5" font-weight="700" fill="#475569">Metric      | Worked | Perfect | Sees Order?</text>
  <line x1="36" y1="75" x2="342" y2="75" stroke="#e2e8f0"/>
  <text x="36" y="94" font-family="ui-monospace, monospace" font-size="11.5" fill="#b91c1c">P@10        | 0.500  |  0.500  | NO (blind!)</text>
  <text x="36" y="114" font-family="ui-monospace, monospace" font-size="11.5" fill="#b91c1c">R@10        | 1.000  |  1.000  | NO (blind!)</text>
  <text x="36" y="134" font-family="ui-monospace, monospace" font-size="11.5" fill="#065f46">R-precision | 0.600  |  1.000  | YES (cutoff R)</text>
  <text x="36" y="154" font-family="ui-monospace, monospace" font-size="11.5" fill="#065f46">MRR         | 0.333  |  1.000  | YES (1st hit)</text>
  <text x="36" y="174" font-family="ui-monospace, monospace" font-size="11.5" fill="#065f46">MAP         | 0.545  |  1.000  | YES (all hits)</text>
  <text x="36" y="194" font-family="ui-monospace, monospace" font-size="11.5" fill="#065f46">NDCG@10     | 0.622  |  1.000  | YES (graded)</text>
  <rect x="374" y="18" width="326" height="188" rx="10" fill="#fef2f2" stroke="#ef4444" stroke-width="1.8"/>
  <text x="537" y="42" text-anchor="middle" font-family="system-ui, sans-serif" font-size="13" font-weight="700" fill="#991b1b">Two Measurement Traps to Watch For</text>
  <text x="392" y="70" font-family="system-ui, sans-serif" font-size="12" font-weight="700" fill="#0f172a">1. Circular Qrels (Synthetic NDCG = 1.000!)</text>
  <text x="392" y="88" font-family="system-ui, sans-serif" font-size="11.5" fill="#334155">If relevance = "contains 2+ query words",</text>
  <text x="392" y="104" font-family="system-ui, sans-serif" font-size="11.5" fill="#334155">every lexical ranker effortlessly scores 1.0.</text>
  <text x="392" y="134" font-family="system-ui, sans-serif" font-size="12" font-weight="700" fill="#0f172a">2. Recall@k Cutoff Ceiling</text>
  <text x="392" y="152" font-family="system-ui, sans-serif" font-size="11.5" fill="#334155">When a query has R = 34 relevant docs and</text>
  <text x="392" y="168" font-family="system-ui, sans-serif" font-size="11.5" fill="#334155">you only show k = 10, max Recall@10 =</text>
  <text x="392" y="188" font-family="ui-monospace, monospace" font-size="12.5" font-weight="700" fill="#b91c1c">10 / 34 = 0.2941 (impossible to hit 1.0!)</text>
</svg>

Two warnings every IR engineer learns the hard way:
1. **Metric blindness**: `P@10` (`0.500`) and `R@10` (`1.000`) cannot tell our broken worked list apart from a perfect list because both contain the same 5 hits shuffled in different rows.
2. **Suspicious 1.0 scores (`circular qrels`)**: in our baseline `datasets/qrels.json`, TF-IDF, BM25, and Query Likelihood all hit `NDCG@10 = 1.0000`—not because the rankers are flawless, but because those synthetic `qrels` labeled documents using *exact word overlap* (the exact signal lexical models already optimize!), while **Recall@10 caps at `10/34 = 0.2941`** because 10 slots can never hold 34 relevant docs. Real evaluation requires **independent human or behavioral relevance labels**, which **Sessions 16, 22, and 23** use! **Key terms**: **circular evaluation**, **recall ceiling**, **human `qrels`**, **sanity audit**.

## Worked example

Score a 10-document ranked list (`hits` at positions 3, 4, 5, 6, 8; graded `2` on `d1, d2, d3` and `1` on `d7, d9`) and verify `P@10`, `MRR`, `MAP`, and `NDCG@10` by arithmetic:

```python
import math

ranked = ["d4", "d5", "d1", "d2", "d3", "d9", "d6", "d7", "d8", "d10"]
judged = {"d1": 2, "d2": 2, "d3": 2, "d7": 1, "d9": 1}
relevant = set(judged)

# P@10 and MRR
hits_10 = sum(1 for d in ranked[:10] if d in relevant)
p_at_10 = hits_10 / 10
first_pos = next(i for i, d in enumerate(ranked, 1) if d in relevant)
mrr = 1.0 / first_pos

# Average Precision (AP)
hits_so_far, precisions = 0, []
for rank, doc in enumerate(ranked, 1):
    if doc in relevant:
        hits_so_far += 1
        precisions.append(hits_so_far / rank)
ap = sum(precisions) / len(relevant)

# NDCG@10
def dcg(doc_list, grades, k):
    return sum((2**grades.get(d, 0) - 1) / math.log2(i + 1) for i, d in enumerate(doc_list[:k], 1))

ideal_order = sorted(judged, key=judged.get, reverse=True)
ndcg_10 = dcg(ranked, judged, 10) / dcg(ideal_order, judged, 10)

print(f"P@10: {p_at_10:.4f} | MRR: {mrr:.4f} | AP: {ap:.4f} | NDCG@10: {ndcg_10:.4f}")
```

Expected output:

```text
P@10: 0.5000 | MRR: 0.3333 | AP: 0.5450 | NDCG@10: 0.6215
```

Notice why `NDCG@10 = 0.6215` catches what `P@10` and `R@10` missed: the three `grade=2` documents sat at positions 3–5 instead of 1–3!

## How this connects to the workshop
In `workshop/WORKSHOP.md`, you implement these exact 5 metrics from scratch, hand-verify them against the numbers above, and inspect why lexical rankers score `1.0000` on naive overlap `qrels` while hitting the `10/34` recall ceiling. You will carry this exact `metrics` toolkit forward into **Session 16 (LTR)**, **Session 22 (Hybrid Search)**, and **Session 23 (Capstone)**.

## Common pitfalls
- **Reporting `Precision@10` without checking order**: swapping #1 and #10 leaves `P@10` and `R@10` unchanged even though users click #1.
- **Averaging over queries with zero relevant docs**: divide-by-zero (`0 / R`) crashes MAP/NDCG—always filter or guard `if R == 0`.
- **Forgetting the `+1` inside `log2(rank + 1)`**: at `rank = 1`, `log2(1) = 0` crashes with `ZeroDivisionError`; `log2(rank + 1)` ensures `rank=1` gets weight `1.0`.
- **Comparing unnormalized DCG across queries**: queries with 30 hits naturally accumulate bigger DCG than queries with 2 hits unless normalized by `IDCG`.
- **Celebrating `NDCG@10 = 1.000` before inspecting `qrels`**: always verify how relevance labels were constructed!

## Self-check quiz
1. Why is `F1` generally a safer summary metric than `Precision@10` or `Recall@10` alone?
2. An ideal list and a mediocre list share the exact same 5 hits inside ranks 1–10. Which metrics stay blind to the difference, and which detect it?
3. Explain the user model difference between **MRR** and **MAP**.
4. Why does NDCG discount rank positions by `1 / log2(rank + 1)` instead of `1 / rank`?
5. Why is `Recall@10 = 0.2941` not a failure when each query has `34` relevant documents?

<details>
<summary>Answers</summary>

1. `F1` is the harmonic mean of precision and recall, collapsing toward zero whenever either precision or recall is sacrificed (e.g., returning 1 hit or returning everything).
2. **`P@10` and `R@10`** stay blind (`0.500` and `1.000` for both); **R-precision, MRR, MAP, and NDCG@10** all penalize lower positions for those hits.
3. **MRR** models a user satisfied by the *very first* relevant answer (`1 / first_hit_rank`), ignoring deeper hits. **MAP** rewards putting *every* relevant document as close to the top as possible.
4. `log2(rank + 1)` drops steeply across the top few slots (`1.00 -> 0.63 -> 0.50`) and flattens gradually (`rank 10 = 0.29`), matching real user attention far better than harsh `1 / rank` (`0.10` at rank 10).
5. Ten result slots can physically hold at most 10 relevant documents, so `10 / 34 = 0.2941` is the mathematical **upper ceiling** for `Recall@10` on that dataset.
</details>

## Next
[→ Start the workshop](workshop/WORKSHOP.md) — implement Precision, Recall, MRR, MAP, and NDCG and audit `qrels`.
