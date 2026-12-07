# Session 24 — Integration Clinic & Capstone Hardening
> Yesterday your end-to-end pipeline worked when everything went right. Today we break it on purpose. Multi-component search pipelines rarely crash loudly—they silently return bad rankings or crawl at 2 seconds per query. Today you learn how to debug, profile, and harden your capstone.

## What you'll learn
- A **systematic debugging decision tree** for multi-stage search pipelines
- **Stage-by-stage latency profiling** and meeting a ~100ms budget
- Catching **silent ranking bugs** (mapping mismatches, unnormalized distances, missing fallbacks)
- Writing a clear project README and preparing one polished capstone enhancement

## Concepts

### 24.1 Debugging decision tree: isolating silent search failures

```mermaid
flowchart TD
    B["Symptom: Bad or Empty Search Results"] --> C1{"1. Are docs in the index?<br/>Check _count & sample _source"}
    C1 -->|count == 0| F1["Fix: Bulk indexing or fallback path"]
    C1 -->|count > 0| C2{"2. Does _analyze match query tokens?<br/>Or term vs match mismatch?"}
    C2 -->|Mismatch| F2["Fix: Mapping (text vs keyword) or lowercase"]
    C2 -->|Tokens OK| C3{"3. Check Stage 1 Recall<br/>Is the right doc in Top-50?"}
    C3 -->|Missing from Top-50| F3["Fix: Expand stage1_k, check L2 vs cosine conversion"]
    C3 -->|In Top-50, low in Top-10| F4["Fix: Tune RRF k or inspect Cross-Encoder input text"]
```

When a hybrid search system returns terrible results, guessing blindly wastes hours. Walk the pipeline **upstream to downstream** using four quick probes:
1. **Data check**: Is `count > 0`, and does a sample document actually contain `name` and `description`?
2. **Tokenization check**: Run `_analyze`—did `"keyword"` mapping accidentally block lowercase matching?
3. **Stage 1 recall check**: Print the Top 50 before reranking. If the right item isn't even in Stage 1, no Stage 2 reranker can ever rescue it!
4. **Score & metric sanity**: Check if a backend returned squared L2 distance (where `0.0` is best) while your sorter sorted descending (`reverse=True`)!

Analogy: troubleshooting a car that won't move—check fuel in the tank, spark at the plug, gear engagement, and brakes in order instead of repainting the hood. Key terms: **root-cause isolation**, **Stage 1 recall ceiling**, **silent bug**, **metric polarity**.

### 24.2 Latency budgets: where did 100ms go?

<svg viewBox="0 0 680 185" width="100%" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="100ms search latency budget breakdown">
  <rect width="680" height="185" rx="10" fill="#F8FAFC" stroke="#E2E8F0"/>
  <text x="340" y="30" text-anchor="middle" font-family="sans-serif" font-size="13.5" font-weight="700" fill="#0F172A">End-to-End Query Latency Budget (~100ms Target)</text>
  <rect x="40" y="54" width="600" height="38" rx="6" fill="#E2E8F0"/>
  <rect x="40" y="54" width="72" height="38" rx="6" fill="#0284C7"/>
  <text x="76" y="77" text-anchor="middle" font-family="monospace" font-size="11" font-weight="700" fill="#FFFFFF">12ms</text>
  <rect x="114" y="54" width="90" height="38" fill="#0EA5E9"/>
  <text x="159" y="77" text-anchor="middle" font-family="monospace" font-size="11" font-weight="700" fill="#FFFFFF">15ms</text>
  <rect x="206" y="54" width="24" height="38" fill="#059669"/>
  <text x="218" y="77" text-anchor="middle" font-family="monospace" font-size="10" font-weight="700" fill="#FFFFFF">2</text>
  <rect x="232" y="54" width="330" height="38" fill="#D97706"/>
  <text x="397" y="77" text-anchor="middle" font-family="monospace" font-size="11" font-weight="700" fill="#FFFFFF">Cross-Encoder Top-25 (55ms)</text>
  <rect x="564" y="54" width="76" height="38" rx="6" fill="#64748B"/>
  <text x="602" y="77" text-anchor="middle" font-family="monospace" font-size="11" font-weight="700" fill="#FFFFFF">16ms spare</text>

  <text x="40" y="122" font-family="sans-serif" font-size="11.5" fill="#0369A1">■ Embed Query (12ms)</text>
  <text x="195" y="122" font-family="sans-serif" font-size="11.5" fill="#0284C7">■ BM25 + ANN (15ms)</text>
  <text x="355" y="122" font-family="sans-serif" font-size="11.5" fill="#065F46">■ RRF Merge (2ms)</text>
  <text x="495" y="122" font-family="sans-serif" font-size="11.5" fill="#B45309">■ Reranker (55ms)</text>
  <text x="340" y="155" text-anchor="middle" font-family="sans-serif" font-size="11.5" fill="#475569">Tip: Reranking 25 candidates instead of 100 cuts Stage 2 latency by 4× with near-identical NDCG.</text>
