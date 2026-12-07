# Session 21 — OpenSearch: Indexing & Querying
> You built your own inverted index in Session 5 and BM25 in Session 8. Today you step into a real distributed search engine—**OpenSearch**—and see how clusters, shards, mappings, analyzers, and the `_bulk` API turn those exact concepts into a production REST service.

## What you'll learn
- How an OpenSearch cluster splits an index into **shards** and **replicas**
- Why **mappings** matter (`text` vs. `keyword` vs. `float`) and how to inspect tokens with `_analyze`
- Indexing at speed with the **NDJSON `_bulk` API** and running `match`, `term`, `range`, and `bool` queries
- **Sidebar**: how Lucene uses **FSTs** (Finite State Transducers) for term dictionaries and **BKD trees** for fast numeric/geo ranges

## Concepts

### 21.1 Cluster, index, shards, and replicas

```mermaid
flowchart TB
    C["OpenSearch Cluster"] --> N1["Node 1"]
    C --> N2["Node 2"]
    subgraph N1 ["Node 1"]
        S0P["Shard 0 (Primary)<br/>docs 0..63"]
        S1R["Shard 1 (Replica)<br/>backup of docs 64..127"]
    end
    subgraph N2 ["Node 2"]
        S1P["Shard 1 (Primary)<br/>docs 64..127"]
        S0R["Shard 0 (Replica)<br/>backup of docs 0..63"]
    end
```

An OpenSearch **index** looks like one logical table to your app, but under the hood it splits documents across **shards**—each shard is a complete self-contained Lucene inverted index!
- **Primary shards** let you spread 100 million documents across multiple machines and search them in parallel.
- **Replica shards** are live copies stored on *different* nodes so (a) if a server dies, zero data is lost, and (b) read queries run twice as fast across both primary and replica.

Analogy: splitting a giant encyclopedia into Volumes A–M and N–Z (shards) and keeping a photocopy of each volume in a second building (replicas). Key terms: **cluster**, **shard**, **replica**, **Lucene segment**.

### 21.2 Mappings & the text analyzer pipeline

```mermaid
flowchart LR
    Raw["Raw Input:<br/>'Wireless HEADPHONES!'"] --> CF["1. Char Filter<br/>strip HTML / normalize"]
    CF --> Tok["2. Tokenizer<br/>['Wireless', 'HEADPHONES']"]
    Tok --> TF["3. Token Filters<br/>lowercase + stopwords"]
    TF --> Out["Indexed Terms:<br/>['wireless', 'headphones']"]
```

Before indexing documents, you declare a **mapping** telling OpenSearch how each field should be stored:
- **`text`** (for `name`, `description`): Passes through the **analyzer pipeline** (tokenize + lowercase + optionally remove stopwords) so searching `"headphones"` matches `"Wireless HEADPHONES!"`.
- **`keyword`** (for `category`, `sku`): Stored **exact, unanalyzed**—so `term: {"category": "electronics"}` matches `"electronics"` strictly, and never breaks `"New York"` into `"new"` and `"york"`.
- **`float` / `integer`** (for `price`): Indexed numerically for fast `range` filters (`gte: 20, lt: 100`).

You can test what OpenSearch actually puts in its dictionary at any time by calling `POST /products/_analyze`!

Analogy: `text` puts words through a grinder so `"Running Shoes!"` matches `"running"`; `keyword` puts the string in a sealed zip-lock bag so only an exact match opens it. Key terms: **mapping**, **analyzer**, **`text` vs `keyword`**, **`_analyze`**.

### 21.3 Sidebar: FSTs and BKD trees under the hood

<svg viewBox="0 0 680 185" width="100%" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="FST term dictionary and BKD numeric tree">
  <rect width="680" height="185" rx="10" fill="#F8FAFC" stroke="#E2E8F0"/>
  <rect x="20" y="20" width="305" height="145" rx="8" fill="#FFFFFF" stroke="#CBD5E1"/>
  <text x="172" y="44" text-anchor="middle" font-family="sans-serif" font-size="13" font-weight="700" fill="#0369A1">FST: Compressed Term Prefix Graph</text>
  <circle cx="60" cy="105" r="14" fill="#E0F2FE" stroke="#0284C7"/>
  <text x="60" y="109" text-anchor="middle" font-family="monospace" font-size="11" fill="#0F172A">0</text>
  <line x1="74" y1="105" x2="128" y2="105" stroke="#0284C7" stroke-width="2"/>
  <text x="101" y="96" text-anchor="middle" font-family="monospace" font-size="11" fill="#0369A1">cat</text>
  <circle cx="142" cy="105" r="14" fill="#E0F2FE" stroke="#0284C7"/>
  <text x="142" y="109" text-anchor="middle" font-family="monospace" font-size="11" fill="#0F172A">1</text>
  <line x1="154" y1="98" x2="215" y2="75" stroke="#0284C7" stroke-width="2"/>
  <text x="184" y="76" text-anchor="middle" font-family="monospace" font-size="11" fill="#0369A1">s → p4</text>
  <line x1="154" y1="112" x2="215" y2="135" stroke="#0284C7" stroke-width="2"/>
  <text x="184" y="140" text-anchor="middle" font-family="monospace" font-size="11" fill="#0369A1">alog → p9</text>
  <text x="172" y="158" text-anchor="middle" font-family="sans-serif" font-size="10.5" fill="#475569">Shares prefixes &amp; fits term index in RAM</text>

  <rect x="355" y="20" width="305" height="145" rx="8" fill="#FFFFFF" stroke="#CBD5E1"/>
  <text x="507" y="44" text-anchor="middle" font-family="sans-serif" font-size="13" font-weight="700" fill="#065F46">BKD Tree: Fast Numeric Ranges</text>
  <rect x="442" y="60" width="130" height="24" rx="4" fill="#ECFDF5" stroke="#059669"/>
  <text x="507" y="76" text-anchor="middle" font-family="monospace" font-size="11" fill="#065F46">price &lt;= $100 ?</text>
  <line x1="475" y1="84" x2="425" y2="112" stroke="#059669" stroke-width="2"/>
  <line x1="539" y1="84" x2="589" y2="112" stroke="#059669" stroke-width="2"/>
  <rect x="372" y="112" width="106" height="24" rx="4" fill="#F1F5F9" stroke="#94A3B8"/>
  <text x="425" y="128" text-anchor="middle" font-family="monospace" font-size="10.5" fill="#0F172A">[$10..$99]</text>
  <rect x="536" y="112" width="106" height="24" rx="4" fill="#F1F5F9" stroke="#94A3B8"/>
  <text x="589" y="128" text-anchor="middle" font-family="monospace" font-size="10.5" fill="#0F172A">[$100..$500]</text>
  <text x="507" y="158" text-anchor="middle" font-family="sans-serif" font-size="10.5" fill="#475569">Skips whole price blocks in O(log N)</text>
