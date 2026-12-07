# Session 01 — Course Intro & Text File I/O
> Every search engine begins with raw text on disk. Today we learn how files are opened, decoded into strings, streamed line by line, and cleaned into countable tokens.

## What you'll learn
- Where text file I/O fits inside a complete 25-session Information Retrieval (IR) pipeline
- What actually happens under the hood when a program opens, buffers, flushes, and closes a file
- Why `with` context managers prevent leaked OS file handles
- How **UTF-8** converts human text (`str`) into disk **bytes** and back without garbling characters
- Why streaming a corpus **line by line** lets us count and search files larger than RAM

## Concepts

### 01.1 Where you are: the end-to-end IR pipeline

```mermaid
flowchart LR
    C["1. Crawl<br/>(S17–S19)"] --> P["2. Parse<br/>(S01–S02, S18)"]
    P --> D["3. Dedupe<br/>(S20)"]
    D --> I["4. Index<br/>(S03, S05, S21)"]
    D --> E["5. Embed<br/>(S12–S14)"]
    Q["User Query"] --> R["6. Retrieve<br/>(S06, S13, S22)"]
    I --> R
    E --> R
    R --> K["7. Rank<br/>(S07–S09, S16, S22)"]
    K --> V["8. Evaluate<br/>(S10, S23–S25)"]
    V -. "tune parameters" .-> K
```

Before a search engine can rank a single document, it has to **read** the raw text off disk. A modern search system is an assembly line split into two halves: an **offline pipeline** that crawls, parses, cleans, and indexes documents ahead of time, and an **online pipeline** that turns a user's **query** into ranked results in milliseconds.

Analogy: imagine running a restaurant kitchen. You do prep work (washing, chopping, labeling ingredients) *before* customers arrive, so when an order hits the counter you can plate a dish in minutes. **Key terms**: **pipeline**, **corpus**, **query**, **rank**.

### 01.2 A file's lifecycle: open, read/write, flush, close

```mermaid
sequenceDiagram
    participant Code as Your Code
    participant Buf as Buffered File Object (RAM)
    participant OS as OS Kernel / File Descriptor
    participant Disk as Storage (SSD / Disk)
    Code->>OS: open("notes.txt", mode="r", encoding="utf-8")
    OS-->>Code: returns handle (file descriptor) — no text read yet
    Code->>Buf: read() / iterate lines
    OS->>Buf: pulls raw bytes in chunks
    Buf-->>Code: decodes UTF-8 bytes into str
    Code->>OS: close() — flushes buffers & frees handle
```

When you call `open()`, the operating system does not copy the whole file into memory. Instead, it verifies permissions, creates an entry in an OS table called a **file descriptor** (a small integer ID), and hands your program a **file object** wrapping a memory **buffer**. Actual bytes only move when you read or write (one critical exception: `mode="w"` empties an existing file immediately on open!).

Here are the four parameters you will rely on constantly:
- `mode="r"` — **Read** (default). Fails if the file does not exist.
- `mode="w"` — **Write**. Creates a new file, or **erases an existing file** immediately.
- `mode="a"` — **Append**. Keeps existing content and adds new writes at the end.
- `encoding="utf-8"` — Always specify UTF-8 so accented or non-Latin characters decode identically on Linux, macOS, and Windows.

Analogy: calling `open()` is like checking out a library card and walking to the shelf—you hold access to the book (`handle`), not a photocopy of every page. **Key terms**: **file object**, **handle**, **buffer**, **file descriptor**.

### 01.3 Safe cleanup with context managers (`with`)

<svg viewBox="0 0 720 190" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="Manual open and close vs with-block safety">
  <rect width="720" height="190" rx="12" fill="#f8fafc"/>
  <rect x="24" y="24" width="322" height="142" rx="10" fill="#fef2f2" stroke="#ef4444" stroke-width="2"/>
  <text x="42" y="50" font-family="system-ui, sans-serif" font-size="14" font-weight="700" fill="#991b1b">Fragile: manual open() / close()</text>
  <text x="42" y="76" font-family="ui-monospace, monospace" font-size="12.5" fill="#1e293b">f = open("doc.txt", encoding="utf-8")</text>
  <text x="42" y="96" font-family="ui-monospace, monospace" font-size="12.5" fill="#b91c1c">data = parse(f.read())  # crashes!</text>
  <text x="42" y="116" font-family="ui-monospace, monospace" font-size="12.5" fill="#94a3b8">f.close()               # never runs</text>
  <text x="42" y="146" font-family="system-ui, sans-serif" font-size="12.5" fill="#991b1b">Result: leaked OS handle &amp; locked file</text>
  <rect x="374" y="24" width="322" height="142" rx="10" fill="#ecfdf5" stroke="#10b981" stroke-width="2"/>
  <text x="392" y="50" font-family="system-ui, sans-serif" font-size="14" font-weight="700" fill="#065f46">Safe: context manager (with block)</text>
  <text x="392" y="76" font-family="ui-monospace, monospace" font-size="12.5" fill="#1e293b">with open("doc.txt", encoding="utf-8") as f:</text>
  <text x="392" y="96" font-family="ui-monospace, monospace" font-size="12.5" fill="#047857">    data = parse(f.read())</text>
  <text x="392" y="120" font-family="system-ui, sans-serif" font-size="12.5" fill="#065f46">Block exits (normally OR on error)</text>
  <text x="392" y="146" font-family="system-ui, sans-serif" font-size="12.5" font-weight="700" fill="#065f46">Guaranteed: close() always runs</text>
