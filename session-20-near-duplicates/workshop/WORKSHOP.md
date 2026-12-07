# Workshop 20 — Near-Duplicate Detection with MinHash & LSH (≈45 min)

Today you uncover the deliberate near-duplicate product descriptions hidden inside the 128-product catalog—first using MinHash + LSH to find candidates fast, then building a `networkx` similarity graph to group duplicate clusters.

**What you will walk away with:** a tested `dedup.py` module implementing k-shingles, MinHash signatures, LSH banding, and connected-component clustering over `datasets/fallback_products.json`.

## Setup
Load the 128 products from `datasets/fallback_products.json` (or Session 19's `products.json`). Each item's text is `f"{p['name']} {p['description']}"`.

## The journey

### Stop 1 — Build k-shingles & MinHash signatures (≈15 min)
Create `shingle(text, k=3)` returning 3-word shingles (or 5-char shingles), then generate `num_hashes = 100` deterministic hash coefficients `(a, b)` modulo a large prime `P = (1 << 31) - 1` to compute a 100-element MinHash signature per product.

**Checkpoint:** Every product produces a 100-integer MinHash signature; two near-identical descriptions share `>= 75/100` signature entries.
*What you just learned: a 100-integer MinHash sketch preserves set overlap without storing raw shingles.*

### Stop 2 — Run LSH banding (`b = 20, r = 5`) (≈15 min)
Split each 100-int signature into 20 bands of 5 integers, hash each `(band_idx, tuple(band_vals))` into buckets, and collect every pair sharing at least one bucket. Verify candidates with exact shingle Jaccard `>= 0.70`.

**Checkpoint:** LSH checks far fewer than `128 * 127 / 2 = 8,128` pairs while recovering all true near-duplicate pairs.
*What you just learned: LSH turns quadratic search into fast bucket lookups.*

### Stop 3 — Build the similarity graph & connected components (≈10 min)
Add each confirmed pair `(id_a, id_b)` as an edge in `networkx.Graph()`, extract `nx.connected_components(G)`, and print each duplicate cluster.

## Expected output
```text
Indexed 128 products (100-hash MinHash, 20 bands x 5 rows)
LSH candidate pairs checked: 48 (vs 8,128 brute-force pairs)
Confirmed near-duplicate pairs (Jaccard >= 0.70): 8
Duplicate clusters:
  Cluster 1: ['p-001', 'p-006', ...]
  ...
Unique canonical items remaining: 120
```

## Stretch goals (optional)
- Render the similarity graph with `matplotlib` + `networkx.draw` highlighting duplicate clusters in accent color.

## Where this leads
Your catalog is now crawled, validated, and deduplicated. In **Session 21**, you load these clean products into **OpenSearch** and explore production mappings, analyzers, and query DSL.
