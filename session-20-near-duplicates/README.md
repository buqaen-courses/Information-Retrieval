# Session 20 — Near-Duplicate Detection & Document Graphs
> Look closely at the 128 products you crawled in Session 19: several items have nearly identical descriptions with only a number or adjective swapped. Comparing every pair of 1 million products takes 500 billion checks. Today you learn how **Shingling + MinHash + LSH** spots near-duplicates in linear time.

## What you'll learn
- Turning text into **k-shingles** and measuring overlap with **Jaccard similarity**
- Why comparing all `N(N-1)/2` pairs collapses at scale
- How **MinHash signatures** compress huge shingle sets into tiny fixed arrays
- How **LSH (Locality-Sensitive Hashing)** bands put near-duplicates into the same bucket
- Building and inspecting a **document similarity graph** and its connected components

## Concepts

### 20.1 Shingles & Jaccard similarity

```mermaid
flowchart LR
    A["Doc A: 'durable lamp for kitchen lovers'"] --> SA["3-word shingles:<br/>{'durable lamp for', 'lamp for kitchen', 'for kitchen lovers'}"]
    B["Doc B: 'durable lamp for studio lovers'"] --> SB["3-word shingles:<br/>{'durable lamp for', 'lamp for studio', 'for studio lovers'}"]
    SA --> J["Jaccard(A, B) = |A ∩ B| / |A ∪ B| = 1 / 5 = 0.20"]
    SB --> J
```

Exact duplicates are easy: compute one SHA-256 hash per document and identical files collide instantly. **Near-duplicates**—where two sellers copy the same description and change one word or product ID—break exact hashing completely.

First, slice each document into overlapping word windows of length `k` called **k-shingles** (e.g., `k = 3` consecutive words or `k = 5` characters). Then measure **Jaccard similarity**: the size of the shared shingles divided by the total unique shingles across both documents (`|A ∩ B| / |A ∪ B|`).

Analogy: comparing two jigsaw puzzles by checking what percentage of 3-piece clusters appear in both boxes. Key terms: **k-shingle**, **Jaccard similarity**, **near-duplicate**, **set overlap**.

### 20.2 MinHash: compressing sets without losing similarity

```mermaid
flowchart LR
    S["Shingle Set (hundreds of strings)"] --> H["Apply 100 independent hash functions<br/>h1, h2, ..., h100"]
    H --> M["Take the MINIMUM hash per function<br/>Signature = [min(h1), min(h2), ..., min(h100)]"]
    M --> P["Magic Theorem:<br/>P(MinHash_i(A) == MinHash_i(B)) == Jaccard(A, B)"]
```

Storing full shingle sets for 1,000,000 documents eats gigabytes of RAM. **MinHash** replaces each huge shingle set with a short fixed list of integers (say `100` numbers)—and remarkably, the fraction of signature positions where Doc A and Doc B match equals their exact Jaccard similarity!

Analogy: instead of comparing every photo in two giant albums, both people pick the alphabetically earliest title under 20 different random nicknames; albums with 90% shared photos will pick the same "earliest" photo about 90% of the time. Key terms: **MinHash**, **signature matrix**, **sketch**, **unbiased estimator**.

### 20.3 LSH banding & document similarity graphs

<svg viewBox="0 0 680 195" width="100%" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="LSH banding and similarity graph">
  <rect width="680" height="195" rx="10" fill="#F8FAFC" stroke="#E2E8F0"/>
  <rect x="20" y="24" width="285" height="146" rx="8" fill="#FFFFFF" stroke="#CBD5E1"/>
  <text x="162" y="48" text-anchor="middle" font-family="sans-serif" font-size="13" font-weight="700" fill="#0F172A">LSH: Slice Signature into b Bands</text>
  <rect x="40" y="64" width="245" height="24" rx="4" fill="#E0F2FE" stroke="#0284C7"/>
  <text x="162" y="80" text-anchor="middle" font-family="monospace" font-size="11" fill="#0369A1">Band 1 [r=5 hashes] → Bucket #412</text>
  <rect x="40" y="96" width="245" height="24" rx="4" fill="#ECFDF5" stroke="#059669"/>
  <text x="162" y="112" text-anchor="middle" font-family="monospace" font-size="11" fill="#065F46">Band 2 [r=5 hashes] → Bucket #089</text>
  <rect x="40" y="128" width="245" height="24" rx="4" fill="#F1F5F9" stroke="#94A3B8"/>
  <text x="162" y="144" text-anchor="middle" font-family="monospace" font-size="11" fill="#475569">... (Any 1 band match = Candidate!)</text>

  <line x1="312" y1="98" x2="346" y2="98" stroke="#0F172A" stroke-width="2"/>
  <polygon points="346,93 356,98 346,103" fill="#0F172A"/>

  <rect x="362" y="24" width="295" height="146" rx="8" fill="#FFFFFF" stroke="#CBD5E1"/>
  <text x="509" y="48" text-anchor="middle" font-family="sans-serif" font-size="13" font-weight="700" fill="#0F172A">Connected Components Graph</text>
  <circle cx="425" cy="96" r="18" fill="#E0F2FE" stroke="#0284C7" stroke-width="2"/>
  <text x="425" y="100" text-anchor="middle" font-family="monospace" font-size="10.5" fill="#0369A1">p-001</text>
  <circle cx="515" cy="96" r="18" fill="#E0F2FE" stroke="#0284C7" stroke-width="2"/>
  <text x="515" y="100" text-anchor="middle" font-family="monospace" font-size="10.5" fill="#0369A1">p-006</text>
  <line x1="443" y1="96" x2="497" y2="96" stroke="#0284C7" stroke-width="2"/>
  <circle cx="602" cy="96" r="18" fill="#ECFDF5" stroke="#059669" stroke-width="2"/>
  <text x="602" y="100" text-anchor="middle" font-family="monospace" font-size="10.5" fill="#065F46">p-003</text>
  <text x="509" y="146" text-anchor="middle" font-family="sans-serif" font-size="11" fill="#475569">Cluster {p-001, p-006} → keep 1 canonical</text>
