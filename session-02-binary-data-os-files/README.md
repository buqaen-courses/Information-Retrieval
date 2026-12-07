# Session 02 — Binary Data, Serialization & OS-Level Files
> Session 01 taught you to stream plain text. Today you compare how search engines store structured data on disk—text vs binary—and trace where bytes actually wait inside the OS before hitting storage.

## What you'll learn
- What **serialization** means and how CSV, JSON, NDJSON, and binary formats trade size, speed, and readability
- Measured size and load-time differences across formats on 12 rows, 128 products, and 10,000 profiles
- Where written bytes live first: application buffer vs OS **page cache** vs physical disk
- The real difference between `flush()`, `os.fsync()`, and an OS **file descriptor**
- Why a **hash index** gives O(1) exact lookups while a **B-tree** supports sorted ranges (`50 <= price <= 80`)

## Concepts

### 02.1 Serialization: turning live objects into bytes and back

![Measured file sizes across formats on 12 product rows](images/02-03-format-sizes-12rows.png)

Memory objects like dictionaries, lists, and vectors live inside a single running process. To save them to disk or send them over HTTP, you must **serialize** them—flatten them into a linear stream of **bytes**—and later **deserialize** them back into live objects.

Every serialization format sits somewhere inside a three-way trade-off triangle:
- **Compactness**: how many bytes it consumes on disk or across the network.
- **Parse speed**: how many CPU cycles it takes to turn bytes back into objects.
- **Interoperability**: whether any language or tool (JavaScript, Rust, OpenSearch) can read it, or only one language.

Analogy: packing a suitcase for moving day. Folding clothes flat with no labels saves space (**CSV**); writing a detailed inventory manifest lets strangers unpack cleanly (**JSON**); freezing a whole closet shelf intact lets you restore your room instantly if you already own the matching shelves (**pickle / binary**). **Key terms**: **serialization**, **deserialization**, **format trade-off**, **round trip**.

### 02.2 Text formats: CSV, JSON, and NDJSON

![Measured sizes on 10,000 profiles: CSV 1.17 MB, pickle 1.20 MB, NDJSON 2.33 MB, JSON 2.98 MB](images/02-06-format-sizes-10k.png)

Text formats encode numbers and strings as readable UTF-8 characters:
- **CSV** (comma-separated values): writes the column header once at the top, then one row per line. Because field names are never repeated, CSV is the smallest text format (1.17 MB for 10,000 profiles above). Catch: **CSV has no types**—the price `19.99` loads back as the text string `"19.99"`.
- **JSON**: preserves nested objects, arrays, booleans, and numbers, readable by every language. Catch: one top-level `[ ... ]` array forces parsers to read the whole file, and `indent=2` formatting inflates size to 2.98 MB.
- **NDJSON** (newline-delimited JSON): places **one complete JSON object per line** (`{"id": 1}\n{"id": 2}\n`) with no outer brackets. You will see NDJSON again in **Session 21**, because OpenSearch's `_bulk` API uses NDJSON so it can stream millions of documents line by line!

Analogy: a **spreadsheet grid** (CSV), a **nested filing card** (JSON), and a **continuous cash-register tape** where each receipt is self-contained (NDJSON). **Key terms**: **CSV**, **JSON**, **NDJSON**, **schema-less streaming**.

### 02.3 Binary formats: pickle, `struct`, and `.npy` arrays

![Measured median load time across formats on 12 rows and 128 products](images/02-04-format-load-times.png)

Why does **pickle** load 128 products in **0.21 ms** while **CSV** takes **0.77 ms** (nearly **3.7× faster**)? Because parsing text digits like `"19.99"` back into IEEE-754 floating-point memory requires character-by-character math, whereas binary formats copy raw machine numbers directly.

Three binary styles used across IR systems:
1. **Language-native serializers** (`pickle`): preserve nested dicts and exact types quickly, but tie you to Python and carry a security risk (`pickle.load` can execute arbitrary code—never load untrusted pickles).
2. **Fixed-width binary records** (`struct`): you specify exact byte widths (`int32` = 4 bytes, `float32` = 4 bytes), allowing random-access seeks straight to record #999 in O(1) without scanning earlier rows.
3. **Dense numerical arrays** (`.npy` / float buffers): stores a 384-dimensional vector matrix as one contiguous RAM-mappable block of `float32` numbers—the exact representation vector databases use in **Sessions 12–14**.

