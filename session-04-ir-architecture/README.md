# Session 04 — IR Systems: End-to-End Architecture
> Before writing complex rankers or crawlers, you need a mental blueprint of the whole machine. Today you map all eight stages of a modern search engine—and see exactly where lexical and semantic search plug in.

## What you'll learn
- The **8 core stages** of an Information Retrieval architecture and the strict boundary between **offline** indexing and **online** querying
- Why SQL databases (`SELECT ... WHERE`) excel at structured filters (`price < 60`) but fail at unstructured relevance (`"cheap sturdy lamp"`)
- Why exact-word matching hits a wall (**0 hits** for `"soccer"` when docs say `"football"`) and where **semantic embeddings** attach without breaking the rest of the system
- How all **25 course sessions** fit onto those 8 architectural stages

## Concepts

### 04.1 One machine, eight moving parts

```mermaid
flowchart TB
    subgraph OFFLINE["Offline Pipeline (runs once per crawl / update)"]
        direction LR
        S1["1. CRAWL<br/>Fetch raw pages<br/>(S17–S19)"] --> S2["2. PARSE<br/>Extract fields &amp; text<br/>(S01–S02, S18)"]
        S2 --> S3["3. DEDUPE<br/>Drop near-copies<br/>(S20)"]
        S3 --> S4["4. INDEX<br/>Inverted index<br/>(S03, S05, S21)"]
        S3 --> S5["5. EMBED<br/>Vector store<br/>(S12–S14)"]
    end
    subgraph ONLINE["Online Query Path (runs per user search in milliseconds)"]
        direction LR
        U(["User Query"]) --> S6["6. RETRIEVE<br/>Lexical + Vector candidates<br/>(S06, S13, S22)"]
        S6 --> S7["7. RANK<br/>Score &amp; re-rank top-k<br/>(S07–S09, S16, S22)"]
        S7 --> Res(["Ranked Results"])
    end
    S4 --> S6
    S5 --> S6
    Res --> S8["8. EVALUATE<br/>qrels, NDCG &amp; MRR<br/>(S10, S23–S25)"]
    S8 -. "Offline feedback loop:<br/>tune k1, b, weights" .-> S7
```

Every search engine—an e-commerce catalog, a code search tool, or Google—separates into **8 coordinated stages** split across two timelines:
1. **Offline stages (`CRAWL → PARSE → DEDUPE → INDEX + EMBED`)**: slow, heavy work done once whenever documents arrive. It builds durable indexes on disk/RAM.
2. **Online stages (`RETRIEVE → RANK`)**: fast, millisecond work executed every time a shopper types a query, reading only the pre-built indexes.
3. **Evaluation feedback loop (`EVALUATE`)**: measures result quality (NDCG, MRR) against relevance judgments (`qrels`) so engineers can safely tune rankers and weights offline.

Mixing offline work into the online path—such as crawling live pages or re-tokenizing raw files while a user waits—is one of the fastest ways to crash a production search engine. Analogy: **hospital operations**—labs and pharmacy stock shelves *ahead of time* (offline) so the ER triage team can treat patients *immediately* (online), while periodic audits (`EVALUATE`) improve protocols. **Key terms**: **offline pipeline**, **online query path**, **candidate retrieval**, **feedback loop**.

### 04.2 Databases vs IR: structured filters vs unstructured meaning

