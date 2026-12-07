# Session 19 — Crawling Online Shops: Full Workshop
> Scraping a static page once is easy. Real production crawls fail halfway through, hit flaky timeouts, encounter missing prices, and re-run every night. Today you harden your crawler into a resilient data pipeline—and learn why every pipeline keeps a verified fallback dataset.

## What you'll learn
- Real-world crawl hurdles: **JavaScript rendering**, **Terms of Service**, and **transient network errors**
- **Retries with exponential backoff** and **incremental crawling** (skipping unchanged pages)
- **Schema validation**: catching null fields, bad prices, and short catalogs before indexing
- Producing the verified `products.json` dataset (with `datasets/fallback_products.json` safety net)

## Concepts

### 19.1 Crawl → Clean → Validate pipeline

```mermaid
flowchart LR
    C["1. Fetch with Retries<br/>(backoff 0.5s, 1s, 2s)"] --> P["2. Parse HTML Cards"]
    P --> N["3. Normalize Types<br/>'$54.36' → 54.36 float"]
    N --> V{"4. Validate Schema<br/>id, name, price > 0, cat?"}
    V -->|Valid| Out["Clean products.json<br/>(>= 100 items)"]
    V -->|Invalid| Log["Quarantine / Log Warning"]
    C -->|Site Offline| FB["Load fallback_products.json<br/>(Downstream never breaks!)"]
```

Garbage in, garbage ranked. If a scraped product has `price = None` or `name = ""`, it will poison OpenSearch mappings in Session 21 and crash BM25/LTR feature math in Session 23.

A reliable ingestion pipeline separates **crawling** from **validation**: every scraped record must pass a strict schema check (`id` non-empty, `name` string, `price` positive float, `category` in known set, `description` non-empty) before joining the output dataset. And if the live crawl cannot reach enough pages, the pipeline acknowledges and falls back cleanly to `datasets/fallback_products.json`.

Analogy: restaurant food inspection—ingredients are checked at the receiving dock before entering the kitchen, and a backup supplier ensures dinner service never halts. Key terms: **schema validation**, **retry backoff**, **incremental crawl**, **fallback dataset**.

### 19.2 Retries, incremental caching, and JS-rendered sites

<svg viewBox="0 0 680 185" width="100%" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="Incremental crawl and retry backoff">
  <rect width="680" height="185" rx="10" fill="#F8FAFC" stroke="#E2E8F0"/>
  <rect x="24" y="26" width="295" height="132" rx="8" fill="#FFFFFF" stroke="#CBD5E1"/>
  <text x="171" y="50" text-anchor="middle" font-family="sans-serif" font-size="13" font-weight="700" fill="#0F172A">Exponential Backoff on 503 / Timeout</text>
  <rect x="44" y="72" width="48" height="26" rx="4" fill="#E0F2FE" stroke="#0284C7"/>
  <text x="68" y="89" text-anchor="middle" font-family="monospace" font-size="11" fill="#0369A1">Try 1</text>
  <text x="115" y="89" text-anchor="middle" font-family="sans-serif" font-size="11" fill="#64748B">0.5s →</text>
  <rect x="140" y="72" width="48" height="26" rx="4" fill="#FEF3C7" stroke="#D97706"/>
  <text x="164" y="89" text-anchor="middle" font-family="monospace" font-size="11" fill="#92400E">Try 2</text>
  <text x="211" y="89" text-anchor="middle" font-family="sans-serif" font-size="11" fill="#64748B">1.0s →</text>
  <rect x="236" y="72" width="58" height="26" rx="4" fill="#FEE2E2" stroke="#DC2626"/>
  <text x="265" y="89" text-anchor="middle" font-family="monospace" font-size="11" fill="#991B1B">Try 3 / Fail</text>
  <text x="171" y="132" text-anchor="middle" font-family="sans-serif" font-size="11.5" fill="#475569">Doubling delay prevents hammering</text>
  <text x="171" y="148" text-anchor="middle" font-family="sans-serif" font-size="11.5" fill="#475569">a recovering server.</text>

  <rect x="355" y="26" width="300" height="132" rx="8" fill="#FFFFFF" stroke="#CBD5E1"/>
  <text x="505" y="50" text-anchor="middle" font-family="sans-serif" font-size="13" font-weight="700" fill="#0F172A">Incremental Crawl Cache</text>
  <text x="375" y="82" font-family="monospace" font-size="11.5" fill="#0F172A">p-001  hash=a91c  → unchanged (SKIP)</text>
  <text x="375" y="106" font-family="monospace" font-size="11.5" fill="#059669">p-042  hash=7f02  → updated (RE-INDEX)</text>
  <text x="375" y="130" font-family="monospace" font-size="11.5" fill="#0284C7">p-129  hash=new   → new item (ADD)</text>
