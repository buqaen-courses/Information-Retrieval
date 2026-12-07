# Session 17 — Web Search Architecture & Crawling Theory
> So far your corpus sat waiting in a folder on disk. Real search engines have to go find documents across the web—politely, without crashing sites or indexing infinite loops. Today you learn how web crawlers work and how link structure inspired PageRank.

## What you'll learn
- The core components of a web crawler: **URL frontier**, **fetcher**, **parser**, and **seen-URL deduplicator**
- How `robots.txt` works and why **respectful crawling is non-negotiable ethics, not evasion**
- Rate limiting and politeness queues so you never overwhelm a server
- How **PageRank** turns hyperlinks between pages into an authority score

## Concepts

### 17.1 The crawler loop: frontier to parsed links

```mermaid
flowchart LR
    Seed["Seed URLs<br/>/index.html"] --> F["URL Frontier<br/>(Pending Queue)"]
    F --> Pol["Politeness & Robots Check<br/>Allowed? Delay elapsed?"]
    Pol -->|Wait / Fetch| Fetch["HTTP Fetcher<br/>GET page"]
    Fetch --> Parse["HTML Parser<br/>Extract text + links"]
    Parse --> Store["Save Document Text"]
    Parse --> Dedup{"Seen URLs Set<br/>Already visited?"}
    Dedup -->|No| F
    Dedup -->|Yes| Drop["Discard duplicate URL"]
```

A web crawler is simply a breadth-first graph walker with manners. It starts from a small list of **seed URLs** placed in a queue called the **URL frontier**. On each iteration, it pops one URL, downloads the HTML, saves the page text, extracts `<a href="...">` links, checks which links have never been seen before (**URL deduplication**), and pushes new links back onto the frontier.

Without a `seen` set, two pages linking to each other (`page-1 ↔ page-2`) would trap the crawler in an infinite loop forever.

Analogy: exploring a museum with a map and a highlighter—you keep a to-visit list of rooms (frontier) and cross off every room you already walked through (seen set) so you never loop endlessly. Key terms: **URL frontier**, **seed URL**, **deduplication**, **crawler loop**.

### 17.2 `robots.txt` & crawl ethics (not evasion)

```mermaid
flowchart TD
    U["Next URL: /admin/export"] --> R["Fetch & Parse /robots.txt once per host"]
    R --> Check{"Matches Disallow rule<br/>for our User-Agent?"}
    Check -->|Yes| Skip["SKIP immediately<br/>Log politely & move on"]
    Check -->|No| Wait{"Crawl-delay elapsed<br/>since last hit to host?"}
    Wait -->|No| Sleep["Sleep remaining ms"] --> Fetch["Send polite GET with<br/>honest User-Agent"]
    Wait -->|Yes| Fetch
```

Every well-behaved site publishes `/robots.txt` at its root telling automated crawlers which paths are welcome and which are off-limits (for example, `Disallow: /checkout/` or `Crawl-delay: 1`). Respecting `robots.txt` and throttling requests is **non-negotiable engineering ethics**:
- Flooding a small server with 500 requests per second knocks it offline for real users and gets your IP banned immediately.
- Pretending to be a browser or bypassing `robots.txt` violates site terms and teaches fragile habits.
- Always identify your crawler honestly in `User-Agent` (e.g., `IR-Course-Bot/1.0`) and enforce a per-host **rate limit** (e.g., `delay >= 0.2s` locally, `>= 1s` on real servers).

Analogy: knocking and reading the "Staff Only" sign on a store door—ignoring it does not make you clever, it gets you escorted out. Key terms: **`robots.txt`**, **politeness**, **rate limit**, **User-Agent**.

### 17.3 PageRank intuition: votes from important pages

<svg viewBox="0 0 680 195" width="100%" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="PageRank link authority illustration">
  <rect width="680" height="195" rx="10" fill="#F8FAFC" stroke="#E2E8F0"/>
  <circle cx="120" cy="55" r="24" fill="#FFFFFF" stroke="#94A3B8" stroke-width="2"/>
  <text x="120" y="59" text-anchor="middle" font-family="sans-serif" font-size="12" font-weight="700" fill="#334155">Page B</text>
  <circle cx="120" cy="140" r="24" fill="#FFFFFF" stroke="#94A3B8" stroke-width="2"/>
  <text x="120" y="144" text-anchor="middle" font-family="sans-serif" font-size="12" font-weight="700" fill="#334155">Page C</text>

  <line x1="145" y1="62" x2="292" y2="92" stroke="#0284C7" stroke-width="2.5"/>
  <polygon points="292,87 302,94 290,97" fill="#0284C7"/>
  <line x1="145" y1="133" x2="292" y2="104" stroke="#0284C7" stroke-width="2.5"/>
  <polygon points="292,99 302,102 290,109" fill="#0284C7"/>

  <circle cx="345" cy="98" r="38" fill="#E0F2FE" stroke="#0284C7" stroke-width="2.5"/>
  <text x="345" y="95" text-anchor="middle" font-family="sans-serif" font-size="13" font-weight="700" fill="#0369A1">Page A</text>
  <text x="345" y="112" text-anchor="middle" font-family="monospace" font-size="11" fill="#0C4A6E">PR = 0.42</text>

  <line x1="384" y1="98" x2="482" y2="98" stroke="#059669" stroke-width="2.5"/>
  <polygon points="482,93 492,98 482,103" fill="#059669"/>

  <circle cx="545" cy="98" r="34" fill="#ECFDF5" stroke="#059669" stroke-width="2"/>
  <text x="545" y="95" text-anchor="middle" font-family="sans-serif" font-size="13" font-weight="700" fill="#065F46">Page D</text>
  <text x="545" y="112" text-anchor="middle" font-family="monospace" font-size="11" fill="#047857">PR = 0.38</text>
  <text x="545" y="158" text-anchor="middle" font-family="sans-serif" font-size="11" fill="#475569">1 vote from A is worth more</text>
  <text x="545" y="173" text-anchor="middle" font-family="sans-serif" font-size="11" fill="#475569">than 10 votes from tiny pages</text>