</svg>

Users feel sluggishness past ~150ms. By wrapping every stage in `time.perf_counter()`, you see immediately where time goes:
- **Anti-pattern #1**: Loading `SentenceTransformer(...)` inside `search()` instead of `__init__` turns a `12ms` query into a `2,400ms` stall!
- **Anti-pattern #2**: Sending `top_k = 200` to the cross-encoder explodes CPU time for negligible recall gain over `top_k = 25..50`.

Analogy: an assembly line stopwatch—don't try to shave 1ms off RRF while a single uncached model load is wasting 2,000ms. Key terms: **latency budget**, **p95 latency**, **cold start**, **profiling**.

## Worked example
Profile a 3-stage pipeline and flag any stage exceeding its millisecond budget:

```python
BUDGET_MS = {"bm25": 20.0, "semantic": 25.0, "rerank": 60.0}
measured = {"bm25": 4.2, "semantic": 11.8, "rerank": 142.5}

for stage, ms in measured.items():
    status = "OK" if ms <= BUDGET_MS[stage] else "OVER BUDGET"
    print(f"{stage:<10} {ms:6.1f} ms  (limit {BUDGET_MS[stage]:.0f} ms) -> {status}")
```

Actual output:
```text
bm25          4.2 ms  (limit 20 ms) -> OK
semantic     11.8 ms  (limit 25 ms) -> OK
rerank      142.5 ms  (limit 60 ms) -> OVER BUDGET
```

## Environment
Uses your Session 23 pipeline, plus 3 intentionally broken sample configurations to diagnose and harden.

## How this connects to the workshop
In the workshop you systematically diagnose and repair 3 seeded broken pipelines (wrong distance polarity, `term` on analyzed `text` field, and cold model reload per query), profile p50/p95 latency, and plan one polish feature for Demo Day.

## Common pitfalls
- **Benchmarking only 1 query**: The very first query pays JIT/cache warm-up; always measure warm latency across ≥ 20 queries (`p50` and `p95`).
- **Sorting distance instead of similarity**: L2 distance `0.1` is *closer* than `0.9`—sorting descending turns your best semantic match into the worst rank!
- **Missing graceful fallback when OpenSearch is offline**: Catch connection errors cleanly and degrade to Semantic-only (with an explicit warning) instead of crashing with an unhandled traceback.
- **No project README**: Future teammates (and graders!) need exact commands to start, index, query, and test your capstone.

## Self-check quiz
1. If a good document is missing from your final Top 10, what is the very first thing you should inspect?
<details><summary>Answer</summary>Check whether the document actually exists in the index (<code>_count</code>) and whether it appeared in Stage 1's Top-50 candidate shortlist.</details>

2. Why is loading an embedding model inside the query handler catastrophic for latency?
<details><summary>Answer</summary>Loading neural weights from disk takes seconds per request; loading once at startup keeps per-query embedding down to ~10–15ms.</details>

3. What happens if a vector database returns L2 distance (`_distance`) and you sort descending?
<details><summary>Answer</summary>The least similar documents get ranked #1 because larger L2 distance means farther apart in vector space.</details>

4. Why report both `p50` (median) and `p95` latency instead of only mean latency?
<details><summary>Answer</summary>Averages hide rare slow outliers (cold caches or big queries); <code>p95</code> shows what the slowest 5% of real users experience.</details>

5. What belongs in a production capstone README?
<details><summary>Answer</summary>Architecture overview, setup/install steps, how to start the server/index, example queries with expected output, and evaluation metrics (NDCG@10).</details>

## Next
[→ Start the workshop](workshop/WORKSHOP.md)