<svg viewBox="0 0 720 230" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="Structured SQL table query vs unstructured free-text IR ranking">
  <rect width="720" height="230" rx="12" fill="#f8fafc"/>
  <rect x="20" y="20" width="330" height="190" rx="10" fill="#ffffff" stroke="#3b82f6" stroke-width="1.8"/>
  <text x="185" y="45" text-anchor="middle" font-family="system-ui, sans-serif" font-size="14" font-weight="700" fill="#1d4ed8">SQL Database (Structured Columns)</text>
  <rect x="38" y="60" width="294" height="26" rx="4" fill="#eff6ff"/>
  <text x="50" y="77" font-family="ui-monospace, monospace" font-size="11.5" font-weight="700" fill="#1e3a8a">id | category    | price | rating</text>
  <text x="50" y="101" font-family="ui-monospace, monospace" font-size="11.5" fill="#0f172a">01 | electronics |  49.0 | 4.8</text>
  <text x="50" y="119" font-family="ui-monospace, monospace" font-size="11.5" fill="#0f172a">02 | kitchen     |  29.5 | 4.2</text>
  <rect x="38" y="136" width="294" height="30" rx="6" fill="#dcfce7"/>
  <text x="185" y="155" text-anchor="middle" font-family="ui-monospace, monospace" font-size="11" font-weight="700" fill="#166534">WHERE category='electronics' AND price&lt;60</text>
  <text x="185" y="190" text-anchor="middle" font-family="system-ui, sans-serif" font-size="12" fill="#0f172a">Exact yes/no match — fails on "cheap sturdy lamp"</text>
  <rect x="370" y="20" width="330" height="190" rx="10" fill="#ffffff" stroke="#f97316" stroke-width="1.8"/>
  <text x="535" y="45" text-anchor="middle" font-family="system-ui, sans-serif" font-size="14" font-weight="700" fill="#c2410c">IR Engine (Unstructured Free Text)</text>
  <rect x="388" y="60" width="294" height="58" rx="6" fill="#fff7ed"/>
  <text x="400" y="80" font-family="system-ui, monospace" font-size="11" fill="#0f172a">"Heavy-duty steel desk lamp for</text>
  <text x="400" y="96" font-family="ui-monospace, monospace" font-size="11" fill="#0f172a">students on a tight budget — $34"</text>
  <text x="400" y="112" font-family="system-ui, sans-serif" font-size="10.5" fill="#9a3412">No "cheap" or "sturdy" column exists!</text>
  <rect x="388" y="136" width="294" height="30" rx="6" fill="#ffedd5"/>
  <text x="535" y="155" text-anchor="middle" font-family="ui-monospace, monospace" font-size="11.5" font-weight="700" fill="#9a3412">Query: "cheap sturdy lamp" -&gt; Score: 0.91</text>
  <text x="535" y="190" text-anchor="middle" font-family="system-ui, sans-serif" font-size="12" fill="#0f172a">Judges graded relevance &amp; semantic match</text>
</svg>

A relational **database** excels when data lives in typed columns (`price < 60 AND category = 'electronics'` returns an exact, binary set of rows). Free-text descriptions are **unstructured**: the concept `"sturdy"` might be written as `"heavy-duty steel"`, and `"cheap"` as `"tight budget"`. SQL `LIKE '%sturdy%'` misses both—and returns an unranked blob.

Real production search engines combine **both** in one query: filter structured fields (`price < 100`) cleanly, then **rank** unstructured text (`"waterproof hiking boots"`) by relevance (**Session 21–22**). **Key terms**: **structured data**, **unstructured text**, **exact filter**, **graded relevance**.

### 04.3 The vocabulary gap: why semantic search attaches cleanly