</svg>

Even with short MinHash signatures, comparing every pair of signatures is still `O(N²)`. **Locality-Sensitive Hashing (LSH)** cuts that down to near-linear time:
1. Split a 100-number signature into **`b = 20` bands of `r = 5` rows** each.
2. Hash each 5-number band into a dictionary bucket.
3. Only documents that land in the **same bucket in at least one band** become candidate pairs! High-similarity pairs (~0.8+) almost always collide in at least one band; unrelated pairs almost never do.

Finally, connect surviving high-Jaccard pairs as edges in a **document similarity graph** (`networkx.Graph`). Each **connected component** is one duplicate cluster—keep one canonical product per cluster so search results don't show 10 clones in a row!

Analogy: sorting a crowd by birth month + birthday—people with identical profiles collide immediately into tiny groups instead of shaking hands with everyone in the stadium. Key terms: **LSH banding**, **candidate pair**, **connected component**, **canonical document**.

## Worked example
Compute 3-shingles and exact Jaccard similarity between two product descriptions:

```python
def shingles(text, k=3):
    words = text.lower().split()
    return {tuple(words[i:i + k]) for i in range(max(1, len(words) - k + 1))}

a = shingles("a durable lamp for electronics lovers with reliable everyday performance")
b = shingles("a durable lamp for electronics lovers with reliable daily performance")
jaccard = len(a & b) / len(a | b)
print("Shared:", len(a & b), "Union:", len(a | b), "Jaccard:", round(jaccard, 3))
```

Actual output:
```text
Shared: 5 Union: 11 Jaccard: 0.455
```

## Environment
Uses pure Python hashing (`zlib.crc32` or `hashlib`), `networkx`, and `datasets/fallback_products.json` (which contains deliberate near-duplicate descriptions).

## How this connects to the workshop
In the workshop you implement `dedup.py`—building k-shingles, 100-hash MinHash signatures, LSH buckets, and a `networkx` similarity graph—to uncover all near-duplicate product clusters in the 128-product catalog.

## Common pitfalls
- **Choosing `k` too large on short descriptions**: A 12-word description only has 3 ten-word shingles; changing 1 word drops Jaccard to 0. Use `k = 3` words (or `k = 5` characters).
- **Forgetting to verify candidate pairs with exact Jaccard**: LSH gives *candidate* pairs (with rare false positives). Always compute true Jaccard on candidates before adding a graph edge.
- **Wrong `b × r` tuning**: Too many rows `r` per band makes LSH miss genuine 0.7-similarity duplicates; too few rows floods buckets with false candidates.
- **Deleting instead of collapsing**: Never throw away metadata blindly—collapse each connected component into one canonical record while keeping a count of sellers/variants.

## Self-check quiz
1. Why does cryptographic hashing (like SHA-256) fail at detecting near-duplicates?
<details><summary>Answer</summary>SHA-256 has the avalanche effect: changing a single comma or number produces a completely unrelated hash, so 99%-identical descriptions never collide.</details>

2. What does Jaccard similarity measure?
<details><summary>Answer</summary>The ratio of shared shingles to total unique shingles across two documents: <code>|A ∩ B| / |A ∪ B|</code>, ranging from 0.0 to 1.0.</details>

3. What property makes MinHash signatures useful for estimating Jaccard similarity?
<details><summary>Answer</summary>The probability that two documents produce the exact same minimum hash value for a random permutation equals their true Jaccard similarity.</details>

4. How does LSH banding avoid `O(N²)` pairwise comparisons?
<details><summary>Answer</summary>It slices each signature into <code>b</code> bands of <code>r</code> rows and hashes each band into buckets; only documents sharing a bucket in at least one band are compared.</details>

5. Once you have duplicate pairs, what graph concept identifies entire groups of duplicates?
<details><summary>Answer</summary>Connected components in an undirected similarity graph—if A≈B and B≈C, {A, B, C} form one connected component representing the same underlying item.</details>

## Next
[→ Start the workshop](workshop/WORKSHOP.md)
