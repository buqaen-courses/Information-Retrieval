# Workshop 19 — Resilient Shop Crawl & Validation (≈45 min)

Today you turn your Session 18 prototype into a dependable data pipeline: adding retry backoff, incremental caching, strict schema validation, and a clean fallback path to `datasets/fallback_products.json`.

**What you will walk away with:** a validated `products.json` containing all 128 clean products, ready for deduplication (Session 20) and OpenSearch indexing (Session 21–23).

## Setup
Use your Session 18 scraper logic against `http://localhost:3000/mock_shop/products/page-1.html`, with `datasets/fallback_products.json` as your verified reference schema.

## The journey

### Stop 1 — Add `fetch_with_retry()` + local cache (≈15 min)
Wrap HTTP fetches in a helper that retries up to 3 times on timeouts or `5xx/429` responses using `sleep(0.5 * (2 ** attempt))`, and caches fetched HTML by URL hash so a second run finishes near-instantly.

**Checkpoint:** Running the crawler twice reports `0 network fetches (4 cache hits)` on the second run.
*What you just learned: caching and backoff make crawlers restart-safe and gentle on servers.*

### Stop 2 — Enforce schema validation & duplicate ID checks (≈15 min)
Validate every scraped product:
- `id`, `name`, `category`, `description` are non-empty strings
- `price` is a `float > 0`
- No duplicate `id` values

If total valid items `< 100` (e.g., server unavailable), load `datasets/fallback_products.json` and log a clear notice.

**Checkpoint:** Validation reports `128 valid, 0 invalid, 0 duplicate IDs`.
*What you just learned: validating before writing guarantees downstream indexes never choke on bad types.*

### Stop 3 — Export `products.json` & inspect summary stats (≈10 min)
Write formatted `products.json` and print counts per category (`electronics`, `books`, `kitchen`, `sports`) plus min/max price.

## Expected output
```text
Crawl complete: 4 pages fetched, 128 raw cards
Validation: 128 valid, 0 rejected
Category breakdown:
  books        : 32
  electronics  : 32
  kitchen      : 32
  sports       : 32
Price range: $10.50 – $498.90
Wrote products.json (128 items)
```

## Stretch goals (optional)
- Deliberately inject one broken product card (negative price or missing title) in a unit test and verify your validator quarantines it without crashing.

## Where this leads
Look closely at the descriptions inside `products.json`—you are about to discover in **Session 20** that several products are near-duplicates of one another!
