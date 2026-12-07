# Session 07 — TF-IDF & the Vector Space Model
> Session 06 answered *yes* or *no*. Today you teach the search engine to measure *how much* a document matches—turning words into vectors and relevance into geometry.

## What you'll learn
- Why raw **term frequency (`tf`)** rewards keyword stuffing and how sublinear scaling (`1 + log(tf)`) tames it
- How **inverse document frequency (`idf`)** silences common stop words (`the`) and spotlights rare, informative words
- How the **Vector Space Model (VSM)** places every document and query in a shared coordinate space
- **Cosine similarity**: why measuring the *angle* between vectors beats comparing raw dot products across long vs short docs
- Why **ranking** beats strict Boolean `AND` filtering when queries contain multiple words

## Concepts

### 07.1 Term Frequency (`tf`): counting repeats without getting tricked

![Raw TF grows linearly while log-TF and BM25 saturate](images/07-04-tf-weighting.png)

If a user searches `"sauce"` and Document A mentions `"sauce"` 4 times while Document B mentions it once, A is probably more focused on sauce. That intuition is **Term Frequency (`tf`)**.

However, raw counts escalate linearly without bound: if a spammer repeats `"sauce"` 40 times in a footer, raw `tf` makes it look 40× more relevant than a concise 1-mention recipe! Taking the logarithm (**sublinear TF scaling**, `1 + log(tf)` when `tf > 0`) bends the curve: the jump from `tf=0 → 1` is huge, `1 → 2` adds a modest bump, and `20 → 40` adds almost nothing. **Session 08 (BM25)** replaces this log curve with an even cleaner saturating curve shown in red above. **Key terms**: **term frequency (`tf`)**, **sublinear scaling**, **keyword stuffing**, **saturation**.

### 07.2 Inverse Document Frequency (`idf`): rare words carry the signal

![IDF curve measured across the 204-doc corpus](images/07-02-idf-curve.png)

Suppose a user searches `"the sauce"`. If `tf` alone ruled the score, a document mentioning `"the"` 15 times and `"sauce"` 0 times could outrank a short recipe mentioning `"sauce"` twice!

**IDF** fixes this by shrinking a word's weight as it appears in more documents (`df`):

```text
idf(term) = log( 1 + (N - df + 0.5) / (df + 0.5) )
```

Here `N` is the total number of documents (`204`), and `df` is how many documents contain `term`.
- **Everywhere (`df = 204`)**: `(204 - 204 + 0.5) / 204.5 ≈ 0`, so `idf ≈ 0`—common noise words carry almost zero vote.
- **Rare (`df = 3`)**: `(204 - 3 + 0.5) / 3.5 ≈ 57.6`, so `idf ≈ 4.07`—rare words carry high voting power!

Notice the `1 + ...` inside `log(...)` guarantees IDF never turns negative or crashes on `log(0)` when `df = N`. Analogy: in a 200-person conference badge directory, `"Attendee"` identifies nobody (`idf ≈ 0`), while `"Astrophysicist"` narrows the room down immediately (`idf` high). **Key terms**: **IDF**, **document frequency (`df`)**, **rarity weight**, **discriminative power**.

### 07.3 Vector Space Model: documents and queries as points in space