</svg>

When a million web pages mention `"python"`, how did early search engines decide which pages are genuinely authoritative? **PageRank** models a "random surfer" clicking links at random (with an 85% chance of following an outgoing link, and a 15% damping chance of jumping to any random page).

Pages that receive links from many pages—especially from *other* high-PageRank pages—end up with a high steady-state probability. A link acts like a weighted citation: one recommendation from a respected textbook counts far more than fifty spam links from empty blogs.

Analogy: academic citations—being cited by a Nobel-winning paper boosts your authority more than being cited by ten unreviewed drafts. Key terms: **PageRank**, **random surfer**, **damping factor**, **authority**.

## Worked example
Parse a real `robots.txt` string using Python's built-in `urllib.robotparser` and check allowed paths:

```python
from urllib.robotparser import RobotFileParser

rp = RobotFileParser()
rp.parse([
    "User-agent: *",
    "Disallow: /private/",
    "Allow: /products/",
])
print("/products/page-1.html allowed?", rp.can_fetch("IR-Course-Bot", "/products/page-1.html"))
print("/private/secret.html allowed?", rp.can_fetch("IR-Course-Bot", "/private/secret.html"))
```

Actual expected output:
```text
/products/page-1.html allowed? True
/private/secret.html allowed? False
```

## Environment
All crawling in Sessions 17–19 targets the **local bundled mock shop** (`setup/mock_shop/`, also served at `/mock_shop/`). Never crawl live third-party websites from automated course scripts.

## How this connects to the workshop
In the workshop you build `polite_crawler.py`—implementing a `robots.txt` checker, per-host rate limiter, and deduplicated URL frontier—tested strictly against the local mock shop, plus a small PageRank calculation over a 4-node graph.

## Common pitfalls
- **Forgetting to normalize URLs before deduplicating**: `/index.html`, `/index.html#top`, and `/products/../index.html` all point to the same page; normalize with `urllib.parse.urljoin` and strip `#fragments`.
- **Crawling outside the allowed host/domain**: A single external link to Wikipedia will send your frontier wandering across the internet unless you enforce `urlparse(url).netloc == seed_netloc`.
- **Putting `time.sleep()` in the wrong place**: Sleep *only before an actual HTTP request* (after checking `robots.txt` and `seen`), not when skipping disallowed or already-visited URLs.
- **Dangling nodes in PageRank**: A page with zero outgoing links traps random surfers unless you redistribute its rank evenly across all nodes.

## Self-check quiz
1. What three structures work together in every basic web crawler?
<details><summary>Answer</summary>A URL frontier (queue of URLs to visit), a seen-URL set (deduplicator to avoid cycles), and a politeness/robots guard (enforcing `robots.txt` and per-host crawl delays).</details>

2. Why should you strip URL `#fragment` anchors before checking your `seen` set?
<details><summary>Answer</summary>Fragments like `#reviews` scroll inside the same HTML page—the server returns identical HTML, so keeping them treats one page as multiple separate URLs.</details>

3. What happens if a crawler ignores `Crawl-delay` and fires parallel loops at a small site?
<details><summary>Answer</summary>It exhausts the server's connections/CPU, degrades service for real visitors, and triggers rate-limit bans (HTTP 429/403).</details>

4. In PageRank, why does a single link from a major university site carry more weight than five links from brand-new sites?
<details><summary>Answer</summary>PageRank passes rank recursively: each page shares its own authority across its outgoing links, so high-authority pages pass larger votes.</details>

5. What is the role of the damping factor (`d = 0.85`) in PageRank?
<details><summary>Answer</summary>It models a random surfer who occasionally jumps to any random page (probability `1 - d = 0.15`), preventing rank sinks and guaranteeing convergence.</details>

## Next
[→ Start the workshop](workshop/WORKSHOP.md)
