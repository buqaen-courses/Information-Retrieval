# Session 06 — Boolean Retrieval
> Session 05 built sorted postings lists. Today you turn `AND`, `OR`, and `NOT` into fast set operations over those postings—and discover why Boolean retrieval hits a fundamental wall.

## What you'll learn
- How Boolean operators (`AND`, `OR`, `NOT`) map onto **intersection**, **union**, and **difference** over sorted postings lists
- Why Boolean search answers queries **without opening a single document**
- How the **two-pointer merge** intersects two sorted lists in linear `O(m + n)` time
- Why starting with the **smallest postings list first** dramatically cuts work on multi-term `AND` chains
- How to parse queries with strict precedence (`NOT > AND > OR`) without `eval()`—and why lack of ranking leads straight to **Session 07**

## Concepts

### 06.1 Boolean logic is set algebra over postings

<svg viewBox="0 0 720 190" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="Venn diagrams for AND intersection, OR union, and AND NOT difference">
  <rect width="720" height="190" rx="12" fill="#f8fafc"/>
  <rect x="20" y="18" width="214" height="154" rx="10" fill="#ffffff" stroke="#cbd5e1" stroke-width="1.5"/>
  <text x="127" y="42" text-anchor="middle" font-family="system-ui, sans-serif" font-size="13.5" font-weight="700" fill="#1d4ed8">A AND B (Intersection)</text>
  <circle cx="105" cy="96" r="36" fill="#e2e8f0" fill-opacity="0.65" stroke="#64748b" stroke-width="1.5"/>
  <circle cx="149" cy="96" r="36" fill="#e2e8f0" fill-opacity="0.65" stroke="#64748b" stroke-width="1.5"/>
  <path d="M127,67 A36,36 0 0,1 127,125 A36,36 0 0,1 127,67 Z" fill="#2563eb" fill-opacity="0.85"/>
  <text x="86" y="100" font-family="ui-monospace, monospace" font-size="11" fill="#0f172a">A</text>
  <text x="160" y="100" font-family="ui-monospace, monospace" font-size="11" fill="#0f172a">B</text>
  <text x="127" y="156" text-anchor="middle" font-family="system-ui, sans-serif" font-size="11.5" fill="#1e40af">Docs in BOTH lists</text>
  <rect x="253" y="18" width="214" height="154" rx="10" fill="#ffffff" stroke="#cbd5e1" stroke-width="1.5"/>
  <text x="360" y="42" text-anchor="middle" font-family="system-ui, sans-serif" font-size="13.5" font-weight="700" fill="#059669">A OR B (Union)</text>
  <circle cx="338" cy="96" r="36" fill="#10b981" fill-opacity="0.7" stroke="#047857" stroke-width="1.5"/>
  <circle cx="382" cy="96" r="36" fill="#10b981" fill-opacity="0.7" stroke="#047857" stroke-width="1.5"/>
  <text x="320" y="100" font-family="ui-monospace, monospace" font-size="11" font-weight="700" fill="#ffffff">A</text>
  <text x="394" y="100" font-family="ui-monospace, monospace" font-size="11" font-weight="700" fill="#ffffff">B</text>
  <text x="360" y="156" text-anchor="middle" font-family="system-ui, sans-serif" font-size="11.5" fill="#065f46">Docs in EITHER list</text>
  <rect x="486" y="18" width="214" height="154" rx="10" fill="#ffffff" stroke="#cbd5e1" stroke-width="1.5"/>
  <text x="593" y="42" text-anchor="middle" font-family="system-ui, sans-serif" font-size="13.5" font-weight="700" fill="#c2410c">A NOT B (Difference)</text>
  <circle cx="571" cy="96" r="36" fill="#f97316" fill-opacity="0.8" stroke="#c2410c" stroke-width="1.5"/>
  <circle cx="615" cy="96" r="36" fill="#ffffff" stroke="#64748b" stroke-width="1.5"/>
  <text x="553" y="100" font-family="ui-monospace, monospace" font-size="11" font-weight="700" fill="#ffffff">A</text>
  <text x="624" y="100" font-family="ui-monospace, monospace" font-size="11" fill="#475569">B</text>
  <text x="593" y="156" text-anchor="middle" font-family="system-ui, sans-serif" font-size="11.5" fill="#9a3412">In A, excluding B</text>