</svg>

Two specialized data structures make OpenSearch vastly faster than a Python dict:
- **FST (Finite State Transducer)**: Compresses the entire term dictionary in RAM by sharing both prefixes and suffixes (like `"cat"`, `"cats"`, `"catalog"`), pointing directly to each term's postings offset on disk.
- **BKD Tree (Block k-d Tree)**: Inverted indexes are terrible at `price >= 20 AND price < 100`. Lucene stores numbers and GPS coordinates in a disk-friendly BKD tree so range queries skip entire price blocks without scanning documents.

Analogy: FST is a compressed dictionary thumb-index; BKD tree is a sorted price-range filing cabinet. Key terms: **FST**, **BKD tree**, **`_bulk` API**, **Query DSL**.

## Worked example
Send a mapping, bulk-index two products, and query the running OpenSearch-compatible API (live on port `3000` in this app, or `:9200` in local Docker):

```bash
curl -s -X PUT http://localhost:3000/products -H "Content-Type: application/json" \
  -d '{"mappings":{"properties":{"name":{"type":"text"},"category":{"type":"keyword"},"price":{"type":"float"}}}}'

curl -s -X POST http://localhost:3000/products/_search -H "Content-Type: application/json" \
  -d '{"query":{"bool":{"must":[{"match":{"name":"kettle"}}],"filter":[{"range":{"price":{"lt":50}}}]}}}'
```

Expected JSON shape:
```json
{"took":1,"hits":{"total":{"value":1},"hits":[{"_id":"p-003","_score":0.98," _source":{"name":"Wireless kettle 3","price":12.6}}]}}
```

## Environment
This web app runs an **in-memory OpenSearch-compatible REST server** directly on port `3000` (and `setup/docker-compose-opensearch.yml` is available for full Docker OpenSearch on `:9200`). You can also test every endpoint directly in the **Search Lab** panel!

## How this connects to the workshop
In the workshop you create the `products` index with explicit mappings, bulk-index all 128 products from `datasets/fallback_products.json`, inspect token streams via `_analyze`, and compare `match`, `term`, `range`, and `bool` queries.

## Common pitfalls
- **Using `term` on a `text` field with uppercase**: `term: {"name": "Lamp"}` fails if `name` was lowercased to `"lamp"` at index time! Use `match` for `text` fields and `term` only for `keyword` fields.
- **Indexing products one-by-one in a 10,000-item loop**: Always batch documents with `POST /_bulk` (NDJSON pairs of action + document) for 50× faster indexing.
- **Putting filters inside `must` instead of `filter`**: `filter` skips BM25 scoring (faster + cacheable) while `must` affects relevance scores.
- **Forgetting the trailing newline in `_bulk` NDJSON**: Every bulk request body must end with `\n` or the parser rejects the final document.

## Self-check quiz
1. Why does OpenSearch separate `primary` shards from `replica` shards?
<details><summary>Answer</summary>Primary shards partition data across nodes for horizontal write/search scale; replica shards hold copies on other nodes for fault tolerance and higher read throughput.</details>

2. When should a field be mapped as `keyword` instead of `text`?
<details><summary>Answer</summary>For exact identifiers, categories, tags, and statuses (e.g., <code>category = "electronics"</code>) that should never be split into lowercase tokens or partially matched.</details>

3. What does the `_analyze` endpoint show you?
<details><summary>Answer</summary>The exact sequence of normalized tokens generated by an analyzer for a piece of text, making tokenization and stopword bugs immediately visible.</details>

4. Why does Lucene store numeric fields in a BKD tree rather than an inverted index?
<details><summary>Answer</summary>An inverted index excels at exact term lookup, whereas a BKD tree groups nearby numeric values hierarchically so range queries like <code>price &lt; 50</code> avoid scanning thousands of distinct price postings.</details>

5. What is the difference between `bool.must` and `bool.filter`?
<details><summary>Answer</summary>Both require documents to match, but <code>must</code> computes and adds BM25 relevance scores whereas <code>filter</code> returns pure yes/no membership without affecting scores.</details>

## Next
[→ Start the workshop](workshop/WORKSHOP.md)
