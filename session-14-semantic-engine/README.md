# Session 14 — Building a Semantic Search Engine
> Session 13 showed you how Milvus Lite and LanceDB store vectors. Today you wrap the messy plumbing—loading models, embedding queries, checking filters, and handling errors—into one clean `SemanticSearch` class that the rest of the course can trust.

## What you'll learn
- Why real apps hide embedding and database calls behind a single class boundary
- How metadata filtering works: pre-filtering vs. post-filtering trade-offs
- What happens when a query is empty, a category has zero matches, or an embedding is missing
- How to test a search engine class cleanly with unit checks

## Concepts

### 14.1 One clean door: the `SemanticSearch` interface

```mermaid
flowchart LR
    U["Caller / App<br/>engine.search(query, category, top_k)"] --> S["SemanticSearch Class"]
    subgraph S ["SemanticSearch Boundary"]
        direction TB
        E["1. Embed Query<br/>all-MiniLM-L6-v2"] --> F["2. Apply Metadata Filter<br/>e.g. category = 'kitchen'"]
        F --> V["3. Vector Similarity Search<br/>LanceDB / Milvus Lite"]
        V --> R["4. Format Ranked Hits<br/>[{id, name, score}, ...]"]
    end
    R --> O["Consistent Result List"]
```

In Sessions 12 and 13, your caller had to know everything: which model to load, whether vectors were normalized, which column held the text, and whether the database returned L2 distance or cosine similarity. If you change the database later, every script breaks.

Wrapping those steps inside a **single class** creates a clean contract. The caller only asks two things: `index(docs)` to store items, and `search(query, top_k=5, category=None)` to retrieve ranked matches. Everything inside—model loading, vector normalization, score conversion—becomes an implementation detail you can swap without touching downstream code.

Analogy: a car's steering wheel and pedals. You do not wire spark plugs directly to your foot; you use one standard interface even when the engine under the hood changes from gas to electric. Key terms: **abstraction**, **interface**, **encapsulation**, **contract**.

### 14.2 Metadata filtering: pre-filter vs. post-filter

```mermaid
flowchart TB
    Q["Query: 'warm light' + filter: category = 'electronics'"]
    subgraph PRE ["Pre-filtering (Safe Recall)"]
        direction LR
        P1["Keep only electronics docs<br/>(32 of 128)"] --> P2["Run ANN / Cosine Search<br/>on those 32"] --> P3["Always returns top_k<br/>electronics hits"]
    end
    subgraph POST ["Post-filtering (Risky Recall)"]
        direction LR
        O1["Run ANN Search on all 128<br/>get top_k = 5"] --> O2["Drop non-electronics<br/>from those 5"] --> O3["May return 0 or 1 hit!"]
    end
    Q --> PRE
    Q --> POST
```

Users rarely search by meaning alone. In an online shop, they type `"gift for cooking"` and click **Category: Kitchen** or **Price < $50**. That structured constraint is called a **metadata filter**.

There are two ways to combine a filter with vector search, and choosing the wrong one silently ruins results:
- **Post-filtering** runs vector search first across the whole index, grabs the top `k` candidates, and throws away items that fail the filter. If you ask for top 5 `"kitchen"` items and the top 5 overall matches happen to be `"electronics"`, you return zero results—even though 32 kitchen items exist!
- **Pre-filtering** narrows the allowed document IDs first (using a bitmap or metadata index), then runs vector similarity only over the matching subset. You always get up to `k` valid matches. Modern vector databases (LanceDB SQL `where`, Milvus `filter` expressions) push filters into the index scan automatically.

Analogy: post-filtering is calling the 5 fastest runners in a school and then disqualifying anyone not in 10th grade; pre-filtering is holding the race only for 10th graders. Key terms: **metadata filter**, **pre-filtering**, **post-filtering**, **recall**.

### 14.3 Defensive engineering: missing embeddings & edge cases

<svg viewBox="0 0 680 185" width="100%" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="Edge case handling flow">
  <rect width="680" height="185" rx="10" fill="#F8FAFC" stroke="#E2E8F0"/>
  <rect x="20" y="25" width="145" height="52" rx="8" fill="#FFFFFF" stroke="#CBD5E1"/>
  <text x="92" y="48" text-anchor="middle" font-family="sans-serif" font-size="12" font-weight="700" fill="#0F172A">Empty / Whitespace</text>
  <text x="92" y="65" text-anchor="middle" font-family="monospace" font-size="11" fill="#475569">query = "   "</text>
  <line x1="165" y1="51" x2="205" y2="51" stroke="#0284C7" stroke-width="2"/>
  <polygon points="205,46 215,51 205,56" fill="#0284C7"/>
  <rect x="215" y="25" width="160" height="52" rx="8" fill="#E0F2FE" stroke="#0284C7"/>
  <text x="295" y="48" text-anchor="middle" font-family="sans-serif" font-size="12" font-weight="700" fill="#0369A1">Return [] cleanly</text>
  <text x="295" y="65" text-anchor="middle" font-family="sans-serif" font-size="11" fill="#0C4A6E">No wasted model call</text>

  <rect x="20" y="105" width="145" height="56" rx="8" fill="#FFFFFF" stroke="#CBD5E1"/>
  <text x="92" y="128" text-anchor="middle" font-family="sans-serif" font-size="12" font-weight="700" fill="#0F172A">Missing / Bad Vector</text>
  <text x="92" y="146" text-anchor="middle" font-family="monospace" font-size="11" fill="#475569">vec is None or norm=0</text>
  <line x1="165" y1="133" x2="205" y2="133" stroke="#D97706" stroke-width="2"/>
  <polygon points="205,128 215,133 205,138" fill="#D97706"/>
  <rect x="215" y="105" width="160" height="56" rx="8" fill="#FEF3C7" stroke="#D97706"/>
  <text x="295" y="128" text-anchor="middle" font-family="sans-serif" font-size="12" font-weight="700" fill="#92400E">Validate on Index</text>
  <text x="295" y="146" text-anchor="middle" font-family="sans-serif" font-size="11" fill="#78350F">Skip or raise ValueError</text>

  <rect x="415" y="52" width="240" height="82" rx="8" fill="#ECFDF5" stroke="#059669"/>
  <text x="535" y="78" text-anchor="middle" font-family="sans-serif" font-size="13" font-weight="700" fill="#065F46">Zero-Crash Guarantee</text>
  <text x="535" y="99" text-anchor="middle" font-family="sans-serif" font-size="11.5" fill="#047857">Downstream pipelines (Session 23)</text>
  <text x="535" y="116" text-anchor="middle" font-family="sans-serif" font-size="11.5" fill="#047857">never crash on weird inputs.</text>