Analogy: reading a spelled-out check (`"nineteen dollars and ninety-nine cents"`) vs sliding a magnetic card—text is safer for humans to inspect, binary is built for machines. **Key terms**: **binary format**, **fixed-width record**, **parse overhead**, **type preservation**.

### 02.4 Where bytes wait: app buffer, OS page cache, and disk

```mermaid
flowchart LR
    App["Your Program<br/>f.write('hello')"] -->|"copies into RAM"| AppBuf["Language Buffer (~8 KB)<br/>lives in user space"]
    AppBuf -->|"flush() or buffer full<br/>(OS write syscall)"| PageCache["OS Page Cache (RAM)<br/>lives in kernel space"]
    PageCache -->|"os.fsync() forces it,<br/>or kernel flushes later"| Disk["Physical SSD / Disk<br/>durable storage"]
```

When your code calls `f.write(...)`, **zero bytes touch the physical disk** right away. System calls into the operating system kernel are expensive compared to RAM copies, so runtimes collect small writes inside an ~8 KB **user-space buffer** first.

Once that buffer fills (or you call `flush()`), one syscall hands those bytes to the OS kernel's **page cache**—a region of RAM managed by the OS to keep disk I/O fast. That explains why reading a 50 MB index file a second time feels instantaneous: the OS serves the second read straight out of the warm page cache!

Analogy: dropping a letter in your **desk outbox** (app buffer) → carrying the tray to the **building mailroom** (`flush()` → page cache) → watching the courier truck actually leave the building (`fsync()` → physical disk). **Key terms**: **user-space buffer**, **page cache**, **syscall**, **warm cache**.

### 02.5 `flush()`, `fsync()`, and file descriptors

![Measured syscall cost of 2,000 small 64-byte writes: buffered vs unbuffered](images/02-02-buffering-cost.png)

Why bother buffering? On 2,000 tiny 64-byte writes, sending every write unbuffered fires **2,000 OS syscalls (8.789 ms)**, while buffering batches them into **16 OS writes (0.614 ms)**—**14.3× faster** before even hitting disk spin/flash latency.

Here is the exact contract of each control call:
- **`f.fileno()`**: reveals the small integer **file descriptor** (`3`, `4`, `5`...) the OS assigned when opening the file (`0`=stdin, `1`=stdout, `2`=stderr).
- **`f.flush()`**: pushes bytes out of your program's buffer into the **OS page cache** so other processes (like `tail -f app.log`) can read them immediately. Does *not* survive power loss!
- **`os.fsync(fd)`**: tells the hardware/OS "block until those cached pages are physically written to non-volatile disk." Search engine write-ahead logs call `fsync` carefully so acknowledged updates are never lost on a crash.

**Key terms**: **file descriptor**, **`flush()`**, **`fsync()`**, **durability**.

### 02.6 Hash index vs B-tree: picking the right lookup primitive

