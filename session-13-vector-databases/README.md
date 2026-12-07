# Session 13 — Vector Databases & Approximate Nearest Neighbors (ANN)
> Session 12 proved that 384-D embeddings solve the vocabulary gap—and also hit a brute-force scaling wall at millions of documents. Today you unlock sub-millisecond vector search using **HNSW**, **IVF**, and **Product Quantization (PQ)**.

## What you'll learn
- Why classic **1D B-trees** fail completely on high-dimensional **"nearest neighbor"** proximity queries
- **HNSW (Hierarchical Navigable Small World)**: top-down multi-layer graph search (`Layer 2 → Layer 1 → Layer 0`)
- **IVF (Inverted File Index)**: clustering vectors into Voronoi buckets and tuning `nprobe`
- **Product Quantization (PQ)**: shrinking `384 float32` vectors (`1,536` bytes) down to `16` bytes (**96× compression**)
- Vector database architectures: embedded stores (**LanceDB / Milvus Lite**) vs servers (**Milvus**) vs hybrid engines (**OpenSearch k-NN**)

## Concepts

### 13.1 Why a B-tree cannot find nearest vectors

```mermaid
flowchart LR
    subgraph B["1D B-Tree (Ordered Numbers)"]
        B1["Keys sorted: 3, 7, 12, 18, 23, 31"] --> B2["Range '15..25' = contiguous slice<br/>1D order tells you where to stop"]
    end
    subgraph ANN["384-D Vector Space (No 1D Order)"]
        A1["Points float in 384 directions"] --> A2["'Nearest to query q' = spherical neighborhood<br/>Requires Graph (HNSW) or Partition (IVF) ANN"]
    end
```

In Session 02, a **B-tree** answered numeric range filters (`50 <= price <= 80`) in microseconds because prices sit along a single sorted 1D line.

Vectors have **no single sorted line**: two points can agree closely on coordinate #1 while sitting miles apart across coordinates #2–#384! Asking *"find the 10 nearest vectors to `q`"* is a **geometric shape problem** in 384 dimensions, not a 1D range slice. Trading 1–3% exactness (**Approximate** Nearest Neighbor, or **ANN**) lets us jump directly to the neighborhood around `q` in milliseconds instead of scanning millions of vectors. **Key terms**: **Approximate Nearest Neighbor (ANN)**, **recall vs latency trade-off**, **curse of dimensionality**.

### 13.2 HNSW: hierarchical skip-list highways over graphs

