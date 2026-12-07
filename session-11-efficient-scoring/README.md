# Session 11 — Efficient Scoring, Compression & Pruning
> Speed is rarely about a faster CPU—it is about doing **less work**. Today you compress postings lists 4× smaller, leap over useless blocks with skip pointers, and discover why "fewer comparisons" and "faster wall-clock" do not always agree.

## What you'll learn
- **Delta encoding + LEB128 Varint compression**: turning 4-byte integers into 1-byte gaps (`4.00×` smaller index)
- **Skip pointers**: jumping across sorted blocks safely using **block maximums** (and the silent bug if you store block minimums)
- **Block-Max WAND**: how real engines stop top-k scoring early without reading whole postings lists
- **DAAT vs TAAT**: why production search engines advance document-by-document instead of term-by-term
- **Benchmark honesty**: why `6.24×` fewer comparisons can still run slower in pure Python yet crush at million-document scale

## Concepts

### 11.1 Delta encoding + Varint: shrink sorted postings 4×

![Measured corpus compression: raw int32 19,044 bytes drops to 4,761 bytes (4.00x smaller)](images/11-02-compression-size.png)
![Varint byte cost grows gently with magnitude](images/11-03-varint-growth.png)

Sorted document IDs (`[8, 10, 12, 17, 18, 38]`) waste space when stored as raw 4-byte (`int32`) integers—especially when millions of postings march upward by small steps. Two tricks combine to fix this:
1. **Delta encoding (gaps)**: store the *difference* between consecutive IDs instead of absolute IDs: `[8, 2, 2, 5, 1, 20]`. You can always reconstruct the originals with a running sum!
2. **Varint (LEB128 variable-length integer)**: reserve the top bit (`bit 7`) of each byte as a *"more bytes follow"* flag, storing **7 data bits per byte**:
   - Numbers `0..127` fit inside **1 byte** (`0xxxxxxx`).
   - Larger gaps (`128..16,383`) take **2 bytes** (`1xxxxxxx 0xxxxxxx`).

Because almost every posting gap in a dense index is under 128, our 4,761 corpus postings shrink from **19,044 bytes down to 4,761 bytes—4.00× smaller**, fitting more of the index right inside fast CPU cache! **Key terms**: **delta encoding**, **varint (LEB128)**, **gap**, **index compression**.

### 11.2 Skip pointers: leaping over blocks safely

<svg viewBox="0 0 720 205" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="Skip pointers annotated with each block's maximum doc_id skipping safely when target exceeds block max">
  <rect width="720" height="205" rx="12" fill="#f8fafc"/>
  <text x="360" y="26" text-anchor="middle" font-family="system-ui, sans-serif" font-size="13.5" font-weight="700" fill="#0f172a">Skip Pointers Store Block MAX (Target = doc 42)</text>
  <path d="M 60,72 Q 150,36 240,72" fill="none" stroke="#16a34a" stroke-width="2.5"/>
  <polygon points="240,72 230,66 234,76" fill="#16a34a"/>
  <text x="150" y="48" text-anchor="middle" font-family="system-ui, sans-serif" font-size="11.5" font-weight="700" fill="#065f46">max=12 &lt; 42: SKIP BLOCK!</text>
  <path d="M 248,72 Q 340,36 432,72" fill="none" stroke="#16a34a" stroke-width="2.5"/>
  <polygon points="432,72 422,66 426,76" fill="#16a34a"/>
  <text x="340" y="48" text-anchor="middle" font-family="system-ui, sans-serif" font-size="11.5" font-weight="700" fill="#065f46">max=39 &lt; 42: SKIP BLOCK!</text>
  <path d="M 440,72 Q 525,38 610,72" fill="none" stroke="#dc2626" stroke-width="2" stroke-dasharray="5,3"/>
  <text x="525" y="48" text-anchor="middle" font-family="system-ui, sans-serif" font-size="11.5" font-weight="700" fill="#991b1b">max=58 &gt;= 42: STOP &amp; WALK</text>
  <rect x="44" y="78" width="184" height="44" rx="6" fill="#f1f5f9" stroke="#94a3b8"/>
  <text x="136" y="104" text-anchor="middle" font-family="ui-monospace, monospace" font-size="13" fill="#475569">2   5   8   12</text>
  <rect x="236" y="78" width="184" height="44" rx="6" fill="#f1f5f9" stroke="#94a3b8"/>
  <text x="328" y="104" text-anchor="middle" font-family="ui-monospace, monospace" font-size="13" fill="#475569">19  24  31  39</text>
  <rect x="428" y="78" width="248" height="44" rx="6" fill="#dcfce7" stroke="#16a34a" stroke-width="2"/>
  <text x="552" y="104" text-anchor="middle" font-family="ui-monospace, monospace" font-size="13" font-weight="700" fill="#166534">40  42★  51  58</text>
  <rect x="44" y="138" width="632" height="50" rx="8" fill="#fef2f2" stroke="#fca5a5"/>
  <text x="60" y="158" font-family="system-ui, sans-serif" font-size="12" font-weight="700" fill="#991b1b">Critical Safety Rule — NEVER store a block's FIRST doc_id:</text>
  <text x="60" y="176" font-family="system-ui, sans-serif" font-size="11.5" fill="#7f1d1d">If Block 3 stored first=40 (&lt; 42), you would jump OVER Block 3 straight past doc 42 and silently lose matches!</text>