<svg viewBox="0 0 720 265" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="Hash index exact lookup vs B-tree sorted range scan">
  <rect width="720" height="265" rx="12" fill="#f8fafc"/>
  <rect x="20" y="20" width="330" height="225" rx="10" fill="#ffffff" stroke="#cbd5e1" stroke-width="1.5"/>
  <text x="185" y="46" text-anchor="middle" font-family="system-ui, sans-serif" font-size="14" font-weight="700" fill="#1d4ed8">Hash Index — O(1) Exact Key</text>
  <rect x="38" y="68" width="92" height="44" rx="6" fill="#eff6ff" stroke="#3b82f6" stroke-width="1.5"/>
  <text x="84" y="88" text-anchor="middle" font-family="ui-monospace, monospace" font-size="12" font-weight="700" fill="#1e3a8a">"laptop"</text>
  <text x="84" y="103" text-anchor="middle" font-family="system-ui, sans-serif" font-size="10.5" fill="#3b82f6">hash(key) = 2</text>
  <line x1="130" y1="90" x2="178" y2="128" stroke="#1d4ed8" stroke-width="2"/>
  <polygon points="175,122 184,132 171,130" fill="#1d4ed8"/>
  <rect x="186" y="64" width="144" height="28" rx="5" fill="#f1f5f9" stroke="#94a3b8"/>
  <text x="258" y="82" text-anchor="middle" font-family="ui-monospace, monospace" font-size="11.5" fill="#475569">Bucket 0: ["lamp"]</text>
  <rect x="186" y="98" width="144" height="28" rx="5" fill="#f1f5f9" stroke="#94a3b8"/>
  <text x="258" y="116" text-anchor="middle" font-family="ui-monospace, monospace" font-size="11.5" fill="#475569">Bucket 1: ["mug"]</text>
  <rect x="186" y="132" width="144" height="28" rx="5" fill="#dcfce7" stroke="#16a34a" stroke-width="2"/>
  <text x="258" y="150" text-anchor="middle" font-family="ui-monospace, monospace" font-size="11.5" font-weight="700" fill="#166534">Bucket 2: doc-042</text>
  <rect x="186" y="166" width="144" height="28" rx="5" fill="#f1f5f9" stroke="#94a3b8"/>
  <text x="258" y="184" text-anchor="middle" font-family="ui-monospace, monospace" font-size="11.5" fill="#475569">Bucket 3: ["bag"]</text>
  <text x="185" y="216" text-anchor="middle" font-family="system-ui, sans-serif" font-size="11.5" font-weight="600" fill="#0f172a">Great: index["laptop"] in 1 hop</text>
  <text x="185" y="233" text-anchor="middle" font-family="system-ui, sans-serif" font-size="11.5" fill="#dc2626">Fails: "price 50..80" (no order!)</text>
  <rect x="370" y="20" width="330" height="225" rx="10" fill="#ffffff" stroke="#cbd5e1" stroke-width="1.5"/>
  <text x="535" y="46" text-anchor="middle" font-family="system-ui, sans-serif" font-size="14" font-weight="700" fill="#c2410c">B-Tree — O(log n) Sorted Ranges</text>
  <rect x="445" y="64" width="180" height="32" rx="6" fill="#fff7ed" stroke="#f97316" stroke-width="1.5"/>
  <text x="535" y="84" text-anchor="middle" font-family="ui-monospace, monospace" font-size="12" font-weight="700" fill="#9a3412">Keys: 30 | 60 | 90</text>
  <line x1="480" y1="96" x2="430" y2="128" stroke="#64748b" stroke-width="1.5"/>
  <line x1="535" y1="96" x2="535" y2="128" stroke="#c2410c" stroke-width="2"/>
  <line x1="590" y1="96" x2="640" y2="128" stroke="#64748b" stroke-width="1.5"/>
  <rect x="386" y="130" width="88" height="42" rx="6" fill="#f1f5f9" stroke="#94a3b8"/>
  <text x="430" y="155" text-anchor="middle" font-family="ui-monospace, monospace" font-size="11.5" fill="#475569">10, 20, 25</text>
  <rect x="484" y="130" width="102" height="42" rx="6" fill="#dcfce7" stroke="#16a34a" stroke-width="2"/>
  <text x="535" y="149" text-anchor="middle" font-family="ui-monospace, monospace" font-size="11.5" font-weight="700" fill="#166534">50, 62, 78</text>
  <text x="535" y="164" text-anchor="middle" font-family="system-ui, sans-serif" font-size="10" fill="#166534">in range [50,80]</text>
  <rect x="596" y="130" width="88" height="42" rx="6" fill="#f1f5f9" stroke="#94a3b8"/>
  <text x="640" y="155" text-anchor="middle" font-family="ui-monospace, monospace" font-size="11.5" fill="#475569">92, 110</text>
  <line x1="474" y1="151" x2="484" y2="151" stroke="#16a34a" stroke-width="2"/>
  <line x1="586" y1="151" x2="596" y2="151" stroke="#16a34a" stroke-width="2"/>
  <text x="535" y="216" text-anchor="middle" font-family="system-ui, sans-serif" font-size="11.5" font-weight="600" fill="#0f172a">Great: range 50..80, prefix "lap*"</text>
  <text x="535" y="233" text-anchor="middle" font-family="system-ui, sans-serif" font-size="11.5" fill="#475569">Powers numeric filters in OpenSearch (S21)</text>
</svg>

Both structures map keys to values, but they preserve completely different properties:
- **Hash index** (like a Python `dict` or JS `Map`): hashes `"laptop"` directly to Bucket 2 in **O(1)** constant time. Because buckets have no sorted order, asking "all products priced between $50 and $80" forces you to scan *every* bucket.
- **B-tree**: stores keys **sorted** across linked leaf blocks. Walking down from root to leaf takes **O(log n)** steps, and then scanning `50 → 62 → 78` walks consecutive leaf entries and stops the moment a key passes `80`.

Inside a modern search engine like OpenSearch (**Session 21**), text terms use a sorted dictionary + **inverted index**, while prices, dates, and geo-numbers use B-trees/BKD-trees for fast range filters! **Key terms**: **hash index**, **B-tree**, **O(1) lookup**, **range query**.