<svg viewBox="0 0 720 250" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="HNSW top-down search entering sparse Layer 2, descending to Layer 1, then refining in dense Layer 0">
  <rect width="720" height="250" rx="12" fill="#f8fafc"/>
  <text x="360" y="24" text-anchor="middle" font-family="system-ui, sans-serif" font-size="13.5" font-weight="700" fill="#0f172a">HNSW Search Flows Top-Down: Sparse Highways (Layer 2) -&gt; Dense Streets (Layer 0)</text>
  <rect x="24" y="38" width="672" height="54" rx="8" fill="#eff6ff" stroke="#93c5fd"/>
  <text x="38" y="69" font-family="system-ui, sans-serif" font-size="12" font-weight="700" fill="#1e40af">Layer 2 (Sparse)</text>
  <rect x="24" y="102" width="672" height="60" rx="8" fill="#fff7ed" stroke="#fdba74"/>
  <text x="38" y="136" font-family="system-ui, sans-serif" font-size="12" font-weight="700" fill="#c2410c">Layer 1 (Medium)</text>
  <rect x="24" y="172" width="672" height="64" rx="8" fill="#ecfdf5" stroke="#6ee7b7"/>
  <text x="38" y="208" font-family="system-ui, sans-serif" font-size="12" font-weight="700" fill="#065f46">Layer 0 (All Docs)</text>
  <rect x="148" y="49" width="68" height="30" rx="6" fill="#dc2626"/>
  <text x="182" y="69" text-anchor="middle" font-family="system-ui, sans-serif" font-size="12" font-weight="700" fill="#ffffff">Query q</text>
  <line x1="216" y1="64" x2="268" y2="64" stroke="#dc2626" stroke-width="2" stroke-dasharray="4,3"/>
  <circle cx="280" cy="64" r="11" fill="#3b82f6"/>
  <text x="280" y="68" text-anchor="middle" font-family="ui-monospace, monospace" font-size="11" font-weight="700" fill="#ffffff">A</text>
  <line x1="291" y1="64" x2="495" y2="64" stroke="#1e40af" stroke-width="2.5"/>
  <polygon points="493,59 503,64 493,69" fill="#1e40af"/>
  <circle cx="514" cy="64" r="11" fill="#2563eb"/>
  <text x="514" y="68" text-anchor="middle" font-family="ui-monospace, monospace" font-size="11" font-weight="700" fill="#ffffff">B</text>
  <text x="392" y="56" text-anchor="middle" font-family="system-ui, sans-serif" font-size="11" fill="#1e40af">1. Long highway hop A -&gt; B</text>
  <line x1="514" y1="75" x2="514" y2="114" stroke="#ea580c" stroke-width="2.2"/>
  <polygon points="509,112 519,112 514,120" fill="#ea580c"/>
  <circle cx="340" cy="132" r="9" fill="#cbd5e1" stroke="#64748b"/>
  <circle cx="514" cy="132" r="11" fill="#f97316"/>
  <text x="514" y="136" text-anchor="middle" font-family="ui-monospace, monospace" font-size="11" font-weight="700" fill="#ffffff">B</text>
  <line x1="525" y1="132" x2="578" y2="132" stroke="#c2410c" stroke-width="2.2"/>
  <polygon points="576,127 586,132 576,137" fill="#c2410c"/>
  <circle cx="598" cy="132" r="11" fill="#ea580c"/>
  <text x="598" y="136" text-anchor="middle" font-family="ui-monospace, monospace" font-size="11" font-weight="700" fill="#ffffff">C</text>
  <text x="642" y="136" font-family="system-ui, sans-serif" font-size="11" fill="#9a3412">2. Refine</text>
  <line x1="598" y1="143" x2="598" y2="184" stroke="#059669" stroke-width="2.2"/>
  <polygon points="593,182 603,182 598,190" fill="#059669"/>
  <circle cx="240" cy="204" r="7" fill="#cbd5e1"/>
  <circle cx="310" cy="204" r="7" fill="#cbd5e1"/>
  <circle cx="380" cy="204" r="7" fill="#cbd5e1"/>
  <circle cx="460" cy="204" r="7" fill="#cbd5e1"/>
  <circle cx="530" cy="204" r="7" fill="#cbd5e1"/>
  <circle cx="598" cy="204" r="10" fill="#10b981"/>
  <text x="598" y="208" text-anchor="middle" font-family="ui-monospace, monospace" font-size="10.5" font-weight="700" fill="#ffffff">C</text>
  <line x1="608" y1="204" x2="640" y2="204" stroke="#065f46" stroke-width="2.2"/>
  <polygon points="638,199 647,204 638,209" fill="#065f46"/>
  <circle cx="660" cy="204" r="12" fill="#047857" stroke="#064e3b" stroke-width="2"/>
  <text x="660" y="208" text-anchor="middle" font-family="system-ui, sans-serif" font-size="11" font-weight="700" fill="#ffffff">★</text>
  <text x="415" y="227" text-anchor="middle" font-family="system-ui, sans-serif" font-size="11" font-weight="600" fill="#065f46">3. Walk dense local neighbors to find exact nearest match ★</text>
</svg>

Think of **HNSW** as **Session 11's skip pointers scaled up to graphs**:
1. **Top Layer (Layer 2)**: contains only a few hub nodes separated by giant cross-country highway edges. A query enters here (`A`), jumps straight across the map to the closest hub (`B`), and stops once no Layer-2 neighbor beats `B`.
2. **Middle Layer (Layer 1)**: drops down from `B` into regional roads and walks greedily to closer hub `C`.
3. **Bottom Layer (Layer 0)**: holds *all* vectors connected to their nearest local neighbors; a short local walk around `C` pinpoints the winning match `★`!

Key build/query knobs: **`M`** (edges per node—more edges = higher recall, more RAM) and **`efSearch`** (how many candidate paths to explore at query time). Analogy: flying long-haul airport → regional train → local taxi to your destination street! **Key terms**: **HNSW**, **hierarchical graph**, **`M`**, **`efSearch`**.

### 13.3 IVF (Inverted File Index): partition first, scan one bucket