<svg viewBox="0 0 720 235" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="2D Vector Space Model with bread and sauce axes showing documents and query vectors">
  <rect width="720" height="235" rx="12" fill="#f8fafc"/>
  <text x="215" y="26" text-anchor="middle" font-family="system-ui, sans-serif" font-size="13" font-weight="700" fill="#0f172a">2-Term Vector Space ("bread" vs "sauce")</text>
  <line x1="65" y1="195" x2="355" y2="195" stroke="#334155" stroke-width="2"/>
  <line x1="65" y1="195" x2="65" y2="42" stroke="#334155" stroke-width="2"/>
  <text x="348" y="213" text-anchor="end" font-family="system-ui, sans-serif" font-size="12" font-weight="700" fill="#1d4ed8">TF-IDF("bread") -&gt;</text>
  <text x="56" y="48" text-anchor="end" font-family="system-ui, sans-serif" font-size="12" font-weight="700" fill="#c2410c">TF-IDF("sauce")</text>
  <line x1="65" y1="195" x2="290" y2="145" stroke="#2563eb" stroke-width="2.2"/>
  <circle cx="290" cy="145" r="5" fill="#2563eb"/>
  <text x="298" y="148" font-family="system-ui, sans-serif" font-size="12" font-weight="700" fill="#1e40af">d1 [3.2, 0.8] (mostly bread)</text>
  <line x1="65" y1="195" x2="215" y2="75" stroke="#16a34a" stroke-width="2.5"/>
  <circle cx="215" cy="75" r="5.5" fill="#16a34a"/>
  <text x="224" y="74" font-family="system-ui, sans-serif" font-size="12" font-weight="700" fill="#065f46">d2 [2.0, 2.0] (bread + sauce)</text>
  <line x1="65" y1="195" x2="115" y2="58" stroke="#f97316" stroke-width="2.2"/>
  <circle cx="115" cy="58" r="5" fill="#f97316"/>
  <text x="124" y="57" font-family="system-ui, sans-serif" font-size="12" font-weight="700" fill="#c2410c">d3 [0.7, 2.3] (mostly sauce)</text>
  <line x1="65" y1="195" x2="175" y2="107" stroke="#dc2626" stroke-width="2.5" stroke-dasharray="5,4"/>
  <polygon points="175,107 164,108 171,117" fill="#dc2626"/>
  <text x="165" y="130" font-family="system-ui, sans-serif" font-size="12" font-weight="700" fill="#dc2626">Query q: "bread sauce"</text>
  <rect x="442" y="42" width="256" height="162" rx="10" fill="#ffffff" stroke="#cbd5e1" stroke-width="1.5"/>
  <text x="570" y="66" text-anchor="middle" font-family="system-ui, sans-serif" font-size="13" font-weight="700" fill="#0f172a">Sparse Vocabulary Vectors</text>
  <text x="458" y="92" font-family="ui-monospace, monospace" font-size="11.5" fill="#334155">vocab = ["bread", "python", "sauce"]</text>
  <text x="458" y="116" font-family="ui-monospace, monospace" font-size="11.5" fill="#1e40af">d1 = [ 3.2,    0.0,      0.8 ]</text>
  <text x="458" y="136" font-family="ui-monospace, monospace" font-size="11.5" fill="#065f46">d2 = [ 2.0,    0.0,      2.0 ]</text>
  <text x="458" y="156" font-family="ui-monospace, monospace" font-size="11.5" fill="#dc2626">q  = [ 2.3,    0.0,      2.2 ]</text>
  <text x="458" y="186" font-family="system-ui, sans-serif" font-size="11.5" fill="#475569">Query &amp; docs share the exact same axes!</text>
</svg>

Multiply each term's `tf` by its `idf` (`weight = tf * idf`) and every document turns into a numerical **vector**—one coordinate axis per vocabulary word. Real corpora have tens of thousands of axes where most entries are `0` (**sparse vectors**), yet a 2D slice above reveals the whole secret: we embed the user's **query** into the *exact same vector space* (`q`), turning search relevance into **geometry**—which document arrows point closest to the query arrow? **Key terms**: **Vector Space Model (VSM)**, **TF-IDF weight**, **sparse vector**, **query vector**.

### 07.4 Cosine similarity: comparing angles cancels document length