</svg>

When intersecting `"jupiter"` with a long postings list hunting for `doc 42`, walking one element at a time wastes effort. **Skip pointers** divide sorted postings into blocks (e.g., every 4 or 32 IDs) and store each block's **maximum document ID**:
- Whenever `block_max < target` (`12 < 42`, `39 < 42`), **nothing inside that block can match**, so you jump straight to the start of the next block.
- The instant `block_max >= target` (`58 >= 42`), you stop skipping and walk inside that block!

Recording a block's *first* ID instead of its *maximum* ID is one of the sneakiest IR bugs: no exception is thrown, yet documents like `42` vanish silently. **Key terms**: **skip pointer**, **block maximum**, **pruning**, **silent drop**.

### 11.3 Early termination & Block-Max WAND

```mermaid
flowchart LR
    H["Maintain Top-K Min-Heap<br/>Current 10th-best score = θ"] --> Check{"Can next block's<br/>MAX possible score<br/>beat θ?"}
    Check -->|"No (max_upper <= θ)"| Skip["PRUNE entire block<br/>Skip scoring!"]
    Check -->|"Yes (max_upper > θ)"| Score["Decompress &amp; score block<br/>Update top-K heap θ"]
```

If a user only views the **top 10 results**, scoring 5 million weak matches is wasted effort. Production engines like Lucene/OpenSearch use **Block-Max WAND**: each compressed postings block stores its highest possible BM25 term impact (`block_max_score`).

During retrieval, the engine tracks the 10th-best score found so far (`threshold θ`). Whenever a document's combined upper bound across remaining query blocks falls below `θ`, it **cannot mathematically enter the top 10**—so that entire block is skipped without even decompressing! We demonstrate WAND conceptually here and rely on OpenSearch's native engine in **Sessions 21–23**. **Key terms**: **early termination**, **Block-Max WAND**, **upper bound**, **top-k heap**.

### 11.4 DAAT vs TAAT scoring strategies

```mermaid
flowchart TB
    subgraph TAAT["TAAT (Term-at-a-Time) — High RAM"]
        T1["Walk all of 'bread' -> update giant doc_scores[N] array"] --> T2["Walk all of 'sauce' -> update giant doc_scores[N] array"]
    end
    subgraph DAAT["DAAT (Document-at-a-Time) — Low RAM + Early Stop"]
        D1["Advance aligned cursors across 'bread' &amp; 'sauce' together per doc"] --> D2["Compute final score for doc_i -> push to tiny Top-K heap"]
    end
```

Two classic ways to evaluate multi-term queries:
- **TAAT (Term-at-a-Time)**: scans term 1's entire postings list, accumulating partial scores into a giant array covering every document in memory, then scans term 2. High RAM footprint and hard to early-terminate.
- **DAAT (Document-at-a-Time)**: keeps one cursor per query term, advances them together in ascending `doc_id` order, computes each document's final score immediately, and keeps only a tiny `k`-item min-heap in RAM. Every major modern search engine uses **DAAT**. **Key terms**: **DAAT**, **TAAT**, **score accumulator**, **streaming top-k**.

### 11.5 Honest benchmark: fewer comparisons ≠ always faster wall-clock

![Skip pointers cut comparisons 6.24x yet run slower on tiny Python lists due to interpreter overhead](images/11-04-comparisons-vs-time.png)

Look closely at those two measured bars from the 204-document corpus:
- Skip pointers slashed postings examined by **6.24×** (`14,474 → 2,320`).
- Yet pure Python wall-clock time actually went **up** (`0.149 ms → 0.550 ms`)!