<svg viewBox="0 0 720 220" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="IVF k-means cluster regions C0 through C3 with query landing in C1 and scanning only C1">
  <rect width="720" height="220" rx="12" fill="#f8fafc"/>
  <rect x="30" y="20" width="380" height="180" rx="10" fill="#ffffff" stroke="#cbd5e1" stroke-width="1.5"/>
  <line x1="220" y1="20" x2="220" y2="200" stroke="#94a3b8" stroke-dasharray="5,4" stroke-width="1.5"/>
  <line x1="30" y1="110" x2="410" y2="110" stroke="#94a3b8" stroke-dasharray="5,4" stroke-width="1.5"/>
  <text x="50" y="42" font-family="system-ui, sans-serif" font-size="12.5" font-weight="700" fill="#2563eb">C0 (skipped)</text>
  <circle cx="120" cy="65" r="7" fill="#3b82f6"/>
  <circle cx="95" cy="80" r="4" fill="#93c5fd"/>
  <circle cx="145" cy="58" r="4" fill="#93c5fd"/>
  <circle cx="135" cy="86" r="4" fill="#93c5fd"/>
  <rect x="225" y="25" width="180" height="80" rx="6" fill="#fff7ed"/>
  <text x="236" y="43" font-family="system-ui, sans-serif" font-size="12.5" font-weight="700" fill="#c2410c">C1 (PROBED!)</text>
  <circle cx="315" cy="66" r="7" fill="#ea580c"/>
  <circle cx="290" cy="78" r="4" fill="#fb923c"/>
  <circle cx="342" cy="54" r="4" fill="#fb923c"/>
  <rect x="328" y="64" width="44" height="22" rx="4" fill="#dc2626"/>
  <text x="350" y="79" text-anchor="middle" font-family="system-ui, sans-serif" font-size="11" font-weight="700" fill="#ffffff">Query</text>
  <text x="50" y="132" font-family="system-ui, sans-serif" font-size="12.5" font-weight="700" fill="#16a34a">C2 (skipped)</text>
  <circle cx="125" cy="158" r="7" fill="#16a34a"/>
  <circle cx="100" cy="170" r="4" fill="#86efac"/>
  <circle cx="155" cy="148" r="4" fill="#86efac"/>
  <text x="236" y="132" font-family="system-ui, sans-serif" font-size="12.5" font-weight="700" fill="#64748b">C3 (skipped)</text>
  <circle cx="315" cy="158" r="7" fill="#64748b"/>
  <circle cx="288" cy="172" r="4" fill="#cbd5e1"/>
  <circle cx="344" cy="148" r="4" fill="#cbd5e1"/>
  <rect x="430" y="20" width="268" height="180" rx="10" fill="#ffffff" stroke="#cbd5e1" stroke-width="1.5"/>
  <text x="564" y="48" text-anchor="middle" font-family="system-ui, sans-serif" font-size="13.5" font-weight="700" fill="#0f172a">How IVF Cuts Work</text>
  <text x="448" y="76" font-family="system-ui, sans-serif" font-size="12" fill="#334155">1. Offline: run k-means to create</text>
  <text x="462" y="94" font-family="system-ui, sans-serif" font-size="12" fill="#334155">nlist centroids (e.g., 1,024 cells)</text>
  <text x="448" y="122" font-family="system-ui, sans-serif" font-size="12" fill="#334155">2. Online: check nearest nprobe</text>
  <text x="462" y="140" font-family="system-ui, sans-serif" font-size="12" fill="#334155">buckets (e.g., nprobe=1 -&gt; 4x less)</text>
  <text x="448" y="170" font-family="system-ui, sans-serif" font-size="11.5" font-weight="600" fill="#b91c1c">Boundary catch: bump nprobe &gt; 1 so</text>
  <text x="448" y="186" font-family="system-ui, sans-serif" font-size="11.5" font-weight="600" fill="#b91c1c">edge queries check neighbor buckets!</text>
</svg>

**IVF (Inverted File Index)** trades HNSW's graph RAM overhead for clean disk/partitioned **clustering**:
- Offline, `k-means` splits the vector space into `nlist` clusters (`C0..C3`). Each document lives in its closest centroid's bucket.
- Online, compare `query` against the centroids (only 4 or 1,024 tiny checks!), pick the closest **`nprobe`** clusters, and brute-force scan *only* those buckets.

Notice the trade-off: setting `nprobe = 1` scans minimal items, yet a query near the dashed border between `C1` and `C3` might miss its true neighbor just across the line in `C3`! Bumping `nprobe = 4` or `16` recovers near-perfect recall smoothly. **Key terms**: **IVF**, **`nlist` centroids**, **`nprobe`**, **Voronoi cell**.

### 13.4 Product Quantization (PQ): 96× smaller vectors in RAM