</svg>

A Boolean query treats each term's postings list as a mathematical set of matching document IDs:
- **`A AND B`** keeps only document IDs present in **both** `A` and `B` (**intersection**).
- **`A OR B`** keeps document IDs present in **either** `A` or `B`, without duplicates (**union**).
- **`A NOT B`** (or `A AND NOT B`) removes any document in `B` from `A` (**set difference**). Note a subtle detail: standalone `NOT B` must subtract `B` from the universe of `all_docs`, which is expensive—usually `NOT` acts as a filter subtracting from positive matches (`sauce NOT bread`).

Analogy: sorting guest lists—`AND` invites people on *both* the VIP list and RSVP list; `OR` invites anyone on *either*; `NOT` crosses off anyone on the allergy conflict list. **Key terms**: **intersection**, **union**, **set difference**, **Boolean algebra**.

### 06.2 Two-pointer intersection: fast merge without reading files

<svg viewBox="0 0 720 225" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="Two-pointer intersection walk on sorted jupiter and mars postings lists">
  <rect width="720" height="225" rx="12" fill="#f8fafc"/>
  <text x="360" y="26" text-anchor="middle" font-family="system-ui, sans-serif" font-size="13.5" font-weight="700" fill="#0f172a">Two-Pointer Intersection on Sorted Postings ("jupiter" AND "mars")</text>
  <text x="34" y="64" font-family="ui-monospace, monospace" font-size="12.5" font-weight="700" fill="#1d4ed8">postings["jupiter"]:</text>
  <rect x="200" y="44" width="58" height="28" rx="5" fill="#dcfce7" stroke="#16a34a" stroke-width="2"/>
  <text x="229" y="63" text-anchor="middle" font-family="ui-monospace, monospace" font-size="12" font-weight="700" fill="#166534">002</text>
  <rect x="266" y="44" width="58" height="28" rx="5" fill="#fff7ed" stroke="#f97316" stroke-width="2"/>
  <text x="295" y="63" text-anchor="middle" font-family="ui-monospace, monospace" font-size="12" fill="#9a3412">010</text>
  <rect x="332" y="44" width="58" height="28" rx="5" fill="#dcfce7" stroke="#16a34a" stroke-width="2"/>
  <text x="361" y="63" text-anchor="middle" font-family="ui-monospace, monospace" font-size="12" font-weight="700" fill="#166534">037</text>
  <rect x="398" y="44" width="58" height="28" rx="5" fill="#f1f5f9" stroke="#94a3b8"/>
  <text x="427" y="63" text-anchor="middle" font-family="ui-monospace, monospace" font-size="12" fill="#475569">080</text>
  <rect x="464" y="44" width="58" height="28" rx="5" fill="#f1f5f9" stroke="#94a3b8"/>
  <text x="493" y="63" text-anchor="middle" font-family="ui-monospace, monospace" font-size="12" fill="#475569">101</text>
  <rect x="530" y="44" width="58" height="28" rx="5" fill="#dcfce7" stroke="#16a34a" stroke-width="2"/>
  <text x="559" y="63" text-anchor="middle" font-family="ui-monospace, monospace" font-size="12" font-weight="700" fill="#166534">118</text>
  <text x="604" y="63" font-family="ui-monospace, monospace" font-size="12" fill="#64748b">...</text>
  <text x="34" y="114" font-family="ui-monospace, monospace" font-size="12.5" font-weight="700" fill="#c2410c">postings["mars"]:</text>
  <rect x="200" y="94" width="58" height="28" rx="5" fill="#dcfce7" stroke="#16a34a" stroke-width="2"/>
  <text x="229" y="113" text-anchor="middle" font-family="ui-monospace, monospace" font-size="12" font-weight="700" fill="#166534">002</text>
  <rect x="266" y="94" width="58" height="28" rx="5" fill="#fef2f2" stroke="#ef4444" stroke-width="1.5"/>
  <text x="295" y="113" text-anchor="middle" font-family="ui-monospace, monospace" font-size="12" fill="#991b1b">007</text>
  <rect x="332" y="94" width="58" height="28" rx="5" fill="#fef2f2" stroke="#ef4444" stroke-width="1.5"/>
  <text x="361" y="113" text-anchor="middle" font-family="ui-monospace, monospace" font-size="12" fill="#991b1b">016</text>
  <rect x="398" y="94" width="58" height="28" rx="5" fill="#fef2f2" stroke="#ef4444" stroke-width="1.5"/>
  <text x="427" y="113" text-anchor="middle" font-family="ui-monospace, monospace" font-size="12" fill="#991b1b">022</text>
  <rect x="464" y="94" width="58" height="28" rx="5" fill="#dcfce7" stroke="#16a34a" stroke-width="2"/>
  <text x="493" y="113" text-anchor="middle" font-family="ui-monospace, monospace" font-size="12" font-weight="700" fill="#166534">037</text>
  <rect x="530" y="94" width="58" height="28" rx="5" fill="#dcfce7" stroke="#16a34a" stroke-width="2"/>
  <text x="559" y="113" text-anchor="middle" font-family="ui-monospace, monospace" font-size="12" font-weight="700" fill="#166534">118</text>
  <text x="604" y="113" font-family="ui-monospace, monospace" font-size="12" fill="#64748b">...</text>
  <rect x="34" y="138" width="654" height="72" rx="8" fill="#ffffff" stroke="#cbd5e1"/>
  <text x="50" y="158" font-family="ui-monospace, monospace" font-size="12" fill="#166534">Step 1: p1=002, p2=002 -&gt; EQUAL! Record 002, advance BOTH pointers</text>
  <text x="50" y="177" font-family="ui-monospace, monospace" font-size="12" fill="#b91c1c">Step 2: p1=010, p2=007 -&gt; 007 &lt; 010, advance smaller pointer (p2 -&gt; 016 -&gt; 022 -&gt; 037)</text>
  <text x="50" y="196" font-family="ui-monospace, monospace" font-size="12" fill="#166534">Step 5: p1=037, p2=037 -&gt; EQUAL! Record 037 (total work = m + n steps, zero files opened)</text>