</svg>

Real product feeds are messy. Descriptions arrive empty, a category filter might match zero items, or an upstream script forgets to call `index()` before calling `search()`.

A production-ready search class handles three edge cases explicitly:
1. **Empty query**: Strip whitespace; if empty, return `[]` immediately instead of embedding blank noise.
2. **Unindexed / missing vectors**: Raise a clear `RuntimeError("Index is empty")` or skip null vectors gracefully with a warning rather than crashing with `ZeroDivisionError` during cosine normalization.
3. **Unknown filter values**: Searching `category="spaceships"` should return `[]`, never crash with an empty-matrix error.

Analogy: smoke detectors and circuit breakers in a house—you hope they stay quiet, but when a bad input arrives, they fail safely instead of burning down the building. Key terms: **validation**, **zero-norm**, **guard clause**, **graceful degradation**.

## Worked example
A tiny 18-line `SemanticSearch` class over in-memory vectors showing clean encapsulation, pre-filtering, and empty-query guards:

```python
class MiniSemanticSearch:
    def __init__(self, embed_fn):
        self.embed_fn = embed_fn
        self.items = []  # list of (doc_dict, unit_vector)

    def index(self, docs):
        self.items = [(d, self.embed_fn(d["text"])) for d in docs if d.get("text", "").strip()]

    def search(self, query, top_k=2, category=None):
        if not query or not query.strip() or not self.items:
            return []
        q_vec = self.embed_fn(query)
        pool = [(d, v) for d, v in self.items if category is None or d["category"] == category]
        scored = [(sum(a * b for a, b in zip(q_vec, v)), d) for d, v in pool]
        scored.sort(key=lambda pair: -pair[0])
        return [{"id": d["id"], "score": round(s, 3)} for s, d in scored[:top_k]]
```

Sample output when indexing two products (`kitchen`, `electronics`) and searching `"boil water"` with `category="kitchen"`:

```text
search("boil water", category="kitchen") -> [{'id': 'p-003', 'score': 0.912}]
search("   ")                            -> []
search("boil water", category="books")   -> []
```

## Environment
Commands in the course repository assume your environment is set up per the main `README.md`, with pre-cached models from `setup/` so all embedding operations run locally offline.

## How this connects to the workshop
In the workshop you turn this blueprint into a tested `SemanticSearch` module backed by LanceDB/vector storage, supporting category and price filters. In **Session 23**, you will import this exact class as the semantic lane of your end-to-end hybrid search engine.

## Common pitfalls
- **Filtering after taking top-k**: Taking top 5 global hits and dropping non-matching categories leaves you with 0–1 results instead of 5. Always pre-filter or over-fetch safely.
- **Forgetting to normalize vectors**: If you store raw unnormalized embeddings and compute dot products, longer/high-norm vectors dominate purely by magnitude.
- **Crashing on empty queries**: Passing `""` to an encoder returns a meaningless vector; always short-circuit empty queries with `[]`.
- **Leaking database types**: Returning raw LanceDB rows or Milvus hit objects forces every caller to learn DB-specific keys (`_distance` vs. `distance`). Normalize output to `{id, score, ...}`.

## Self-check quiz
1. Why is `SemanticSearch` built as a class rather than loose script functions?
<details><summary>Answer</summary>It encapsulates the embedding model, storage backend, and score conversion behind one stable API (`index`, `search`), so Session 23 can swap or upgrade the backend without changing callers.</details>

2. What goes wrong if you apply a category filter *after* selecting only the top 5 vector results?
<details><summary>Answer</summary>If the top 5 overall vectors belong to other categories, post-filtering removes them all and returns zero hits even when valid matching documents exist in the catalog.</details>

3. What should `search("   ")` return, and why?
<details><summary>Answer</summary>An empty list `[]`, returned immediately before calling the embedding model, saving compute and avoiding meaningless similarity rankings.</details>

4. Why should the `search()` method return cosine similarity in `[0, 1]` (or `[-1, 1]`) rather than raw L2 squared distance?
<details><summary>Answer</summary>Different backends use opposite conventions (smaller L2 distance = better, larger cosine = better). Standardizing to similarity prevents bugs when comparing or fusing scores later.</details>

5. What happens during indexing if a document has an empty `description` or missing vector?
<details><summary>Answer</summary>The engine should either skip it cleanly with a clear validation rule or fall back to another text field (like `name`) rather than storing a zero-norm vector.</details>

## Next
[→ Start the workshop](workshop/WORKSHOP.md)