</svg>

Three realities separate classroom scraping from production crawling:
1. **Exponential backoff**: If a page returns `503` or times out, wait `0.5s`, then `1.0s`, then `2.0s`—up to `max_retries=3`—before giving up.
2. **Incremental crawls**: Store a content hash (or `ETag` / `Last-Modified` header) per URL. When re-crawling tomorrow, skip re-embedding and re-indexing the 95% of products that did not change!
3. **JS-rendered vs. static HTML**: Many modern SPAs return an empty `<div id="root"></div>` and load data via JSON APIs. Before reaching for heavy headless browsers, check if the site exposes a clean public JSON feed or RSS/sitemap—and always verify Terms of Service.

Analogy: checking your mailbox—you don't re-read yesterday's letters (incremental), and if the post office window is busy, you wait a few minutes before checking again (backoff). Key terms: **exponential backoff**, **content hash**, **incremental crawl**, **idempotency**.

## Worked example
Validate a product record against strict schema rules and reject broken rows cleanly:

```python
def validate_product(item):
    required = ("id", "name", "price", "category", "description")
    for key in required:
        if key not in item or item[key] in (None, ""):
            return False, f"missing {key}"
    if not isinstance(item["price"], (int, float)) or item["price"] <= 0:
        return False, "invalid price"
    return True, "ok"

print(validate_product({"id": "p-001", "name": "Lamp", "price": 54.36, "category": "electronics", "description": "Bright"}))
print(validate_product({"id": "p-002", "name": "Broken", "price": -5, "category": "electronics", "description": "Bad"}))
```

Actual output:
```text
(True, 'ok')
(False, 'invalid price')
```

## Environment
Crawl only the local Mock Shop; if the local server isn't running during downstream sessions, always fall back seamlessly to `datasets/fallback_products.json`.

## How this connects to the workshop
In the workshop you upgrade your Session 18 scraper with retry backoff, local HTML caching, and schema validation to produce a verified `products.json` (≥ 100 items)—the exact dataset consumed by Sessions 20, 21, 22, and 23.

## Common pitfalls
- **Silently dropping failed pages without counting**: Always track `failed_urls` and verify `len(valid_products) >= 100` before overwriting your good `products.json`.
- **Re-crawling unchanged pages on every run**: Saving raw responses to a local cache directory or checking SHA-256 content hashes saves time and respects servers.
- **Accepting `price = 0.0` or `"N/A"`**: Non-numeric strings or negative prices crash downstream numeric range filters.
- **Breaking downstream sessions if the shop server stops**: Always wire a `--use-fallback` or automatic fallback to `datasets/fallback_products.json`.

## Self-check quiz
1. Why use exponential backoff (`0.5s → 1.0s → 2.0s`) instead of retrying immediately in a tight loop?
<details><summary>Answer</summary>Immediate retries worsen server overload and fail for the same transient reason; exponential backoff gives the server time to recover.</details>

2. How does incremental crawling save both crawl time and embedding compute?
<details><summary>Answer</summary>By hashing each page or storing ETag/Last-Modified timestamps, you detect unchanged products and skip re-parsing and re-embedding them.</details>

3. What four checks belong in a product schema validator?
<details><summary>Answer</summary>Non-empty ID, non-empty title/description, valid positive numeric price, and valid category label (plus checking total count &gt;= 100).</details>

4. What should a crawler do when encountering a JavaScript-only page (`<div id="root"></div>`)?
<details><summary>Answer</summary>First check the site's ToS and look for an official JSON API or sitemap; only use headless rendering if permitted and strictly necessary.</details>

5. Why does the course ship `datasets/fallback_products.json`?
<details><summary>Answer</summary>So downstream sessions (Sessions 20–23) remain 100% deterministic and runnable even if a student's crawl script failed or the mock shop server is offline.</details>

## Next
[→ Start the workshop](workshop/WORKSHOP.md)