</svg>

Notice two superpowers here:
1. **The engine never opens a document**: `"jupiter"` → `[002, 010, 037, ...]` and `"mars"` → `[002, 007, 016, 022, 037, ...]` come straight from the index.
2. **Sorted order gives linear `O(m + n)` time**: keep two cursors `i` and `j`. Whenever `list1[i] == list2[j]`, emit the match and advance both; otherwise advance whichever cursor points to the **smaller** `doc_id`. Neither cursor ever backs up! **Key terms**: **two-pointer merge**, **`O(m + n)`**, **index-only lookup**.

### 06.3 Smallest-postings-first: prune early on `AND` chains

<svg viewBox="0 0 720 195" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="Smallest postings first cuts doc-id comparisons from 159 down to 19 on a 5-term AND query">
  <rect width="720" height="195" rx="12" fill="#f8fafc"/>
  <text x="360" y="26" text-anchor="middle" font-family="system-ui, sans-serif" font-size="13.5" font-weight="700" fill="#0f172a">Query: "the AND topic AND jupiter AND mars AND sauce" (204-doc corpus)</text>
  <text x="200" y="64" text-anchor="end" font-family="system-ui, sans-serif" font-size="12.5" font-weight="700" fill="#991b1b">Left-to-right order (naive):</text>
  <rect x="214" y="46" width="380" height="26" rx="5" fill="#ef4444"/>
  <text x="604" y="64" font-family="ui-monospace, monospace" font-size="12.5" font-weight="700" fill="#991b1b">159 checks</text>
  <text x="214" y="88" font-family="system-ui, sans-serif" font-size="11" fill="#64748b">Starts with "the" (145 docs) &amp; "topic" (204 docs) — carries a huge list first!</text>
  <text x="200" y="124" text-anchor="end" font-family="system-ui, sans-serif" font-size="12.5" font-weight="700" fill="#065f46">Smallest-postings-first:</text>
  <rect x="214" y="106" width="46" height="26" rx="5" fill="#16a34a"/>
  <text x="270" y="124" font-family="ui-monospace, monospace" font-size="12.5" font-weight="700" fill="#065f46">19 checks (8.4x less work!)</text>
  <text x="214" y="148" font-family="system-ui, sans-serif" font-size="11" fill="#64748b">Sorts by length: jupiter (14) ∩ mars (14) -&gt; 5 docs, then intersects sauce/the/topic</text>
  <rect x="28" y="164" width="664" height="20" rx="4" fill="#ecfdf5"/>
  <text x="360" y="178" text-anchor="middle" font-family="system-ui, sans-serif" font-size="11.5" font-weight="600" fill="#065f46">Across 7 measured AND queries, sorting shortest-list-first drops total tests from 346 to 150 with identical results.</text>
