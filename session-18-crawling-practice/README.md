# Session 18 — Web Crawling in Practice
> Session 17 built the crawler's manners (`robots.txt`, delays, frontier). Today you actually turn HTML tags into clean structured records by parsing our 128-product Mock Shop across its paginated listing pages.

## What you'll learn
- The HTTP request/response cycle and status codes (`200`, `301`, `404`, `429`)
- How an HTML page forms a **DOM tree** and how **CSS selectors** pick out product fields
- How **pagination** links (`page-1.html` → `page-4.html`) let a scraper collect an entire catalog
- Anti-bot awareness: why sites deploy rate limits and why polite crawling avoids triggering them

## Concepts

### 18.1 The HTTP request lifecycle & status codes

```mermaid
sequenceDiagram
    participant C as Scraper (Client)
    participant S as Mock Shop Server
    C->>S: GET /mock_shop/products/page-1.html (User-Agent: IR-Course-Bot/1.0)
    S-->>C: 200 OK (Content-Type: text/html, Body: <html>...)
    C->>S: GET /mock_shop/products/page-99.html
    S-->>C: 404 Not Found (Stop paginating!)
    Note over C,S: On real servers, bursting too fast triggers 429 Too Many Requests
```

Every web scrape starts with an HTTP `GET` request. Before reading `response.text`, always inspect **`response.status_code`**:
- **`200 OK`**: Page arrived—safe to parse.
- **`301 / 302 Redirect`**: Resource moved (most HTTP libraries follow automatically).
- **`404 Not Found`**: Page does not exist—stop following that pagination chain.
- **`429 Too Many Requests`**: You are hitting the server too fast—back off and sleep longer!

Analogy: knocking on an office door—`200` means "come in," `404` means "wrong room," and `429` means "slow down, come back later." Key terms: **HTTP status code**, **GET request**, **response headers**, **backoff**.

### 18.2 Turning messy HTML into a DOM tree

```mermaid
flowchart TB
    Main["&lt;main&gt;"] --> Grid["&lt;div class='grid'&gt;"]
    Grid --> Card1["&lt;div class='card' data-product-id='p-001'&gt;"]
    Card1 --> Cat["&lt;span class='cat'&gt;electronics&lt;/span&gt;"]
    Card1 --> H3["&lt;h3&gt;&lt;a href='...'&gt;Durable lamp 1&lt;/a&gt;&lt;/h3&gt;"]
    Card1 --> Price["&lt;p class='price'&gt;$54.36&lt;/p&gt;"]
    Card1 --> Desc["&lt;p class='desc'&gt;A durable lamp...&lt;/p&gt;"]
```

To a human eye, a shop page is a grid of product cards. To a computer, it is one long string of `<div ...>` tags. An HTML parser like **BeautifulSoup** turns that raw text into a **Document Object Model (DOM) tree**—a parent-child hierarchy of elements.

Once you have the tree, you never slice HTML with fragile regexes (`text.split('$')`). Instead, you query the tree with **CSS selectors**:
- `.card` selects every element with `class="card"`.
- `.card .price` selects the `<p class="price">` element *inside* each `.card`.
- `card["data-product-id"]` reads the attribute directly.

Analogy: instead of searching a house by smashing walls with regex, CSS selectors walk straight down the hallway (`main` → `.grid` → `.card` → `.price`). Key terms: **DOM tree**, **BeautifulSoup**, **CSS selector**, **attribute**.

### 18.3 Pagination crawl flow across listing pages

```mermaid
flowchart LR
    P1["page-1.html<br/>(32 products)"] -->|"Next link"| P2["page-2.html<br/>(32 products)"]
    P2 -->|"Next link"| P3["page-3.html<br/>(32 products)"]
    P3 -->|"Next link"| P4["page-4.html<br/>(32 products)"]
    P4 -->|"No Next link"| Done["128 Products Extracted<br/>Save as NDJSON"]
```

Large catalogs never dump 10,000 items onto one page; they split them into **paginated listings** (`page-1.html`, `page-2.html`, ...). A clean scraper follows the `"Next →"` link inside `.pager a` until either no `"Next"` link exists or the URL was already seen.

Analogy: reading a 4-chapter catalog—at the bottom of each page, look for the "Next page" bookmark and stop when there isn't one. Key terms: **pagination**, **pager link**, **NDJSON**, **anti-bot awareness**.

## Worked example
Parse a real product card snippet from the Mock Shop using BeautifulSoup CSS selectors:

```python
from bs4 import BeautifulSoup

html = '''
<div class="card" data-product-id="p-001">
  <span class="cat">electronics</span>
  <h3><a href="product/p-001.html">Durable lamp 1</a></h3>
  <p class="price">$54.36</p>
  <p class="desc">A durable lamp for electronics lovers.</p>
</div>
'''
soup = BeautifulSoup(html, "html.parser")
card = soup.select_one(".card")
record = {
    "id": card["data-product-id"],
    "category": card.select_one(".cat").get_text(strip=True),
    "name": card.select_one("h3 a").get_text(strip=True),
    "price": float(card.select_one(".price").get_text(strip=True).lstrip("$")),
}
print(record)
```

Actual output:
```text
{'id': 'p-001', 'category': 'electronics', 'name': 'Durable lamp 1', 'price': 54.36}
```

## Environment
Scrape only the **bundled local Mock Shop** (`/mock_shop/` or `setup/mock_shop/`). Never target external websites without explicit permission.

## How this connects to the workshop
In the workshop you combine Session 17's polite delays with BeautifulSoup selectors to crawl all 4 listing pages of the Mock Shop (`128` products) and write them as clean **NDJSON** (one JSON object per line).

## Common pitfalls
- **Using regex to parse HTML**: Nested `<div>` tags break regex immediately. Always parse into a DOM tree with BeautifulSoup.
- **Leaving `"$"` inside `price`**: `"$54.36"` is a string, not a number—downstream range queries (`price < 50`) fail unless you strip currency symbols and cast to `float`.
- **Hardcoding `range(1, 5)` instead of reading `.pager`**: Real sites grow and shrink; follow the `"Next"` link dynamically and stop cleanly when absent.
- **Saving one giant JSON array mid-crawl**: Writing **NDJSON** line by line lets you stream progress and never lose data if the script stops halfway.

## Self-check quiz
1. Why are CSS selectors safer than regular expressions for extracting product cards?
<details><summary>Answer</summary>CSS selectors query the parsed HTML DOM hierarchy directly, ignoring whitespace shifts, attribute order changes, and nested tags that break regex.</details>

2. What HTTP status code tells your crawler to slow down immediately?
<details><summary>Answer</summary>HTTP <code>429 Too Many Requests</code>, indicating you exceeded the server's rate limit.</details>

3. How does a scraper know when to stop following pagination links?
<details><summary>Answer</summary>When no "Next" link exists in the pager element, when the next URL is already in the <code>seen</code> set, or when the server returns 404.</details>

4. Why convert `"$54.36"` to float `54.36` during scraping rather than later?
<details><summary>Answer</summary>Search engines like OpenSearch require numeric types (<code>float</code>) at index time to support <code>range</code> filters like <code>price &lt; 100</code>.</details>

5. What is NDJSON, and why do crawlers prefer it over a single JSON list?
<details><summary>Answer</summary>Newline-Delimited JSON writes one standalone JSON object per line, so you can append items incrementally and stream large files line-by-line without loading everything into RAM.</details>

## Next
[→ Start the workshop](workshop/WORKSHOP.md)
