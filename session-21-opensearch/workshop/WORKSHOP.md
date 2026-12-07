# Workshop 21 — OpenSearch Indexing, Analyzers & Queries (≈45 min)

Today you move from hand-rolled dictionaries to OpenSearch's REST API—declaring field mappings, testing the analyzer on tricky strings, bulk-loading all 128 products, and running `match`, `term`, `range`, and `bool` queries.

**What you will walk away with:** a live `products` index loaded via `_bulk`, hands-on familiarity with `_analyze`, and a working suite of `match`, `term`, `range`, and `bool` queries (testable both via HTTP/script and in the web **Search Lab**).

## Setup
Use either the built-in OpenSearch-compatible endpoint at `http://localhost:3000` (or the **Search Lab** tab in the Course Reader) or local Docker OpenSearch on `http://localhost:9200`.

## The journey

### Stop 1 — Create `products` index & test `_analyze` (≈12 min)
Send `PUT /products` with explicit mappings:
- `name`, `description` → `text`
- `category` → `keyword`
- `price` → `float`

Then call `POST /products/_analyze` with `{"analyzer": "standard", "text": "Wireless HEADPHONES & Wi-Fi!"}` and compare against `{"analyzer": "keyword", "text": "Wireless HEADPHONES & Wi-Fi!"}`.

**Checkpoint:** `standard` returns `["wireless", "headphones", "wi-fi"]`, while `keyword` keeps the full original string intact.
*What you just learned: mappings control how text is transformed before entering the index.*

### Stop 2 — Bulk-index all 128 products (≈12 min)
Read `datasets/fallback_products.json`, format each product into an NDJSON pair (`{"index": {"_index": "products", "_id": p["id"]}}\n{...}\n`), and POST to `/_bulk`. Verify `POST /products/_count` returns `128`.

**Checkpoint:** `count == 128` in one HTTP request.
*What you just learned: `_bulk` NDJSON indexes hundreds of documents in a single round-trip.*

### Stop 3 — Run `match`, `term`, `range`, and `bool` queries (≈16 min)
Run and compare:
1. `match`: `{"query": {"match": {"name": "kettle"}}}`
2. `term`: `{"query": {"term": {"category": "kitchen"}}}`
3. `range`: `{"query": {"range": {"price": {"gte": 10, "lt": 50}}}}`
4. `bool`: match `"durable"` in `description`, `must_not` category `"sports"`, `filter` `price < 100`.

## Expected output
```text
POST /products/_count  -> 128
Query "kettle"         -> top hit: p-003 Wireless kettle 3 ($12.60)
Bool filter (< $100)   -> 10 matching electronics/kitchen/books hits, 0 sports hits
```

## Stretch goals (optional)
- Test `"operator": "and"` inside a multi-word `match` query (`"wireless kettle"`) and observe how recall tightens compared to default `"or"`.

## Where this leads
OpenSearch gives you rock-solid BM25 lexical search and structured filters. In **Session 22**, you combine those BM25 hits with Session 14's semantic vector search using **Reciprocal Rank Fusion** and a **cross-encoder reranker**.