<svg viewBox="0 0 720 230" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="Cosine similarity compares direction angle theta rather than vector length">
  <rect width="720" height="230" rx="12" fill="#f8fafc"/>
  <text x="210" y="26" text-anchor="middle" font-family="system-ui, sans-serif" font-size="13" font-weight="700" fill="#0f172a">Angle Matters, Not Arrow Length</text>
  <line x1="70" y1="195" x2="375" y2="195" stroke="#334155" stroke-width="2"/>
  <line x1="70" y1="195" x2="70" y2="42" stroke="#334155" stroke-width="2"/>
  <line x1="70" y1="195" x2="70" y2="58" stroke="#64748b" stroke-width="3"/>
  <polygon points="70,50 65,61 75,61" fill="#64748b"/>
  <text x="82" y="64" font-family="system-ui, sans-serif" font-size="12" font-weight="700" fill="#475569">d_unrelated (θ = 90° -&gt; cos = 0.00)</text>
  <line x1="70" y1="195" x2="345" y2="175" stroke="#dc2626" stroke-width="2.5"/>
  <polygon points="352,174 341,170 342,180" fill="#dc2626"/>
  <text x="355" y="179" font-family="system-ui, sans-serif" font-size="12" font-weight="700" fill="#dc2626">query q</text>
  <line x1="70" y1="195" x2="215" y2="152" stroke="#16a34a" stroke-width="2.8"/>
  <polygon points="222,150 211,148 214,158" fill="#16a34a"/>
  <text x="226" y="148" font-family="system-ui, sans-serif" font-size="12" font-weight="700" fill="#065f46">d_short (θ ≈ 12°, cos ≈ 0.98)</text>
  <line x1="70" y1="195" x2="328" y2="118" stroke="#2563eb" stroke-width="2.5" stroke-dasharray="6,3"/>
  <polygon points="335,116 324,114 327,124" fill="#2563eb"/>
  <text x="275" y="103" font-family="system-ui, sans-serif" font-size="12" font-weight="700" fill="#1d4ed8">d_long (θ ≈ 12°, ALSO cos ≈ 0.98!)</text>
  <path d="M 145,190 A 75,75 0 0,0 142,174" fill="none" stroke="#16a34a" stroke-width="2"/>
  <text x="154" y="183" font-family="system-ui, sans-serif" font-size="11" font-weight="700" fill="#065f46">θ small</text>
  <rect x="438" y="42" width="260" height="162" rx="10" fill="#ffffff" stroke="#cbd5e1" stroke-width="1.5"/>
  <text x="568" y="68" text-anchor="middle" font-family="system-ui, sans-serif" font-size="13" font-weight="700" fill="#0f172a">Cosine Formula</text>
  <text x="568" y="98" text-anchor="middle" font-family="ui-monospace, monospace" font-size="13" font-weight="700" fill="#1e40af">cos(q, d) = (q · d) / (|q| * |d|)</text>
  <text x="454" y="128" font-family="system-ui, sans-serif" font-size="11.5" fill="#334155">• 0 overlapping terms -&gt; θ=90°, cos=0.0</text>
  <text x="454" y="148" font-family="system-ui, sans-serif" font-size="11.5" fill="#334155">• Identical topic mix -&gt; θ=0°, cos=1.0</text>
  <text x="454" y="172" font-family="system-ui, sans-serif" font-size="11.5" font-weight="600" fill="#065f46">Dividing by |d| stops long docs from</text>
  <text x="454" y="188" font-family="system-ui, sans-serif" font-size="11.5" font-weight="600" fill="#065f46">winning purely by having more words.</text>
</svg>

If you compare documents using a raw dot product (`q · d`), doubling a document simply by copy-pasting itself twice doubles `q · d`, unfairly pushing long bloated pages above concise answers!

**Cosine similarity** divides the dot product by both vector lengths (`|q| * |d|`). Geometrically, that measures only the **cosine of the angle `θ`** between the two arrows:
- `cos = 1.0` (`θ = 0°`): query and document point in the exact same topical direction.
- `cos = 0.0` (`θ = 90°`): perpendicular—no shared terms at all.

Analogy: two compass needles both pointing Northeast match completely—even if one needle is 2 cm long (short snippet) and the other is 2 meters long (long article). **Key terms**: **cosine similarity**, **dot product**, **L2 norm (`|d|`)**, **length normalization**.

### 07.5 Why ranking beats strict Boolean filtering

Search `"cat dog"` over a collection where Document X mentions both `cat` and `dog`, Document Y mentions only `cat`, and Document Z mentions neither:
- **Session 06 Boolean `AND`**: returns `[X]` and **drops `Y` completely**. For longer 5-word queries, Boolean `AND` often returns 0 results!
- **TF-IDF Ranking**: returns `[X (score 0.92), Y (score 0.48)]`—putting the full match cleanly at #1 while keeping partial matches below as helpful fallbacks.

