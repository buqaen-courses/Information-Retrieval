# Session 03 — Naive Search & the Idea of Indexing
> Session 01 opened one text file. What happens when a user searches 204 files—or 20 million—and why does pre-computing an index turn slow scans into microsecond lookups?

## What you'll learn
- The two fundamental strategies to answer a search query: **linear scan** vs **pre-built index**
- Why exact whole-token matching differs from brittle substring matching (`"art"` inside `"cart"`)
- Measured latency and scaling curves: **O(corpus)** growth vs **O(query)** lookup
- Why indexing does not eliminate work—it moves one scan *up front* so every query is instant
- How a `{term: [doc_ids]}` dictionary is one short step away from a full **inverted index**

## Concepts

### 03.1 One question, two strategies

```mermaid
flowchart TB
    Q["Query: 'rovers'"] --> A["Strategy A: Linear Scan<br/>Open every doc -> tokenize -> check match"]
    Q --> B["Strategy B: Index Lookup<br/>Look up index['rovers'] -> jump straight to matching docs"]
    A --> R["Same Exact Result Set"]
    B --> R
```

Every search engine answers one core question: *Given a query like `"rovers"`, which documents contain it?* Notice that Strategy A and Strategy B produce the **exact same matching document list**. The only difference is *when* the engine pays the cost of reading the corpus:
- **Linear scan**: read every file from scratch **on every single query**.
- **Pre-built index**: read every file **once** ahead of time, record every word's location in a lookup table, and answer every future query in a single dictionary lookup.

Analogy: looking for a recipe in a 400-page cookbook. You can either flip through pages 1 to 400 every time you cook (**linear scan**), or look at the alphabetical **index at the back of the book** and jump straight to pages 42 and 118 (**index lookup**). **Key terms**: **corpus**, **linear scan**, **index**, **lookup**.

### 03.2 Strategy A: the linear scan (honest, simple, unsustainable)

![Measured latency: linear scan (31.4 ms) vs index build (36.4 ms) vs dictionary lookup (0.098 microseconds)](images/03-02-scan-vs-lookup-timing.png)

A linear scan loops over every file in the corpus, splits the text into normalized **tokens** (`word.lower().strip(".,!?:;")`), and checks if the query term matches a whole token. Notice one crucial detail: you must check **whole tokens**, never raw substrings (`"art" in text` would wrongly match `"cart"` and `"start"`!).

Measured on our 204-document corpus (`datasets/corpus/`, ~270 bytes per file), one linear scan takes **31.4 ms**. That sounds small until you multiply by 1,000 searches (31.4 seconds) or imagine 2,000,000 documents (over 5 minutes *per search*).

Also look closely at the middle bar above: **building the dictionary takes 36.4 ms**—nearly identical to *one* scan! Indexing is not magic free lunch; it pays one scan's worth of work up front. **Key terms**: **token**, **whole-word match**, **index-time cost**, **query-time cost**.

### 03.3 Strategy B: the term-to-document dictionary

If we read each document once during indexing and record each term inside a dictionary (a hash table):

```python
{
    "rovers": ["doc-041", "doc-088"],
    "bread":  ["doc-005", "doc-006", "doc-017", ...],
    "python": ["doc-009", "doc-011", "doc-013", ...]
}
```

Once built, answering `"rovers"` requires **zero file opens**—just one dictionary hash lookup: `index.get("rovers", [])`. Measured on the exact same machine and corpus, that lookup takes **0.098 µs** (less than one ten-millionth of a second)—roughly **320,000× faster** than re-scanning the 204 files!

Two simple rules keep the dictionary accurate:
1. Apply the **exact same normalizer** (lowercase + punctuation strip) when indexing documents and when parsing the user's query.
2. **Deduplicate per document**: if `"bread"` appears 3 times in `doc-005`, append `"doc-005"` once (checking `if index[term][-1] != doc_id`), otherwise a single document floods your result list. **Key terms**: **dictionary index**, **query normalization**, **deduplication**.

### 03.4 How cost grows: `O(corpus)` vs `O(query)`

