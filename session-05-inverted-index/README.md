# Session 05 — Inverted Index Construction
> Session 03 built a simple term-to-filename dictionary. Today you transform that prototype into the real **inverted index** data structure that powers every lexical search engine.

## What you'll learn
- The text analysis / tokenization pipeline: lowercase → split → strip punctuation → drop empties
- **Stop words**, **stemming**, and **lemmatization**—when they help, when they hurt, and how OpenSearch runs them later
- **Postings lists**, **document frequency (`df`)**, **term frequency (`tf`)**, and **token positions**
- Why keeping postings lists sorted unlocks fast multi-word queries
- Hash index vs **B-tree / FST** term dictionary vs **inverted index**

## Concepts

### 05.1 Tokenization: turning raw prose into clean index terms

```mermaid
flowchart LR
    Raw["Raw text<br/>'Bake the bread until golden!'"] --> Low["1. lowercase()<br/>'bake the bread until golden!'"]
    Low --> Spl["2. split()<br/>['bake','the','bread','until','golden!']"]
    Spl --> Str["3. strip punctuation<br/>'golden!' -&gt; 'golden'"]
    Str --> Emp["4. drop empties<br/>ignore standalone '?' or ''"]
    Emp --> Opt["5–6. Optional (S21)<br/>drop stop words &amp; stem"]
```

A search index can only match the exact **terms** stored inside it. **Tokenization** is the analyzer pipeline that turns messy human sentences into clean, comparable tokens:
1. **Case folding (`.lower()`)**: ensures `"Bread"` and `"bread"` map to the same key.
2. **Splitting (`.split()`)**: breaks whitespace boundaries into individual raw tokens.
3. **Punctuation stripping (`.strip(".,!?;:'\"()-")`)**: removes edge punctuation while leaving internal hyphens/apostrophes alone. Notice that `.strip(chars)` treats `chars` as a set of edge characters: `"golden."` and `"golden"` both normalize to `"golden"`, while a standalone `"?"` shrinks to `""` and gets skipped.

Wait: notice we index every line of a file consistently (including metadata lines like `topic: baking`, which is why `"topic"` appears in all 204 docs in our corpus!). Analogy: unpacking a shipping crate—you unwrap boxes, peel off price stickers, and sort identical parts into labeled bins before logging inventory. **Key terms**: **token**, **term**, **normalization**, **tokenization**.

### 05.2 Stop words and Zipf's law

![Measured document frequencies across the 204-document course corpus](images/05-04-document-frequencies.png)

In almost every human language, a handful of grammatical glue words (`the`, `and`, `a`, `of`, `in`) dominate the text. In `datasets/corpus/`, `"the"` appears in **145 out of 204 documents** (and `"topic"` in all 204), whereas content words like `"python"` (34), `"sauce"` (21), and `"bread"` (20) carry real meaning.

Words with high **document frequency (`df`)** and near-zero topical signal are called **stop words**. Historically engines dropped stop words from the index to save RAM and disk. Modern engines often **keep** them compressed (or drop them selectively) because queries like `"to be or not to be"` or `"the who"` vanish completely if stop words are deleted! Analogy: sorting letters by whether an envelope says *"Dear"* tells you nothing useful—the street name narrows down the recipient. **Key terms**: **stop word**, **document frequency (`df`)**, **Zipf's law**, **discriminative term**.

### 05.3 Stemming vs lemmatization (bridging word endings)