Moving from binary filtering to graded scoring is what makes search feel forgiving and usable on real human queries. **Key terms**: **partial match**, **graded score**, **soft conjunction**, **fallback**.

## Worked example

Compute TF-IDF cosine similarity between two documents (where Document B has extra off-topic words diluting its focus) and verify why focused Document A wins:

```python
import math

def cosine(a, b):
    dot = sum(x * y for x, y in zip(a, b))
    norm_a = math.sqrt(sum(x * x for x in a))
    norm_b = math.sqrt(sum(y * y for y in b))
    return dot / (norm_a * norm_b)

# Axes: ["cat", "dog", "off_topic_filler"]
doc_a = [1.0, 0.8, 0.0]   # concise doc focused on cat + dog
doc_b = [2.0, 0.2, 4.0]   # long doc mentioning cat twice, mostly unrelated filler
query = [1.0, 0.8, 0.0]   # query: "cat dog"

print("raw dot(q, A):", round(sum(x * y for x, y in zip(query, doc_a)), 4))
print("raw dot(q, B):", round(sum(x * y for x, y in zip(query, doc_b)), 4))
print("cos(q, A):    ", round(cosine(query, doc_a), 4))
print("cos(q, B):    ", round(cosine(query, doc_b), 4))
```

Expected output:

```text
raw dot(q, A): 1.64
raw dot(q, B): 2.16
cos(q, A):     1.0
cos(q, B):     0.3769
```

Look at that reversal: a raw dot product crowns bloated Document B (`2.16 > 1.64`), while **cosine normalization** penalizes the off-topic words (`|doc_b|` grows big) and crowns focused Document A (`1.0 > 0.3769`).

## How this connects to the workshop
In `workshop/WORKSHOP.md`, you build a TF-IDF vector matrix over a 3-document hand-checkable corpus, write `cosine_similarity()`, and observe firsthand how TF-IDF softly ranks partial matches on the 204-document corpus. **Session 08 (BM25)** improves both TF saturation and length normalization into the modern lexical industry standard.

## Common pitfalls
- **Dividing by zero when a query contains zero known vocabulary words**: always guard `if norm_a == 0 or norm_b == 0: return 0.0`.
- **Comparing unnormalized dot products on TF-IDF**: lets long, rambling pages outrank crisp answers.
- **Calling `math.log(tf)` directly when `tf = 0`**: triggers `ValueError: math domain error`; apply `1 + math.log(tf)` *only* when `tf > 0`.
- **Forgetting to zero-out `idf` when a term appears in all `N` docs**: if a formula yields negative IDF on universal stop words, clamp or use `log(1 + ...)`.
- **Expecting exact Boolean `AND` drops**: TF-IDF scores partial matches positively (`cos > 0`) by design.

## Self-check quiz
1. Why does raw term frequency (`tf`) fail without log damping or saturation?
2. A term appears in 203 of 204 documents. Is its IDF large or near zero, and why is that desirable?
3. Explain geometrically why two documents (`50 words` vs `5,000 words`) about the exact same topic proportion score similarly under cosine similarity.
4. Why does TF-IDF return partial matches (`cos > 0`) when a query has `"cat dog"` and a doc contains only `"cat"`?
5. What happens if `norm_q == 0` (e.g., user types a word absent from the corpus) and you divide `dot / (norm_q * norm_d)` without guarding?

<details>
<summary>Answers</summary>

1. Because repeating one keyword 50 times multiplies its raw score by 50× even though topical relevance plateaus after a few mentions.
2. Near zero—a word present in 99.5% of documents carries virtually no ability to distinguish relevant hits from irrelevant ones.
3. Both vectors point along the same direction angle `θ` in term space; dividing by Euclidean norm `|d|` scales every document onto the unit sphere so only direction counts.
4. Both vectors share a positive coordinate on the `"cat"` axis, making their dot product positive (`cos > 0`), whereas strict Boolean `AND` requires every term to match.
5. `ZeroDivisionError` (or `NaN` in NumPy). Always check `if norm_q == 0 or norm_d == 0: return 0.0`.
</details>

## Next
[→ Start the workshop](workshop/WORKSHOP.md) — build a TF-IDF vector ranker and verify cosine normalization.