![Measured scaling curve as corpus size grows from 25 to 204 documents](images/03-03-cost-growth.png)

Big-O notation here answers one practical engineering question: *What happens to search latency when your company adds 10× more documents?*
- **Linear scan = `O(corpus)`**: going from 25 to 204 documents (8× larger corpus) makes the red scan curve roughly 8× slower. Double your catalog, double every user's wait time.
- **Dictionary lookup = `O(query)`**: across that same 8× corpus growth, the green hash-lookup line stays completely flat near zero. Looking up one word takes one hash jump whether the library holds 200 books or 20 million!

Analogy: vacuuming every room in a hotel scales with the size of the hotel (`O(building)`), whereas looking up a guest's room number at the front desk ledger stays fast no matter how many wings the hotel adds (`O(1)`). **Key terms**: **`O(corpus)`**, **`O(query)`**, **scalability**, **amortized cost**.

### 03.5 Two small hops to a real inverted index

<svg viewBox="0 0 720 220" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="Evolution from term-to-filename dictionary to inverted index postings list">
  <rect width="720" height="220" rx="12" fill="#f8fafc"/>
  <rect x="28" y="18" width="664" height="50" rx="8" fill="#eff6ff" stroke="#3b82f6" stroke-width="1.8"/>
  <text x="44" y="38" font-family="system-ui, sans-serif" font-size="12.5" font-weight="700" fill="#1d4ed8">Today (Session 03) — Term to Filenames</text>
  <text x="44" y="57" font-family="ui-monospace, monospace" font-size="13" fill="#0f172a">{"bread": ["doc-005.txt", "doc-006.txt", "doc-017.txt"]}</text>
  <line x1="360" y1="68" x2="360" y2="88" stroke="#64748b" stroke-width="2"/>
  <polygon points="355,86 365,86 360,94" fill="#64748b"/>
  <text x="374" y="85" font-family="system-ui, sans-serif" font-size="11.5" font-style="italic" fill="#475569">Hop 1: normalize filenames into compact sorted Doc IDs</text>
  <rect x="28" y="94" width="664" height="50" rx="8" fill="#fff7ed" stroke="#f97316" stroke-width="1.8"/>
  <text x="44" y="114" font-family="system-ui, sans-serif" font-size="12.5" font-weight="700" fill="#c2410c">Step 1 — Term to Sorted Doc IDs</text>
  <text x="44" y="133" font-family="ui-monospace, monospace" font-size="13" fill="#0f172a">{"bread": ["doc-005", "doc-006", "doc-017"]}</text>
  <line x1="360" y1="144" x2="360" y2="164" stroke="#64748b" stroke-width="2"/>
  <polygon points="355,162 365,162 360,170" fill="#64748b"/>
  <text x="374" y="161" font-family="system-ui, sans-serif" font-size="11.5" font-style="italic" fill="#475569">Hop 2: record term frequency (tf) inside each document</text>
  <rect x="28" y="170" width="664" height="40" rx="8" fill="#ecfdf5" stroke="#10b981" stroke-width="1.8"/>
  <text x="44" y="195" font-family="ui-monospace, monospace" font-size="13" font-weight="700" fill="#065f46">Session 05 Inverted Index: "bread" -&gt; [(doc-005, tf=3), (doc-006, tf=1), (doc-017, tf=1)]</text>
</svg>

What you build today is already **90% of a real search engine index**. Right now, your dictionary tracks *which* documents mention a word (`{"bread": ["doc-005", "doc-006", "doc-017"]}`). Two small upgrades in **Session 05** turn it into a full **inverted index**:
1. Guarantee every document list is stored as **sorted document IDs** (so multi-word `AND` queries can intersect fast).
2. Store **term frequency (`tf`)**—how many times the word appeared in each document—so **Session 07–08** can rank `doc-005` (`bread` × 3) higher than a brief mention (`tf=1`).

Analogy: today's dictionary tells you which people in town own a car; an inverted index also notes how many cars are in each driveway. **Key terms**: **document ID**, **term frequency (`tf`)**, **postings list**, **inverted index**.

