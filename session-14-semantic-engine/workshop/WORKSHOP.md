# Workshop 14 — Building a Reusable Semantic Search Engine (≈45 min)

Today you turn the embedding and vector-DB experiments from Sessions 12–13 into a single, reliable component: `SemanticSearch`. Every time you build a pipeline later (especially in Session 23), this is the module that answers "find me the top-k items by meaning, inside this category."

**What you will walk away with:** a clean `SemanticSearch` class with `index()`, `search(query, top_k, category, max_price)` pre-filtering, defensive guards for empty queries/missing fields, and a passing unit test suite.

## Setup
Open your workspace in `session-14-semantic-engine`. You will use the shared product catalog (`datasets/fallback_products.json`) containing 128 products across four categories: `electronics`, `books`, `kitchen`, and `sports`.

Sample catalog rows:
```json
{"id": "p-001", "name": "Durable lamp 1", "price": 54.36, "category": "electronics", "description": "A durable lamp for electronics lovers."}
{"id": "p-003", "name": "Wireless kettle 3", "price": 12.60, "category": "electronics", "description": "A wireless kettle for electronics lovers."}
```

## The journey

### Stop 1 — Design the class skeleton & validation (≈10 min)
Start with a clean constructor that loads the embedding model once (not on every search!) and stores documents alongside a normalized vector matrix.

```python
class SemanticSearch:
    def __init__(self, model_name="sentence-transformers/all-MiniLM-L6-v2"):
        self.model_name = model_name
        self.model = None
        self.docs = []
        self.vectors = None
```

Add an `index(docs)` method that validates each document:
1. Build searchable text as `f"{doc.get('name', '')}. {doc.get('description', '')}".strip()`.
2. Skip any document whose text is empty.
3. Encode all valid texts in one batch with `normalize_embeddings=True`.

**Checkpoint:** Indexing 128 products produces `len(engine.docs) == 128` and `engine.vectors.shape == (128, 384)`.
*What you just learned: loading the model once in `__init__` and batch-encoding in `index()` keeps query latency down to milliseconds.*

### Stop 2 — Implement pre-filtered `search()` (≈15 min)
Now write `search(query, top_k=5, category=None, max_price=None)`:
1. Guard clause: if `not query or not query.strip()` or `self.vectors is None`, return `[]`.
2. Build a boolean mask over `self.docs` **before** ranking:
   - Keep index `i` if `category is None` or `doc["category"] == category`.
   - Keep index `i` if `max_price is None` or `doc["price"] <= max_price`.
3. If no rows match the mask, return `[]` immediately.
4. Embed the query (`normalize_embeddings=True`), compute dot products only against the masked rows, sort descending, and return top `top_k` formatted dicts: `{"id", "name", "category", "price", "score"}`.

**Checkpoint:**
- `engine.search("bright desk light", top_k=3, category="electronics")` returns 3 electronics items.
- `engine.search("bright desk light", top_k=3, category="nonexistent")` returns `[]` without crashing.

*What you just learned: pre-filtering via a mask guarantees you never lose valid matches to post-filter truncation.*

### Stop 3 — Edge cases & unit tests (≈15 min)
Write tests covering all four reliability guarantees:
1. Empty query (`""` and `"   "`) returns `[]`.
2. Searching before calling `index()` returns `[]` (or raises a clean, documented error).
3. Category filter strictly excludes items from other categories.
4. `max_price` filter strictly excludes items above the budget.

## Expected output
```text
Query: "make hot tea" (category=None, top_k=3)
  1. p-003  Wireless kettle 3   [electronics]  $12.60  score=0.512
  2. p-008  Wireless kettle 8   [electronics]  $391.86 score=0.498
  3. p-005  Quiet mug 5         [electronics]  $436.11 score=0.421

Query: "make hot tea" (max_price=20.0, top_k=3)
  1. p-003  Wireless kettle 3   [electronics]  $12.60  score=0.512
```

## Stretch goals (optional)
- Persist the LanceDB/Milvus table to disk so restarting the script does not re-embed all 128 products.
- Add `min_score` threshold filtering to drop weak semantic matches automatically.

## Where this leads
You built a production-shaped `SemanticSearch` abstraction. In **Session 22** and **Session 23**, this exact class supplies the semantic candidate list that gets fused with BM25 scores.