<svg viewBox="0 0 720 190" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="Measured vocabulary mismatch on course corpus: football has 34 docs while soccer has 0">
  <rect width="720" height="190" rx="12" fill="#f8fafc"/>
  <text x="360" y="28" text-anchor="middle" font-family="system-ui, sans-serif" font-size="14" font-weight="700" fill="#0f172a">Measured Exact-Word Matches on datasets/corpus/ (204 docs)</text>
  <text x="165" y="64" text-anchor="end" font-family="ui-monospace, monospace" font-size="12.5" font-weight="700" fill="#065f46">"football" (in corpus)</text>
  <rect x="178" y="48" width="380" height="22" rx="4" fill="#16a34a"/>
  <text x="568" y="64" font-family="system-ui, sans-serif" font-size="12.5" font-weight="700" fill="#166534">34 docs matched</text>
  <text x="165" y="102" text-anchor="end" font-family="ui-monospace, monospace" font-size="12.5" font-weight="700" fill="#b91c1c">"soccer" (user query)</text>
  <rect x="178" y="86" width="4" height="22" rx="2" fill="#ef4444"/>
  <text x="192" y="102" font-family="system-ui, sans-serif" font-size="12.5" font-weight="700" fill="#b91c1c">0 docs matched — pure lexical miss!</text>
  <text x="165" y="140" text-anchor="end" font-family="ui-monospace, monospace" font-size="12.5" font-weight="700" fill="#b91c1c">"rover" (singular query)</text>
  <rect x="178" y="124" width="4" height="22" rx="2" fill="#f97316"/>
  <text x="192" y="140" font-family="system-ui, sans-serif" font-size="12.5" font-weight="700" fill="#c2410c">0 docs matched (corpus uses plural "rovers") — stemming fixes this (S05/S21)</text>
  <text x="360" y="172" text-anchor="middle" font-family="system-ui, sans-serif" font-size="12" fill="#334155">Embeddings (Session 12–14) plug alongside the Inverted Index so "soccer" finds "football" docs.</text>
</svg>

Measurements on our 204-document corpus expose two distinct lexical failures:
1. **Morphological mismatch (`"rover"` vs `"rovers"`)**: fixed by **stemming / lemmatization** inside the text analyzer (**Sessions 05 & 21**).
2. **Synonym / semantic mismatch (`"soccer"` vs `"football"`)**: two completely different spellings sharing the same meaning. No stemmer can turn `"soccer"` into `"football"`.

Notice in our 8-stage diagram that **semantic search does not destroy the machine**: it simply adds **Stage 5 (`EMBED`)** alongside **Stage 4 (`INDEX`)**, giving **Stage 6 (`RETRIEVE`)** both keyword candidates and vector candidates to pass into **Stage 7 (`RANK`)**. **Key terms**: **lexical gap**, **stemming**, **embedding path**, **hybrid retrieval**.

### 04.4 All 25 sessions mapped onto five phases

```mermaid
flowchart LR
    P1["Phase 1: Foundations<br/>S01 Text I/O<br/>S02 Formats &amp; OS Cache<br/>S03 Linear Scan vs Dict<br/>S04 System Architecture"] --> P2["Phase 2: Lexical Engine<br/>S05 Inverted Index<br/>S06 Boolean Algebra<br/>S07 TF-IDF &amp; Vectors<br/>S08 BM25 Tuning<br/>S09 Probabilistic LM<br/>S10 Evaluation Metrics<br/>S11 Compression &amp; Skips"]
    P2 --> P3["Phase 3: Semantic &amp; ML<br/>S12 Embeddings<br/>S13 Vector Databases<br/>S14 Semantic Engine<br/>S15 Clustering &amp; Classification<br/>S16 Learning to Rank"]
    P3 --> P4["Phase 4: Web &amp; Data<br/>S17 Crawler Architecture<br/>S18 Crawling Practice<br/>S19 Shop Crawl Workshop<br/>S20 Near-Duplicates"]
    P4 --> P5["Phase 5: Production<br/>S21 OpenSearch<br/>S22 Hybrid + Reranking<br/>S23 End-to-End Build<br/>S24 Integration Clinic<br/>S25 Capstone"]
```

Notice one anchor running across the middle: **Session 10** builds the shared evaluation yardstick (`precision@k`, `MRR`, `MAP`, `NDCG@10`), and **Sessions 16, 22, and 23** reuse those exact metrics to prove whether ML rankers and hybrid fusion actually improve search quality. **Key terms**: **lexical ranking**, **semantic search**, **web crawling**, **hybrid production**.

## Worked example

Verify that every architectural requirement in an 8-stage IR engine maps cleanly to a concrete course session—zero orphan boxes:

