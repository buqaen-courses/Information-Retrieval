# Session 23 — End-to-End Build
> Twenty-two sessions of building blocks—crawler, validator, deduplicator, vector store, OpenSearch, RRF fusion, cross-encoder, and evaluation—finally snap into one single runnable search system. Today is about **system integration**: clean configuration, structured logging, and idempotent indexing.

## What you'll learn
- Wiring every course artifact (Session 10 `metrics.py`, Session 14 `SemanticSearch`, Session 19 `products.json`, Session 21 OpenSearch) into one cohesive pipeline
- **Config-driven architecture**: keeping URLs, model names, `top_k`, and `rrf_k` in one config file instead of magic constants
- **Idempotent indexing**: running the indexing pipeline twice produces the exact same 128-item index without duplicates
- **Structured logging**: printing stage timings and counts so failures are obvious

## Concepts

### 23.1 Complete system architecture (Session 4 expanded)

```mermaid
flowchart TB
    Cfg["config.json<br/>(urls, model, k1, b, rrf_k=60)"] --> Orch["Pipeline Orchestrator"]
    subgraph INGEST ["Offline Indexing Pipeline (Idempotent)"]
        direction LR
        S19["1. Load / Crawl Products<br/>(S19 + fallback_products.json)"] --> S20["2. Deduplicate<br/>(S20 MinHash/LSH)"]
        S20 --> S14["3. Embed & Store Vectors<br/>(S14 SemanticSearch)"]
        S20 --> S21["4. Bulk Index Lexical<br/>(S21 OpenSearch PUT + _bulk)"]
    end
    subgraph SERVE ["Online Query Pipeline (< 100ms target)"]
        direction LR
        Q["User Query + Filters"] --> BM["BM25 Top-50"]
        Q --> VEC["Semantic Top-50"]
        BM --> FUS["S22 RRF Fusion"]
        VEC --> FUS
        FUS --> RR["Cross-Encoder Top-10"]
        RR --> UI["Ranked Terminal / Web Output"]
    end
    Orch --> INGEST
    Orch --> SERVE
    SERVE --> S10["S10 metrics.py Eval"]
```

Look back at Session 4's high-level diagram—every abstract box now has a concrete module you built yourself:
- **Acquire & Clean** → Session 18–19 scraper + Session 20 deduplicator
- **Index** → Session 14 `SemanticSearch` + Session 21 OpenSearch `_bulk`
- **Retrieve & Rerank** → Session 22 RRF + cross-encoder
- **Measure** → Session 10 `metrics.py`

Analogy: assembling a car on the factory floor—you already forged the engine, transmission, brakes, and dashboard separately; today you bolt them onto one chassis and turn the key. Key terms: **orchestration**, **offline vs. online path**, **system integration**, **pipeline**.

### 23.2 Idempotent indexing & central configuration

<svg viewBox="0 0 680 180" width="100%" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="Idempotent indexing comparison">
  <rect width="680" height="180" rx="10" fill="#F8FAFC" stroke="#E2E8F0"/>
  <rect x="20" y="24" width="305" height="132" rx="8" fill="#FEF2F2" stroke="#DC2626"/>
  <text x="172" y="48" text-anchor="middle" font-family="sans-serif" font-size="13" font-weight="700" fill="#991B1B">Non-Idempotent (Buggy)</text>
  <text x="172" y="78" text-anchor="middle" font-family="monospace" font-size="11.5" fill="#7F1D1D">Run 1: auto-id → 128 docs</text>
  <text x="172" y="102" text-anchor="middle" font-family="monospace" font-size="11.5" fill="#7F1D1D">Run 2: auto-id → 256 docs!</text>
  <text x="172" y="132" text-anchor="middle" font-family="sans-serif" font-size="11.5" fill="#991B1B">Duplicates pollute top-10 results</text>

  <rect x="355" y="24" width="305" height="132" rx="8" fill="#ECFDF5" stroke="#059669"/>
  <text x="507" y="48" text-anchor="middle" font-family="sans-serif" font-size="13" font-weight="700" fill="#065F46">Idempotent (Safe)</text>
  <text x="507" y="78" text-anchor="middle" font-family="monospace" font-size="11.5" fill="#064E3B">Run 1: _id=p-001 → 128 docs</text>
  <text x="507" y="102" text-anchor="middle" font-family="monospace" font-size="11.5" fill="#064E3B">Run 2: _id=p-001 → 128 docs</text>
  <text x="507" y="132" text-anchor="middle" font-family="sans-serif" font-size="11.5" fill="#047857">Deterministic upsert every run</text>