<svg viewBox="0 0 720 190" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="Product Quantization compresses 384 float32 numbers (1536 bytes) into 16 1-byte codebook IDs (16 bytes)">
  <rect width="720" height="190" rx="12" fill="#f8fafc"/>
  <text x="360" y="25" text-anchor="middle" font-family="system-ui, sans-serif" font-size="13.5" font-weight="700" fill="#0f172a">Product Quantization (PQ): 384 Floats (1,536 B) -&gt; 16 Codebook Bytes (96x Smaller!)</text>
  <rect x="28" y="44" width="664" height="44" rx="8" fill="#eff6ff" stroke="#3b82f6" stroke-width="1.5"/>
  <text x="360" y="71" text-anchor="middle" font-family="ui-monospace, monospace" font-size="13" font-weight="700" fill="#1e40af">Original Vector: 384 × float32 = 1,536 bytes  |  Split into 16 sub-vectors of 24 dims each</text>
  <line x1="120" y1="88" x2="120" y2="108" stroke="#64748b" stroke-width="1.8"/>
  <line x1="280" y1="88" x2="280" y2="108" stroke="#64748b" stroke-width="1.8"/>
  <line x1="440" y1="88" x2="440" y2="108" stroke="#64748b" stroke-width="1.8"/>
  <line x1="600" y1="88" x2="600" y2="108" stroke="#64748b" stroke-width="1.8"/>
  <rect x="44" y="110" width="152" height="36" rx="6" fill="#fff7ed" stroke="#f97316" stroke-width="1.5"/>
  <text x="120" y="133" text-anchor="middle" font-family="ui-monospace, monospace" font-size="12" font-weight="700" fill="#9a3412">Block 1 -&gt; ID 33</text>
  <rect x="208" y="110" width="152" height="36" rx="6" fill="#fff7ed" stroke="#f97316" stroke-width="1.5"/>
  <text x="284" y="133" text-anchor="middle" font-family="ui-monospace, monospace" font-size="12" font-weight="700" fill="#9a3412">Block 2 -&gt; ID 196</text>
  <rect x="372" y="110" width="152" height="36" rx="6" fill="#fff7ed" stroke="#f97316" stroke-width="1.5"/>
  <text x="448" y="133" text-anchor="middle" font-family="ui-monospace, monospace" font-size="12" font-weight="700" fill="#9a3412">... (13 more)</text>
  <rect x="536" y="110" width="144" height="36" rx="6" fill="#fff7ed" stroke="#f97316" stroke-width="1.5"/>
  <text x="608" y="133" text-anchor="middle" font-family="ui-monospace, monospace" font-size="12" font-weight="700" fill="#9a3412">Block 16 -&gt; ID 66</text>
  <text x="360" y="172" text-anchor="middle" font-family="system-ui, sans-serif" font-size="12" font-weight="700" fill="#065f46">Each ID (0..255) fits in 1 byte -&gt; Total = 16 bytes! Fast approximate distances via lookup tables.</text>
</svg>

![Measured storage sizes for 128 products x 384 dims across float32, float16, and PQ](images/13-06-storage-sizes.png)

At 100 million documents, `384 float32` vectors consume **153 GB of RAM**—expensive even before building HNSW edges! **Product Quantization (PQ)** solves memory bloat in three steps:
1. Slice each `384`-D vector into `16` short sub-vectors (`24` dims each).
2. Cluster each 24-D slice into `256` sub-centroids (`0..255` = **1 byte**).
3. Replace the raw `24` floats in each slice with its **1-byte codebook ID**.

Storage collapses from **1,536 bytes → 16 bytes (96× smaller!)**. For small corpora under ~10,000 docs, plain `float32` is already tiny and fast with zero recall loss; at billion-vector scale, combining **IVF + PQ** (or **HNSW + PQ**) keeps the entire index comfortably in RAM. **Key terms**: **Product Quantization (PQ)**, **codebook**, **sub-vector**, **memory compression**.

### 13.5 Vector database architectures: embedded vs server vs hybrid

```mermaid
flowchart LR
    E["Embedded Store<br/>(LanceDB / Milvus Lite)<br/>Runs inside your app process<br/>Zero Docker, files on disk"] --> When1["Best for: notebooks,<br/>prototypes &amp; &lt;1M vectors"]
    S["Dedicated Vector Server<br/>(Milvus / Qdrant)<br/>Separate service over gRPC/REST"] --> When2["Best for: shared teams,<br/>distributed sharding &amp; 10M+ docs"]
    H["Hybrid Search Engine<br/>(OpenSearch k-NN)<br/>Inverted Index + HNSW in one"] --> When3["Best for: combining BM25,<br/>price filters &amp; vectors (S21–S23)"]
```