```python
architecture = [
    ("CRAWL",    "offline", "S17-19"),
    ("PARSE",    "offline", "S01-02, S18"),
    ("DEDUPE",   "offline", "S20"),
    ("INDEX",    "offline", "S03, S05, S21"),
    ("EMBED",    "offline", "S12-14"),
    ("RETRIEVE", "online",  "S06, S13, S22"),
    ("RANK",     "online",  "S07-09, S16, S22"),
    ("EVALUATE", "loop",    "S10, S23-25"),
]

print("Total architectural stages:", len(architecture))
for stage, timing, sessions in architecture:
    print(f"{stage:<9} | {timing:<7} | {sessions}")
```

Expected output:

```text
Total architectural stages: 8
CRAWL     | offline | S17-19
PARSE     | offline | S01-02, S18
DEDUPE    | offline | S20
INDEX     | offline | S03, S05, S21
EMBED     | offline | S12-14
RETRIEVE  | online  | S06, S13, S22
RANK      | online  | S07-09, S16, S22
EVALUATE  | loop    | S10, S23-25
```

All **8 stages** are accounted for, and the `offline` vs `online` boundary stays crystal clear.

## How this connects to the workshop
In `workshop/WORKSHOP.md`, you act as the search engineer for an outdoor store, mapping 8 concrete business requirements (fast queries, handling synonyms, blocking duplicate pages, measuring quality) onto the 8 stages above. **Session 05** immediately zooms into Stage 4 (`INDEX`) to build a real inverted index.

## Common pitfalls
- **Putting offline stages inside the online request handler**: running web fetches or heavy document re-tokenization at query time ruins tail latency.
- **Assuming SQL `LIKE '%term%'` replaces search**: `LIKE` scans rows without relevance ranking, term weighting, or typo/synonym handling.
- **Deploying neural embeddings without measuring a baseline**: always check exact-word gaps (`"soccer"` → `0` hits) and benchmark against BM25 first.
- **Building a parts list without data flows**: knowing the boxes isn't enough—trace how document IDs and candidate scores flow from stage to stage.
- **Skipping the `EVALUATE` feedback loop**: without `NDCG` / `MRR` metrics, every "improvement" is guesswork.

## Self-check quiz
1. Which architectural stages run **offline** (once per crawl/update), and which run **online** (per user search)?
2. Why can a SQL query filter `price < 60` effortlessly yet fail on `"cheap sturdy lamp"`?
3. When adding semantic search in Sessions 12–14, which existing stages change and which stay intact?
4. Our corpus measurement showed `0` matches for `"rover"` and `0` matches for `"soccer"`. Which distinct fix solves each one?
5. What is the role of the dashed feedback arrow from `EVALUATE` back to `RANK`?

<details>
<summary>Answers</summary>

1. **Offline**: `CRAWL`, `PARSE`, `DEDUPE`, `INDEX`, and `EMBED`. **Online**: `RETRIEVE` and `RANK`.
2. `price` is a typed numeric schema column, whereas `"cheap"` and `"sturdy"` describe subjective meaning scattered across unstructured text prose—requiring IR ranking.
3. You add **EMBED** (vector creation) offline and connect a **vector store** path into **RETRIEVE** online. `CRAWL`, `PARSE`, `DEDUPE`, `INDEX`, and `EVALUATE` keep their same roles.
4. `"rover"` vs `"rovers"` is morphological variation solved by **stemming/lemmatization** in the analyzer (S05/S21); `"soccer"` vs `"football"` is a true synonym gap solved by **semantic embeddings** (S12–14).
5. It closes the engineering loop: evaluation scores (`NDCG`, `MRR`) guide parameter tuning (`k1`, `b`, hybrid weights) offline so future online rankings actually get better.
</details>

## Next
[→ Start the workshop](workshop/WORKSHOP.md) — map real shop requirements onto the 8-stage search architecture.