</svg>

**Idempotency** means running an operation twice gives the exact same state as running it once. In search indexing, achieve idempotency by:
1. Assigning explicit deterministic document IDs (`_id = product["id"]`, e.g., `"p-001"`) rather than auto-generated UUIDs.
2. Putting `settings` + `mappings` creation behind an explicit `recreate` flag or `exists()` check.
3. Moving tunable knobs (`opensearch_url`, `index_name`, `rrf_k`, `stage1_k`, `stage2_k`) into a single `config.json` / dataclass so experiments are reproducible.

Analogy: a light switch labeled ON/OFF (idempotent—pressing ON twice leaves the light ON) versus a toggle button (non-idempotent—pressing twice leaves it OFF). Key terms: **idempotency**, **deterministic ID**, **configuration**, **structured logging**.

## Worked example
Load central settings cleanly with safe defaults and log stage duration in milliseconds:

```python
import json, time

DEFAULT_CFG = {"index_name": "products", "rrf_k": 60, "stage1_k": 50, "top_k": 5}

def run_stage(name, fn):
    t0 = time.perf_counter()
    res = fn()
    ms = (time.perf_counter() - t0) * 1000
    print(f"[STAGE] {name:<18} {ms:6.1f} ms")
    return res

run_stage("load_config", lambda: {**DEFAULT_CFG})
```

Actual output:
```text
[STAGE] load_config           0.0 ms
```

## Environment
Consumes Session 14's `SemanticSearch`, Session 19's `products.json` (or `datasets/fallback_products.json`), Session 10's `metrics.py`, and the local OpenSearch endpoint (`:3000` or `:9200`).

## How this connects to the workshop
In the workshop you receive a pre-scaffolded pipeline with clear TODO checkpoints and wire all stages together—producing a working end-to-end search CLI that indexes idempotently, compares BM25 vs. Semantic vs. Hybrid+Rerank side-by-side, and prints per-stage latencies.

## Common pitfalls
- **Hardcoding `localhost:9200` in five files**: Put the base URL in one `config` object so switching between `:3000` and Docker `:9200` is a one-line change.
- **Letting OpenSearch auto-assign `_id`**: Indexing twice without explicit `_id` doubles your catalog count and fills your top-10 with identical twins.
- **Swallowing exceptions silently**: Always log which stage failed (`[ERROR] OpenSearch unreachable at ...`) instead of returning an empty `[]` that looks like "zero matches."
- **Measuring latency on the first cold model load**: Warm up models before timing search queries so your benchmark reflects steady-state search speed.

## Self-check quiz
1. What does it mean for an indexing pipeline to be **idempotent**?
<details><summary>Answer</summary>Running the indexing script multiple times leaves the exact same document count and contents in the index—never creating duplicate copies.</details>

2. How do you guarantee idempotent document writes in OpenSearch `_bulk`?
<details><summary>Answer</summary>Always supply the deterministic product ID as <code>_id</code> in the bulk action metadata (<code>{"index": {"_index": "products", "_id": "p-001"}}</code>).</details>

3. Why separate the offline indexing path from the online query path?
<details><summary>Answer</summary>Heavy work (crawling, deduplicating, neural document embedding, bulk indexing) runs once offline so online user queries only embed one short query string and complete in milliseconds.</details>

4. Why centralize `rrf_k`, `stage1_k`, and `opensearch_url` into a config file?
<details><summary>Answer</summary>So tuning experiments and environment switches (e.g., port 3000 vs 9200) require zero code edits and stay reproducible.</details>

5. What should structured stage logging include during a pipeline run?
<details><summary>Answer</summary>Stage name, item count processed, elapsed time in milliseconds, and clear error context if a backend is unreachable.</details>

## Next
[→ Start the workshop](workshop/WORKSHOP.md)
