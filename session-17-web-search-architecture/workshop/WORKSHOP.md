# Workshop 17 — Polite Crawler Skeleton & PageRank (≈45 min)

Before scraping real HTML pages in Session 18, you build the traffic rules first: a crawler skeleton that checks `robots.txt`, never visits the same URL twice, stays inside its host boundary, and enforces a polite delay between requests.

**What you will walk away with:** a tested `polite_crawler.py` skeleton running against the local Mock Shop (`setup/mock_shop/robots.txt`) plus a 10-line iterative PageRank calculator.

## Setup
Serve the local Mock Shop (`setup/mock_shop/`) or inspect its `robots.txt` directly:
```text
User-agent: *
Allow: /
Sitemap: /sitemap.xml
```

## The journey

### Stop 1 — Build the `robots.txt` guard & URL normalizer (≈12 min)
Write `normalize_url(base_url, href)` using `urllib.parse.urljoin` and `urldefrag` so relative links like `products/page-1.html#top` resolve to clean absolute URLs without fragments, and filter out external hosts (`urlparse(u).netloc == host`).

**Checkpoint:** `normalize_url("http://localhost:3000/mock_shop/", "product/p-001.html#desc")` returns `"http://localhost:3000/mock_shop/product/p-001.html"`.
*What you just learned: normalizing and host-scoping URLs prevents infinite loops and accidental off-site crawling.*

### Stop 2 — Frontier queue + rate limiter (≈15 min)
Implement a `PoliteCrawler` class with:
- `frontier = deque([seed_url])`
- `seen = set()`
- `last_fetch_time` tracking so at least `delay_sec` elapses before each `requests.get(...)` call.
- A `max_pages` safety cap (e.g., `max_pages=10`) during testing.

**Checkpoint:** Crawling up to 10 pages logs timestamps spaced by `>= delay_sec` and never fetches the same URL twice.
*What you just learned: rate limiting and bounded frontiers keep crawlers predictable and respectful.*

### Stop 3 — Compute PageRank on a 4-page link graph (≈12 min)
Given a small directed graph `A -> [B, C]`, `B -> [C]`, `C -> [A]`, `D -> [C]`, run 20 iterations of `PR(u) = (1 - d)/N + d * sum(PR(v)/out_deg(v))` with `d = 0.85`.

## Expected output
```text
Polite crawl (max_pages=5, delay=0.1s):
  [0.00s] FETCH http://localhost:3000/mock_shop/index.html -> 200
  [0.10s] FETCH http://localhost:3000/mock_shop/products/page-1.html -> 200
  ...
PageRank after 20 iterations:
  C: 0.388  A: 0.367  B: 0.207  D: 0.038
```

## Stretch goals (optional)
- Track in-degree and out-degree across the first 20 pages of `mock_shop` and rank which product or category page has the highest PageRank.

## Where this leads
Your crawler skeleton enforces politeness and deduplication. In **Session 18**, you plug BeautifulSoup HTML parsing into this exact loop to extract structured product fields.