</svg>

If an exception happens between `open()` and `close()`, your program exits that function without ever releasing the handle. On a 200-file corpus that might slip by unnoticed; on a 50,000-page web crawl you quickly hit the OS `Too many open files` limit and crash.

A **context manager** (`with open(...) as f:`) guarantees that `close()` runs the instant execution leaves the indented block—even if an error occurred inside it. Analogy: a spring-loaded door that automatically latches behind you when you walk out, whether you walked out calmly or tripped on the threshold. **Key terms**: **context manager**, **`with` block**, **handle leak**.

### 01.4 Text vs bytes: UTF-8 encoding and mojibake

<svg viewBox="0 0 720 180" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="UTF-8 encode and decode round trip">
  <rect width="720" height="180" rx="12" fill="#f8fafc"/>
  <rect x="28" y="42" width="168" height="90" rx="10" fill="#eff6ff" stroke="#3b82f6" stroke-width="2"/>
  <text x="112" y="72" text-anchor="middle" font-family="system-ui, sans-serif" font-size="14" font-weight="700" fill="#1e40af">Human Text (str)</text>
  <text x="112" y="102" text-anchor="middle" font-family="ui-monospace, monospace" font-size="18" fill="#0f172a">"café"</text>
  <line x1="204" y1="70" x2="266" y2="70" stroke="#0f172a" stroke-width="2"/>
  <polygon points="266,65 276,70 266,75" fill="#0f172a"/>
  <text x="240" y="58" text-anchor="middle" font-family="ui-monospace, monospace" font-size="11.5" fill="#2563eb">.encode("utf-8")</text>
  <rect x="280" y="42" width="180" height="90" rx="10" fill="#fff7ed" stroke="#f97316" stroke-width="2"/>
  <text x="370" y="72" text-anchor="middle" font-family="system-ui, sans-serif" font-size="14" font-weight="700" fill="#9a3412">Raw Bytes (Disk / Wire)</text>
  <text x="370" y="102" text-anchor="middle" font-family="ui-monospace, monospace" font-size="14" fill="#0f172a">63 61 66 C3 A9</text>
  <text x="370" y="122" text-anchor="middle" font-family="system-ui, sans-serif" font-size="11" fill="#9a3412">'é' takes 2 bytes (C3 A9)</text>
  <line x1="468" y1="70" x2="530" y2="70" stroke="#0f172a" stroke-width="2"/>
  <polygon points="530,65 540,70 530,75" fill="#0f172a"/>
  <text x="504" y="58" text-anchor="middle" font-family="ui-monospace, monospace" font-size="11.5" fill="#059669">.decode("utf-8")</text>
  <rect x="544" y="42" width="148" height="90" rx="10" fill="#ecfdf5" stroke="#10b981" stroke-width="2"/>
  <text x="618" y="72" text-anchor="middle" font-family="system-ui, sans-serif" font-size="14" font-weight="700" fill="#065f46">Decoded Text</text>
  <text x="618" y="102" text-anchor="middle" font-family="ui-monospace, monospace" font-size="18" fill="#0f172a">"café"</text>
  <text x="360" y="160" text-anchor="middle" font-family="system-ui, sans-serif" font-size="12" fill="#dc2626">Wrong decoder (e.g., latin-1 on UTF-8 bytes) turns "café" into garbled mojibake: "cafÃ©"</text>
</svg>

Disks and networks only store numbers between 0 and 255 (**bytes**). Human **strings** (`str`) are sequences of Unicode characters. Calling `.encode("utf-8")` translates characters into bytes; `.decode("utf-8")` reverses the trip.

