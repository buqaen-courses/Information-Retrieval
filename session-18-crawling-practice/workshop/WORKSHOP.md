# Workshop 18 — Scraping the Mock Shop (≈45 min)

Today you point your polite crawler at the bundled **Mock Shop** (`/mock_shop/products/page-1.html`), follow all 4 listing pages, parse every product card with BeautifulSoup, and write the 128 products out to NDJSON.

**What you will walk away with:** a working `scrape_shop.py` script that extracts `id`, `name`, `price`, `category`, and `description` from all 4 paginated pages of the Mock Shop.

## Setup
Ensure the local server is serving the Mock Shop at `http://localhost:3000/mock_shop/` (or read `setup/mock_shop/` HTML files locally if offline).

Sample HTML inside each listing page (`products/page-1.html` .. `page-4.html`):
```html
<div class="card" data-product-id="p-001">
  <span class="cat">electronics</span>
  <h3><a href="../product/p-001.html">Durable lamp 1</a></h3>
  <p class="price">$54.36</p>
  <p class="desc">A durable lamp for electronics lovers.</p>
</div>
```

## The journey

### Stop 1 — Extract cards from `page-1.html` (≈12 min)
Fetch `http://localhost:3000/mock_shop/products/page-1.html` with a polite `User-Agent`, parse with BeautifulSoup, and extract a dict for every `.card`.

**Checkpoint:** Prints `Extracted 32 products from page-1.html` and shows `p-001` with numeric `price: 54.36`.
*What you just learned: CSS selectors map visual HTML cards cleanly to structured dictionaries.*

### Stop 2 — Follow `.pager` links across all 4 pages (≈15 min)
Look inside `.pager a` for the link whose text contains `"Next"`. Resolve its relative `href` via `urljoin(current_url, href)`, sleep politely (`0.1s` locally), and loop until there is no `"Next"` link.

**Checkpoint:** Visits `page-1.html` → `page-2.html` → `page-3.html` → `page-4.html`, collecting **128** unique `id`s total.
*What you just learned: dynamic pagination following handles catalogs of any length without hardcoding page counts.*

### Stop 3 — Write clean NDJSON output (≈12 min)
Write each product dict as one JSON line (`json.dumps(item) + "\n"`) to `products.ndjson`. Verify every line parses cleanly and has no missing fields.

## Expected output
```text
Fetching http://localhost:3000/mock_shop/products/page-1.html -> 32 cards
Fetching http://localhost:3000/mock_shop/products/page-2.html -> 32 cards
Fetching http://localhost:3000/mock_shop/products/page-3.html -> 32 cards
Fetching http://localhost:3000/mock_shop/products/page-4.html -> 32 cards
Saved 128 products to products.ndjson
```

## Stretch goals (optional)
- Also follow each card's detail link (`product/p-001.html`) to verify if the product detail page includes extra attributes (like SKU or stock status).

## Where this leads
In **Session 19**, you harden this scraper with retries, incremental caching, and schema validation—guaranteeing a clean ≥100-product dataset for deduplication and indexing.