<svg viewBox="0 0 720 205" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="Stemming rule-chopping vs dictionary lemmatization">
  <rect width="720" height="205" rx="12" fill="#f8fafc"/>
  <rect x="20" y="18" width="330" height="168" rx="10" fill="#ffffff" stroke="#3b82f6" stroke-width="1.8"/>
  <text x="185" y="44" text-anchor="middle" font-family="system-ui, sans-serif" font-size="14" font-weight="700" fill="#1d4ed8">Stemming (Rule-Based Chopping)</text>
  <text x="42" y="74" font-family="ui-monospace, monospace" font-size="12.5" fill="#0f172a">"rovers"  --strip 's'--&gt;  "rover"  (matches!)</text>
  <text x="42" y="98" font-family="ui-monospace, monospace" font-size="12.5" fill="#0f172a">"running" --strip 'ing'-&gt; "run"    (matches!)</text>
  <text x="42" y="122" font-family="ui-monospace, monospace" font-size="12.5" fill="#0f172a">"studies" --strip 'ies'-&gt; "studi"  (not a word!)</text>
  <text x="42" y="156" font-family="system-ui, sans-serif" font-size="11.5" fill="#334155">Fast, tiny rules (Porter / Snowball). Sometimes over-chops.</text>
  <rect x="370" y="18" width="330" height="168" rx="10" fill="#ffffff" stroke="#10b981" stroke-width="1.8"/>
  <text x="535" y="44" text-anchor="middle" font-family="system-ui, sans-serif" font-size="14" font-weight="700" fill="#065f46">Lemmatization (Dictionary Base Form)</text>
  <text x="392" y="74" font-family="ui-monospace, monospace" font-size="12.5" fill="#0f172a">"rovers"  --dict--&gt;  "rover"  (real word)</text>
  <text x="392" y="98" font-family="ui-monospace, monospace" font-size="12.5" fill="#0f172a">"ran"     --dict--&gt;  "run"    (irregular verb!)</text>
  <text x="392" y="122" font-family="ui-monospace, monospace" font-size="12.5" fill="#0f172a">"better"  --dict--&gt;  "good"   (valid lemma)</text>
  <text x="392" y="156" font-family="system-ui, sans-serif" font-size="11.5" fill="#334155">Needs vocabulary + grammar; handles irregular words.</text>
</svg>

Notice on the previous frequency chart that `"rover"` scored **df = 0** even though our corpus contains documents about Mars `"rovers"`! Unless singular and plural fold to one canonical root, a shopper searching `"rover"` misses `"rovers"` completely.
- **Stemming** trims suffixes using mechanical rules (e.g., Snowball stemmer). Both query and document pass through the *same* stemmer, so even weird stems like `"studi"` match cleanly.
- **Lemmatization** consults a dictionary to map irregular forms (`"ran"` → `"run"`, `"better"` → `"good"`) to a valid root word (**lemma**).

In **Session 21**, OpenSearch handles stemming automatically inside its `english` analyzer. Today we focus on clean tokenization so every index number stays transparent and hand-checkable. **Key terms**: **stemming**, **lemmatization**, **lemma**, **recall boost**.

### 05.4 Anatomy of an inverted index: postings, `tf`, and positions