Why isn't that a bug? Because on a tiny 145-item list, built-in `x in list` runs inside a tight C loop at memory speed, whereas Python skip-pointer loop bookkeeping costs more CPU nanoseconds per hop than a flat C scan! Count **comparisons / postings decoded** to predict asymptotic algorithm gains at 10-million-document scale—then measure **wall-clock latency** to verify where cross-over happens in your runtime! **Key terms**: **operation count**, **wall-clock latency**, **interpreter overhead**, **scale crossover**.

## Worked example

Encode a real postings list using **delta + varint**, verify 4× byte savings, and decode back losslessly:

```python
def delta_encode(nums):
    return [nums[0]] + [nums[i] - nums[i - 1] for i in range(1, len(nums))] if nums else []

def delta_decode(gaps):
    out = []
    for g in gaps:
        out.append(g if not out else out[-1] + g)
    return out

def varint_encode(n):
    out = bytearray()
    while n >= 128:
        out.append((n & 0x7F) | 0x80)  # keep 7 bits, set continuation bit
        n >>= 7
    out.append(n)
    return bytes(out)

postings_python = [8, 10, 12, 17, 18, 38]
gaps = delta_encode(postings_python)
packed = b"".join(varint_encode(g) for g in gaps)

print("raw postings:", postings_python, f"({len(postings_python) * 4} bytes int32)")
print("delta gaps:  ", gaps)
print("varint bytes:", len(packed), "bytes (4.0x smaller!)")
print("varint(100000) bytes:", len(varint_encode(100000)))
print("round-trip lossless:", delta_decode(gaps) == postings_python)
```

Expected output:

```text
raw postings: [8, 10, 12, 17, 18, 38] (24 bytes int32)
delta gaps:   [8, 2, 2, 5, 1, 20]
varint bytes: 6 bytes (4.0x smaller!)
varint(100000) bytes: 3
round-trip lossless: True
```

All 6 postings compress from `24` bytes down to `6` bytes (1 byte per gap) and decode back bit-for-bit identically.

## How this connects to the workshop
In `workshop/WORKSHOP.md`, you build delta encoding, LEB128 varint encode/decode, and block-max skip pointers on top of Session 06's intersection algorithm, then verify lossless round-trips across all 48,841 corpus term pairs. **Sessions 12–14** shift gears from compressing lexical postings to searching dense neural **embeddings**!

## Common pitfalls
- **Storing a skip block's FIRST doc ID instead of its MAX doc ID**: silently skips past valid matching documents inside that block with zero errors raised.
- **Assuming `varint_encode(0)` takes 0 bytes**: `0` still requires 1 byte (`0x00`) so the decoder knows a gap of 0 exists.
- **Delta-encoding unsorted lists**: produces negative gaps (`-12`) which break unsigned LEB128 varint loops.
- **Confusing fewer loop steps with guaranteed wall-clock speedups on small inputs**: Python/JS interpreter dispatch overhead can dominate until lists grow into thousands or millions of entries.
- **Trying to optimize WAND before verifying correctness**: always assert `fast_topk == brute_force_topk` first.

## Self-check quiz
1. Why do **delta encoding** and **varint** work far better together than either one alone on sorted postings?
2. A skip block covers `[40, 42, 51, 58]` and you are searching for `doc_id = 42`. Why must the skip pointer store `58` (block max) instead of `40` (block min)?
3. Explain why **DAAT** uses dramatically less RAM than **TAAT** on a 50-million-document index.
4. How does **Block-Max WAND** safely skip entire postings blocks when computing top-10 BM25 scores?
5. Why were skip pointers 6.24× cheaper in comparisons yet slower in milliseconds on the 204-doc corpus?

<details>
<summary>Answers</summary>

1. Delta encoding shrinks large ascending doc IDs into tiny gaps (`1..20`), and varint takes advantage of small numbers by packing each value under `128` into a single byte instead of 4 bytes.
2. You can only skip a block when *every* ID inside it is strictly smaller than your target. Storing `max = 58` proves whether `target > 58`; storing `min = 40 < 42` would skip right past `42` and drop a true match.
3. TAAT keeps an accumulator score array across all 50M documents while looping term by term; DAAT walks all term lists together, scores one document at a time, and keeps only a 10-slot min-heap.
4. It tracks the 10th-best score (`θ`) seen so far and compares it to each block's stored upper-bound score (`block_max`). If the upper bound cannot exceed `θ`, that block can never enter the top 10.
5. On short lists (~145 items), Python's native `in list` executes inside compiled C at memory speed, whereas explicit skip-pointer checks incur Python interpreter loop overhead per block. At million-doc scale, skip pointers win decisively.
</details>

## Next
[→ Start the workshop](workshop/WORKSHOP.md) — build delta+varint compression and verify skip pointers.