</svg>

Suppose a user searches `"the AND topic AND jupiter AND mars AND sauce"`.
Because `AND` intersection can *never grow* larger than the smallest input list, starting with `"topic"` (204 docs) ∩ `"the"` (145 docs) wastes dozens of comparisons building an intermediate list of ~145 documents—only to throw almost all of them away when `"jupiter"` (14 docs) arrives!

Sort positive `AND` terms by ascending `df` (postings length) first: intersect `"jupiter"` (14) with `"mars"` (14) → down to **5 candidates** immediately, then check `"sauce"`, `"the"`, `"topic"` against just 5 items. Analogy: filtering restaurant tables by *"must seat 12 people"* before checking *"must have patio seating"*—apply the tightest filter first! **Key terms**: **smallest-postings-first**, **intermediate result**, **query planner**, **short-circuit**.

### 06.4 Parsing queries and operator precedence (`NOT > AND > OR`)

```mermaid
flowchart TB
    Q["Query: 'sauce AND bread OR basil'<br/>Precedence: NOT binds tightest, then AND, then OR"] --> OR["OR (25 docs total)"]
    OR --> AND["AND (10 docs)"]
    OR --> B["'basil' (17 docs)"]
    AND --> S["'sauce' (21 docs)"]
    AND --> Br["'bread' (20 docs)"]
```

Just as arithmetic multiplies before adding (`3 + 4 * 5 = 3 + 20`, not `35`), Boolean queries bind **`NOT` tightest, then `AND`, then `OR`**.
- `"sauce AND bread OR basil"` groups as `(sauce AND bread) OR basil` (**25 docs** in the corpus).
- Evaluating naively left-to-right would compute `(sauce OR basil) AND bread` or `(sauce AND ...)` wrongly (**27 docs**!).

Never pass user strings into `eval()`—it is an arbitrary code execution security hole. Instead, split on whitespace, normalize lowercase/uppercase operators (`"and"` / `"AND"`), split clauses on `OR`, and evaluate each `AND`/`NOT` group safely. **Key terms**: **operator precedence**, **parse tree**, **disjunctive clause**, **safe parser**.

### 06.5 Where Boolean retrieval hits a ceiling

Boolean retrieval returns an **unordered set**—every matching document is equally `"True"` and every non-matching document is `"False"`. Search `"sauce OR bread"` and a document mentioning `"bread"` once casually scores identically to a document dedicated to `"bread"` and `"sauce"` both! Users on page 1 need **ranked order** (`best → worst`), which is why **Session 07 (TF-IDF)** replaces yes/no sets with continuous relevance scores. **Key terms**: **binary relevance**, **no ranking**, **information overload**.