<svg viewBox="0 0 720 245" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="Inverted index dictionary pointing to sorted postings lists with tf and positions">
  <rect width="720" height="245" rx="12" fill="#f8fafc"/>
  <text x="115" y="28" text-anchor="middle" font-family="system-ui, sans-serif" font-size="13" font-weight="700" fill="#475569">Term Dictionary</text>
  <text x="455" y="28" text-anchor="middle" font-family="system-ui, sans-serif" font-size="13" font-weight="700" fill="#475569">Sorted Postings Lists (real corpus values)</text>
  <rect x="28" y="42" width="174" height="48" rx="8" fill="#2563eb"/>
  <text x="115" y="65" text-anchor="middle" font-family="ui-monospace, monospace" font-size="14" font-weight="700" fill="#ffffff">"bread" (df=20)</text>
  <text x="115" y="81" text-anchor="middle" font-family="system-ui, sans-serif" font-size="11" fill="#dbeafe">key in vocabulary</text>
  <line x1="202" y1="66" x2="238" y2="66" stroke="#0f172a" stroke-width="2"/>
  <polygon points="236,61 246,66 236,71" fill="#0f172a"/>
  <rect x="248" y="42" width="446" height="48" rx="8" fill="#ffffff" stroke="#3b82f6" stroke-width="1.8"/>
  <text x="262" y="63" font-family="ui-monospace, monospace" font-size="12.5" font-weight="700" fill="#1e3a8a">[ doc-005 (tf=3, pos=[4,12,20]),  doc-006 (tf=1, pos=[44]), ... ]</text>
  <text x="262" y="81" font-family="system-ui, sans-serif" font-size="11" fill="#475569">Sorted ascending by doc_id -&gt; enables two-pointer AND in Session 06</text>
  <rect x="28" y="106" width="174" height="48" rx="8" fill="#ea580c"/>
  <text x="115" y="129" text-anchor="middle" font-family="ui-monospace, monospace" font-size="14" font-weight="700" fill="#ffffff">"sauce" (df=21)</text>
  <text x="115" y="145" text-anchor="middle" font-family="system-ui, sans-serif" font-size="11" fill="#ffedd5">key in vocabulary</text>
  <line x1="202" y1="130" x2="238" y2="130" stroke="#0f172a" stroke-width="2"/>
  <polygon points="236,125 246,130 236,135" fill="#0f172a"/>
  <rect x="248" y="106" width="446" height="48" rx="8" fill="#ffffff" stroke="#f97316" stroke-width="1.8"/>
  <text x="262" y="127" font-family="ui-monospace, monospace" font-size="12.5" font-weight="700" fill="#9a3412">[ doc-006 (tf=1, pos=[38]),       doc-017 (tf=2, pos=[5,12]), ... ]</text>
  <text x="262" y="145" font-family="system-ui, sans-serif" font-size="11" fill="#475569">Notice doc-006 matches both "bread" and "sauce"</text>
  <rect x="28" y="170" width="174" height="48" rx="8" fill="#16a34a"/>
  <text x="115" y="193" text-anchor="middle" font-family="ui-monospace, monospace" font-size="14" font-weight="700" fill="#ffffff">"python" (df=34)</text>
  <text x="115" y="209" text-anchor="middle" font-family="system-ui, sans-serif" font-size="11" fill="#dcfce7">key in vocabulary</text>
  <line x1="202" y1="194" x2="238" y2="194" stroke="#0f172a" stroke-width="2"/>
  <polygon points="236,189 246,194 236,199" fill="#0f172a"/>
  <rect x="248" y="170" width="446" height="48" rx="8" fill="#ffffff" stroke="#10b981" stroke-width="1.8"/>
  <text x="262" y="191" font-family="ui-monospace, monospace" font-size="12.5" font-weight="700" fill="#065f46">[ doc-009 (tf=2, pos=[1,25]),     doc-011 (tf=2, pos=[1,16]), ... ]</text>
  <text x="262" y="209" font-family="system-ui, sans-serif" font-size="11" fill="#475569">Positions let phrase queries check if two words sit side-by-side</text>
</svg>

A normal file stores **Document → Words**. An **inverted index** flips that direction around to **Term → Sorted Postings List**:
- **Posting**: one entry recording a document ID where the term appears (`doc-005`).
- **Term frequency (`tf`)**: how many times the term appears *inside that one document* (`doc-005` uses `"bread"` `3` times). Storing `{term: {doc_id: tf}}` sets up TF-IDF and BM25 ranking in Sessions 07–08.
- **Positional index**: optionally records exact word offsets (`[4, 12, 20]`) so phrase queries like `"tomato sauce"` can check if `"sauce"` sits at `pos(tomato) + 1`.

Notice why every postings list MUST stay sorted by `doc_id`: **Session 06** intersects lists with a fast two-pointer scan, and **Session 11** compresses ascending doc-ID gaps with delta+varint encoding! **Key terms**: **inverted index**, **postings list**, **term frequency (`tf`)**, **positional index**.

### 05.5 Choosing the dictionary structure: Hash vs B-tree/FST vs Inverted Index

```mermaid
flowchart LR
    H["Hash Table<br/>O(1) exact term lookup<br/>No prefix/range order"] --> Use1["Use when: exact keywords only<br/>(Python dict prototypes)"]
    B["Sorted Term Dict (B-Tree / FST)<br/>Prefix 'sa*' + range scans<br/>Points to postings"] --> Use2["Use in production engines:<br/>Lucene / OpenSearch term index"]
    I["Postings Lists (Sorted doc_ids)<br/>Stores tf + positions<br/>Supports AND/OR + BM25"] --> Use3["Use always for retrieval:<br/>fast intersection &amp; scoring"]
```

In small prototypes, a hash table (`dict`) looks up `"bread"` in O(1). Production engines like Lucene/OpenSearch combine **both worlds**: they store the *vocabulary keys* in a sorted **Finite State Transducer (FST) / B-tree** so prefix queries like `"sauc*"` or fuzzy spelling matches stay fast, and each leaf points straight to a compressed, sorted **postings list** for intersection and scoring. **Key terms**: **term dictionary**, **FST / B-tree**, **prefix query**, **sorted postings**.

## Worked example