## Worked example

Compare how CSV, JSON, and NDJSON represent the exact same two product records—and notice what happens to numeric types and repeated keys:

```python
import csv, io, json

products = [
    {"id": "p-01", "name": "Desk Lamp", "price": 29.50},
    {"id": "p-02", "name": "Cable, 3-pack", "price": 12.00},
]

# 1. Serialize to CSV (compact, quotes commas, loses float type)
csv_buf = io.StringIO()
writer = csv.DictWriter(csv_buf, fieldnames=["id", "name", "price"])
writer.writeheader()
writer.writerows(products)
csv_text = csv_buf.getvalue()

# 2. Serialize to NDJSON (one self-contained JSON line per record)
ndjson_text = "\n".join(json.dumps(row) for row in products)

print("--- CSV ---")
print(csv_text.strip())
print("--- NDJSON ---")
print(ndjson_text)
print("CSV bytes:", len(csv_text.encode("utf-8")), "| NDJSON bytes:", len(ndjson_text.encode("utf-8")))
```

Expected output:

```text
--- CSV ---
id,name,price
p-01,Desk Lamp,29.5
p-02,"Cable, 3-pack",12.0
--- NDJSON ---
{"id": "p-01", "name": "Desk Lamp", "price": 29.5}
{"id": "p-02", "name": "Cable, 3-pack", "price": 12.0}
CSV bytes: 57 | NDJSON bytes: 109
```

Notice how `"Cable, 3-pack"` automatically gained quotes in CSV so its internal comma would not split a column, while NDJSON nearly doubled the byte size by repeating `"id"`, `"name"`, and `"price"` on every line—the exact trade-off measured at 10,000-row scale in the chart above.

## How this connects to the workshop
In `workshop/WORKSHOP.md`, you inspect the exact format trade-offs across `records.csv`, `records.json`, `records.ndjson`, and binary records, and trace how buffered flushing controls when logs become visible to another process. Sessions 03 and 05 build directly on hash-map lookups (`term → postings`), while Session 21 sends real NDJSON payloads to OpenSearch's `_bulk` endpoint.

## Common pitfalls
- **Assuming `flush()` writes safely to SSD/disk**: `flush()` only pushes bytes from your app's RAM buffer into the OS kernel page cache; only `os.fsync()` requests physical persistence.
- **Opening binary files in text mode**: reading/writing raw bytes with text encoding corrupts headers or raises type errors; binary needs `"rb"` / `"wb"`.
- **Treating CSV fields as numbers automatically**: `"19.99"` > `"2.5"` compares as `"1" < "2"` lexicographically in string form—always cast `float(row["price"])` before numeric sorting or filtering.
- **Unmarshaling untrusted `pickle` payloads**: `pickle` is a bytecode machine that can run arbitrary functions during load—stick to JSON/NDJSON/MessagePack across network boundaries.
- **Using a hash index for range queries**: hashes scramble sort order; range filters like `price < 50` belong in sorted B-trees.

## Self-check quiz
1. Why was CSV smaller than NDJSON (1.17 MB vs 2.33 MB) on 10,000 identical profile records?
2. Why did `pickle` load 128 products ~3.7× faster than CSV?
3. Explain in one sentence the journey of bytes across `f.write()` → `f.flush()` → `os.fsync()`.
4. Why does OpenSearch's `_bulk` indexing API prefer **NDJSON** over standard pretty-printed **JSON**?
5. When should you pick a **B-tree** over a **hash index**?

<details>
<summary>Answers</summary>

1. CSV writes column names (`id,name,price`) once in the header row, whereas NDJSON repeats every JSON key on all 10,000 lines.
2. Binary formats avoid character-by-character text parsing (converting digit strings into floats/ints) and reconstruct objects directly from typed binary records.
3. `f.write()` places bytes in your program's user-space RAM buffer, `f.flush()` copies them into the OS kernel's page cache, and `os.fsync()` forces the OS to commit them to physical disk.
4. Standard JSON wraps everything in a single outer `[ ... ]` array, forcing the server to buffer or parse the whole payload; NDJSON lets the engine stream, parse, and index one line/document at a time.
5. Whenever queries ask for **ordering**, **prefixes** (`lap*`), or **ranges** (`price BETWEEN 50 AND 80`). Hash indexes only accelerate exact equality (`key == "laptop"`).
</details>

## Next
[→ Start the workshop](workshop/WORKSHOP.md) — inspect serialized formats and trace buffered I/O behavior.