## Worked example

Build a tiny dictionary index over 5 mini-documents, run a linear scan side by side, and verify both strategies return identical results:

```python
docs = [
    "doc-0: Python search engines index text fast.",
    "doc-1: Fresh bread bakes until golden.",
    "doc-2: Learn Python loops and dictionaries.",
    "doc-3: Tomato sauce simmers slowly.",
    "doc-4: Search ranking uses Python and math.",
]

term = "python"

# Strategy A: Linear scan (reads every document on every query)
scan_hits = []
for i, doc in enumerate(docs):
    tokens = [w.strip(".,!?:;") for w in doc.lower().split()]
    if term in tokens:
        scan_hits.append(i)

# Strategy B: Pre-built dictionary index (build once, look up in O(1))
index = {}
for i, doc in enumerate(docs):
    for raw in doc.lower().split():
        word = raw.strip(".,!?:;")
        if word not in index:
            index[word] = [i]
        elif index[word][-1] != i:
            index[word].append(i)

print("linear scan:", scan_hits)
print("dict lookup:", index.get(term, []))
print("exact match:", scan_hits == index.get(term, []))
```

Expected output:

```text
linear scan: [0, 2, 4]
dict lookup: [0, 2, 4]
exact match: True
```

Both methods agree completely (`[0, 2, 4]`). Without that agreement, a fast index would be worthless—correctness comes first, speed comes second.

## How this connects to the workshop
In `workshop/WORKSHOP.md`, you build both search strategies over the real 204-document corpus, measure their execution times, and watch `O(corpus)` vs `O(1)` diverge before your eyes. **Session 04** zooms out to show where this index lives inside the full 8-stage search engine architecture.

## Common pitfalls
- **Forgetting duplicate protection per document**: appending `doc_id` every time a word occurs inside the same file produces `[doc-005, doc-005, doc-005]` instead of `[doc-005]`.
- **Substring checks (`query in text`) instead of token equality**: searching `"art"` mistakenly matches `"cart"`, `"earth"`, and `"smart"`.
- **Inconsistent normalization**: indexing `"Python"` lowercase while querying `"Python"` uppercase returns zero results.
- **Rebuilding the index inside `search(query)`**: wipes out every millisecond of speedup by repeating the `O(corpus)` pass on every search.
- **Timing a single hash lookup**: a single lookup finishes in ~0.1 microseconds, smaller than OS timer jitter—always average across thousands of lookups.

## Self-check quiz
1. Why must linear scan and index lookup return the **exact same** document list before benchmarking speed?
2. Building the dictionary takes roughly the same time as one linear scan (~36 ms vs ~31 ms). Why is indexing still a huge win?
3. If your corpus grows from 1,000 documents to 1,000,000 documents (1,000× bigger), roughly how much slower does a **linear scan** get? What about a **dictionary lookup**?
4. You omit the duplicate check (`elif index[word][-1] != doc_id`), and `"bread"` occurs 3 times in `doc-005`. What breaks?
5. What two additions turn Session 03's `{term: [filenames]}` dictionary into Session 05's **inverted index**?

<details>
<summary>Answers</summary>

1. Speed without correctness is broken search—if the index drops matches or includes substring false positives, you are just getting wrong answers faster.
2. You pay the index-build cost **once**, whereas linear scan pays the full read cost on **every query**. From query #2 onward, the index pulls rapidly ahead.
3. Linear scan is `O(corpus)`, so 1,000× more documents makes every search ~1,000× slower. Dictionary hash lookup is `O(1)` per term, staying constant in microseconds.
4. `doc-005` gets listed three times in `index["bread"]`, inflating hit counts and causing the dictionary output to disagree with the linear scan.
5. Storing canonical sorted **document IDs** and recording each term's **term frequency (`tf`)** inside each document (forming sorted **postings lists**).
</details>

## Next
[→ Start the workshop](workshop/WORKSHOP.md) — race a linear scanner against a dictionary index.