Build both index shapes—postings lists `{term: [doc_ids]}` and term-frequency tables `{term: {doc_id: tf}}`—over three short documents and verify the exact counts:

```python
docs = {
    "doc-a": "Bake the bread. Fresh bread turns golden.",
    "doc-b": "Simmer tomato sauce until the sauce thickens.",
    "doc-c": "Python builds an inverted index for bread and sauce.",
}

def tokenize(text):
    tokens = []
    for raw in text.lower().split():
        clean = raw.strip(".,!?;:'\"()-")
        if clean:
            tokens.append(clean)
    return tokens

postings = {}
tf_index = {}

for doc_id in sorted(docs):
    for term in tokenize(docs[doc_id]):
        postings.setdefault(term, [])
        if doc_id not in postings[term]:
            postings[term].append(doc_id)
        tf_index.setdefault(term, {})
        tf_index[term][doc_id] = tf_index[term].get(doc_id, 0) + 1

print("vocabulary size:", len(postings))
print("bread postings:", postings["bread"])
print("bread tf:", tf_index["bread"])
print("sauce tf:", tf_index["sauce"])
```

Expected output:

```text
vocabulary size: 17
bread postings: ['doc-a', 'doc-c']
bread tf: {'doc-a': 2, 'doc-c': 1}
sauce tf: {'doc-b': 2, 'doc-c': 1}
```

Notice `sorted(docs)` guarantees ascending document IDs in every postings list, and `"bread"` appears only *once* in `postings["bread"]` for `doc-a` while recording `tf = 2` in `tf_index["bread"]`.

## How this connects to the workshop
In `workshop/WORKSHOP.md`, you implement `tokenize()`, build sorted postings lists and `tf` maps on a tiny verifiable 3-doc set, and inspect real term frequencies across all 204 corpus documents. **Session 06** immediately takes these sorted postings lists and performs fast `AND` / `OR` / `NOT` Boolean queries over them.

## Common pitfalls
- **Appending `doc_id` once per occurrence instead of once per document**: makes `postings["bread"]` say `['doc-a', 'doc-a']`—keep repeat counts inside `tf`, not the postings list.
- **Forgetting to sort document IDs before indexing**: directory listings (`readdir` / `os.listdir`) come back in filesystem order; unsorted postings break two-pointer intersections in Session 06.
- **Indexing lowercase while querying mixed case**: `"Sauce"` misses `"sauce"` unless queries pass through the exact same `tokenize()`.
- **Leaving empty strings `""` in tokens**: a standalone dash `"-"` or `"?"` strips down to `""` and pollutes vocabulary stats unless you check `if clean:`.
- **Looking up missing query terms without `.get()`**: `index["unknown"]` crashes with `KeyError` instead of safely returning `[]`.

## Self-check quiz
1. Explain the difference between **document frequency (`df`)** and **term frequency (`tf`)** using `"bread"` in `doc-005` (`tf=3`, corpus `df=20`).
2. Why must documents be processed in **sorted `doc_id` order** (or postings sorted after building)?
3. What happens if `tokenize()` runs `.strip(".,!?")` on `"-"` and you forget to drop empty strings?
4. Your corpus contains `"rovers"` but a user types `"rover"`. Which technique bridges them—and why must both index time and query time apply it?
5. Why can a sorted **B-tree / FST** answer `"sa*"` prefix queries while a plain **hash index** cannot?

<details>
<summary>Answers</summary>

1. **`tf = 3`** counts how many times `"bread"` occurs inside one specific document (`doc-005`). **`df = 20`** counts how many distinct documents across the entire 204-doc collection contain `"bread"` at least once.
2. Ascending `doc_id` order allows `O(m + n)` two-pointer intersections (Session 06), delta-gap compression (Session 11), and predictable deterministic output.
3. Stripping `"-"` yields `""`, inserting an empty-string key into your inverted index and inflating vocabulary size and word counts.
4. **Stemming** (or lemmatization). Both index terms and user query terms must pass through the identical stemmer so `"rovers"` and `"rover"` normalize to the exact same root key.
5. Hash functions scramble keys randomly across buckets so alphabetical neighbors sit far apart; a B-tree / FST keeps keys lexicographically sorted so all `"sa*"` terms sit contiguously.
</details>

## Next
[→ Start the workshop](workshop/WORKSHOP.md) — build a real tokenizer, postings list, and `tf` inverted index.