You do not always need a heavy Docker cluster just to run ANN search: embedded engines like **LanceDB** or **Milvus Lite** keep HNSW/IVF indexes as ordinary local files, while **OpenSearch** (**Sessions 21–23**) integrates HNSW right beside its BM25 inverted index and B-tree price filters. **Key terms**: **embedded vector DB**, **client-server DB**, **OpenSearch k-NN**.

## Worked example

Verify the exact byte-footprint math behind `float32`, `float16`, and **16-code PQ** across 128 products vs 10 million documents:

```python
def memory_report(n_docs, dims=384, pq_codes=16):
    f32 = n_docs * dims * 4
    f16 = n_docs * dims * 2
    pq  = n_docs * pq_codes * 1
    return f32, f16, pq

for label, n in [("128 products", 128), ("10M documents", 10_000_000)]:
    f32, f16, pq = memory_report(n)
    print(f"{label:13s} | float32: {f32:>13,d} B | float16: {f16:>13,d} B | PQ: {pq:>11,d} B")
```

Expected output:

```text
128 products  | float32:       196,608 B | float16:        98,304 B | PQ:       2,048 B
10M documents | float32: 15,360,000,000 B | float16: 7,680,000,000 B | PQ: 160,000,000 B
```

Notice how `15.36 GB` of raw `float32` vectors shrinks down to just **`160 MB`** under 16-byte PQ (`96×` smaller)—leaving plenty of headroom for fast in-memory ANN search!

## How this connects to the workshop
In `workshop/WORKSHOP.md`, you inspect vector storage footprints, trace HNSW layer navigation and IVF `nprobe` recall trade-offs, and compare brute-force exact distances against approximate index lookups. **Session 14** puts Sessions 12 and 13 together into a complete semantic retrieval engine.

## Common pitfalls
- **Assuming HNSW starts searching at Layer 0**: search ALWAYS enters at the **top sparse layer** (highway hops) and descends step-by-step down to dense Layer 0.
- **Using a 1D B-tree on vector coordinates**: misses high-dimensional proximity neighbors completely because sorting along one coordinate breaks distances on the other 383 dimensions.
- **Leaving IVF `nprobe = 1` on clustered data**: misses true neighbors sitting just across a Voronoi cluster boundary.
- **Applying lossy PQ compression on tiny 200-doc datasets**: you lose precision with zero meaningful RAM savings—keep exact `float32` until memory actually hurts.
- **Ignoring memory overhead of HNSW edges**: raw `float32` vectors + `M=32` graph neighbor lists require substantially more RAM than flat arrays unless paired with `float16` or PQ.

## Self-check quiz
1. Why can't a classic sorted B-tree answer `"find the 10 nearest 384-D vectors to q"`?
2. Trace the path of a query inside an **HNSW** index from entry point to final answer. Does it start at Layer 0 or Layer 2?
3. In **IVF**, what is the speed-vs-recall effect of raising `nprobe` from `1` to `8`?
4. How does **Product Quantization (PQ)** turn a `1,536`-byte `float32` vector into `16` bytes (`96×` smaller)?
5. When is an embedded vector store preferable to a standalone distributed server, and when do you reach for OpenSearch k-NN?

<details>
<summary>Answers</summary>

1. A B-tree sorts keys along a 1D line, whereas proximity in 384 dimensions is a multi-dimensional spherical neighborhood—two vectors far apart in 1D coordinate order can still be nearest neighbors overall.
2. It starts at the **top sparse Layer 2** (taking long highway hops), descends to **Layer 1** to refine, and finishes in **dense Layer 0** to pick the closest local neighbors.
3. Raising `nprobe` scans 8 nearby Voronoi buckets instead of 1—recovering missed boundary neighbors (higher recall) at the cost of ~8× more distance checks per query (slightly higher latency).
4. It slices the 384-D vector into 16 blocks of 24 dims, maps each 24-D sub-vector to its closest centroid out of 256 codebook entries, and stores only the `1`-byte centroid ID per block (`16 × 1 = 16` bytes).
5. Use embedded stores (`LanceDB`, `Milvus Lite`) for local apps, notebooks, and under ~1M vectors with zero ops overhead; use **OpenSearch k-NN** when queries combine BM25 keywords, structured price/date filters, and HNSW vectors in one engine.
</details>

## Next
[→ Start the workshop](workshop/WORKSHOP.md) — inspect ANN tradeoffs, HNSW/IVF mechanics, and PQ compression ratios.