UTF-8 is clever and backward-compatible with English ASCII: standard letters like `c`, `a`, `f` take 1 byte each, while `é`, `ش`, or `🚀` take 2 to 4 bytes. If a writer encodes bytes as UTF-8 and a reader decodes them with another rulebook (such as Windows-1252 or Latin-1), you get **mojibake**—garbled text like `cafÃ©` that breaks search matching silently. Analogy: Morse code—both sender and receiver must agree on the same dot-dash codebook. **Key terms**: **bytes**, **encoding**, **UTF-8**, **mojibake**.

### 01.5 Streaming line by line to count and match

![Top-8 word counts measured from a real corpus document](images/01-05-wordcount-doc001.png)

Calling `f.read()` slurps an entire file into RAM at once—fine for a 300-byte product snippet, disastrous for a 20 GB web crawl dump. Iterating `for line in f:` pulls one line at a time through the buffer, using **constant O(1) memory** regardless of file size.

Inside that loop, two foundational operations happen:
1. **Normalize & split**: lowercase each line, split on whitespace, and strip edge punctuation (`.,!?`) so `"Search"` and `"search."` count as the same **token**.
2. **Tally**: store counts in a dictionary (`counts[word] = counts.get(word, 0) + 1`). Above are real measured word counts from `datasets/corpus/doc-001.txt`.

Analogy: counting red marbles by pouring a giant barrel through a narrow funnel one marble at a time instead of dumping the whole barrel onto your living room floor. **Key terms**: **streaming iteration**, **token**, **tally**, **O(1) memory**.

## Worked example

Here is a tiny self-contained script reading a three-line sample document, counting normalized words, and finding matching lines cleanly with `with`:

```python
sample_lines = [
    "Search quality starts with clean text files.",
    "Text files use UTF-8 encoding for search.",
    "Clean tokens make ranking accurate."
]

counts = {}
quality_lines = 0

for line in sample_lines:
    if "quality" in line.lower():
        quality_lines += 1
    for raw in line.lower().split():
        word = raw.strip(".,!?;:")
        if word:
            counts[word] = counts.get(word, 0) + 1

top_word = sorted(counts, key=counts.get, reverse=True)[0]
print("total words:", sum(counts.values()))
print("unique words:", len(counts))
print("top word:", top_word, counts[top_word])
print("lines mentioning 'quality':", quality_lines)
```

Expected output:

```text
total words: 20
unique words: 14
top word: search 2
lines mentioning 'quality': 1
```

Notice how stripping punctuation (`files.` → `files`) and lowercasing (`Clean` → `clean`) prevents duplicate dictionary keys before any indexing ever starts.

## How this connects to the workshop
In `workshop/WORKSHOP.md`, you step from reading a tiny sample file to scanning all **204 documents** in `datasets/corpus/`, accumulating per-document statistics without holding every document string in memory at once. Session 03 builds directly on this file-reading loop to show why re-reading 204 files per query is too slow—motivating the first search index.

## Common pitfalls
- **Omitting `encoding="utf-8"`** in `open()`: defaults to the OS locale (`cp1252` on some Windows setups, `utf-8` on Linux), causing subtle bugs across machines.
- **Forgetting `close()`** or skipping `with`: leaks file descriptors and can prevent flushed output from appearing immediately.
- **Using `f.read()` on multi-gigabyte logs**: blows past RAM when `for line in f:` solves the job in constant memory.
- **Counting raw tokens like `"Text."` and `"text"` separately**: always lowercase and strip edge punctuation consistently.
- **Opening an existing file with `mode="w"` by accident**: truncates the file to zero bytes the instant `open()` runs.

## Self-check quiz
1. Which stage of the IR pipeline converts raw web/file bytes into clean text fields?
2. What breaks if a crash occurs between a manual `open()` and `close()`?
3. Why does `with open(...) as f:` solve that risk?
4. In Python, does `"café".encode("utf-8")` return `str` or `bytes`, and why is `len("café".encode("utf-8"))` equal to `5` instead of `4`?
5. Why should you prefer `for line in f:` over `f.read()` when scanning a 15 GB Wikipedia XML dump?

<details>
<summary>Answers</summary>

1. **Parse**—turning raw HTML/files into clean normalized fields before indexing or embedding.
2. `close()` never runs, so the OS file handle leaks; on busy servers or crawlers you run out of file descriptors and crash.
3. A context manager guarantees its exit cleanup (`f.close()`) executes whenever the `with` block exits, even if an exception is raised inside.
4. It returns `bytes`. In UTF-8, ASCII characters (`c`, `a`, `f`) take 1 byte each while `é` takes 2 bytes (`0xC3 0xA9`), giving 5 bytes total.
5. `for line in f:` reads line by line in O(1) memory, whereas `f.read()` tries to load all 15 GB into RAM at once.
</details>

## Next
[→ Start the workshop](workshop/WORKSHOP.md) — inspect corpus documents and write a clean streaming word-counter.