## Worked example

Compute `AND`, `OR`, and `AND NOT` directly on sorted postings lists using a clean two-pointer intersection:

```python
postings = {
    "sauce": [2, 6, 17, 36],
    "bread": [5, 6, 17, 21],
    "basil": [6, 17],
}

def intersect(a, b):
    # Walk the two sorted lists with two pointers i and j
    i, j, out = 0, 0, []
    while i < len(a) and j < len(b):
        if a[i] == b[j]:
            out.append(a[i])
            i += 1
            j += 1
        elif a[i] < b[j]:
            i += 1
        else:
            j += 1
    return out

def union(a, b):
    return sorted(set(a) | set(b))

def difference(a, b):
    b_set = set(b)
    return [doc for doc in a if doc not in b_set]

print("sauce AND bread:    ", intersect(postings["sauce"], postings["bread"]))
print("sauce OR bread:     ", union(postings["sauce"], postings["bread"]))
print("sauce AND NOT basil:", difference(postings["sauce"], postings["basil"]))
```

Expected output:

```text
sauce AND bread:     [6, 17]
sauce OR bread:      [2, 5, 6, 17, 21, 36]
sauce AND NOT basil: [2, 36]
```

Every output stays sorted automatically, and `intersect()` runs in strictly `O(len(a) + len(b))` steps without ever backtracking.

## How this connects to the workshop
In `workshop/WORKSHOP.md`, you implement `intersect`, `union`, `subtract`, and a precedence-aware Boolean parser over a verifiable 4-doc mini-index, then verify **smallest-postings-first** on the 204-doc corpus. **Session 07** transforms this binary matching engine into a continuous TF-IDF ranking engine.

## Common pitfalls
- **Reversing `NOT` semantics**: `sauce NOT basil` means *in `sauce` and not in `basil`* (`[2, 36]`), never "all docs lacking `basil`" without checking the universe.
- **Evaluating operators strictly left-to-right**: ignores `AND > OR` precedence and returns the wrong document set for `"a OR b AND c"`.
- **Running `AND` chains in query order**: intersecting `"the"` (145 docs) before `"mars"` (14 docs) forces ~8× wasted work compared to sorting by list length first.
- **Using `eval()` to evaluate Boolean expressions**: exposes your server to remote code execution if a user types Python code instead of query words.
- **Returning duplicates from `union()`**: concatenating two postings lists without deduplicating violates set semantics.

## Self-check quiz
1. Why can a two-pointer merge intersect two sorted postings lists in `O(m + n)` time instead of `O(m × n)`?
2. Which term order minimizes work when evaluating `"the AND python AND sauce"` (`df`: `the=145`, `python=34`, `sauce=21`)?
3. How does `"a OR b AND c"` group under standard Boolean operator precedence?
4. Why is a standalone query like `"NOT basil"` costly in a huge web index compared to `"pasta NOT basil"`?
5. Give a user query where Boolean retrieval fails usability even though its set math is 100% bug-free.

<details>
<summary>Answers</summary>

1. Because both lists are sorted ascending: each comparison eliminates at least one element by advancing `i`, `j`, or both—no element is visited twice.
2. **`sauce` (21) → `python` (34) → `the` (145)**. Intersecting the two shortest lists first slashes the intermediate candidate set immediately.
3. `AND` binds tighter than `OR`, so it parses as `a OR (b AND c)`.
4. `"pasta NOT basil"` only subtracts `basil` from the small `"pasta"` postings list, whereas standalone `"NOT basil"` must walk and complement against every document in the entire corpus.
5. Any broad query returning thousands of hits (`"python OR search"`)—Boolean returns an unranked bag of matches with no way to put the most relevant page at #1.
</details>

## Next
[→ Start the workshop](workshop/WORKSHOP.md) — build a two-pointer Boolean engine with operator precedence.
