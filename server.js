import express from "express";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const HOST = process.env.HOST || "0.0.0.0";

const VERSION = {
  number: "2.13.0",
  distribution: "opensearch",
  build_type: "tar",
};

const K1 = 1.2;
const B = 0.75;

const STOPWORDS = new Set([
  "a", "an", "and", "are", "as", "at", "be", "but", "by", "for", "if",
  "in", "into", "is", "it", "no", "not", "of", "on", "or", "such", "that",
  "the", "their", "then", "there", "these", "they", "this", "to", "was",
  "will", "with",
]);

const TOKEN_RE = /[\p{L}\p{N}]+(?:['-][\p{L}\p{N}]+)*/gu;

export function analyze(text, analyzer = "standard") {
  const str = typeof text === "string" ? text : String(text ?? "");
  if (analyzer === "keyword" || analyzer === "whitespace") {
    return [str];
  }
  const matches = str.match(TOKEN_RE);
  return matches ? matches.map((m) => m.toLowerCase()) : [];
}

class Index {
  constructor(name, body = {}) {
    this.name = name;
    this.docs = new Map();
    const mprops = body?.mappings?.properties || {};
    this.textFields = [];
    this.keywordFields = [];
    this.vectorFields = [];

    for (const [field, props] of Object.entries(mprops)) {
      const type = props?.type || "text";
      if (type === "text") this.textFields.push(field);
      else if (type === "keyword") this.keywordFields.push(field);
      else if (type === "knn_vector") this.vectorFields.push(field);
    }
    this.analysis = body?.settings?.analysis || {};
  }

  fields() {
    return [...this.textFields, ...this.keywordFields, ...this.vectorFields];
  }

  isText(field) {
    return this.textFields.includes(field) || !this.fields().includes(field);
  }

  docLen(docId) {
    const doc = this.docs.get(docId) || {};
    let total = 0;
    for (const f of this.textFields) {
      total += analyze(String(doc[f] ?? "")).length;
    }
    if (total === 0) {
      total = Math.max(1, Object.keys(doc).length);
    }
    return total;
  }

  termFreq(docId, token) {
    const doc = this.docs.get(docId) || {};
    let n = 0;
    for (const f of this.textFields) {
      const toks = analyze(String(doc[f] ?? ""));
      for (const t of toks) {
        if (t === token) n += 1;
      }
    }
    if (n === 0) {
      for (const f of this.keywordFields) {
        if (String(doc[f] ?? "") === token) {
          n = 1;
          break;
        }
      }
    }
    return n;
  }
}

class SearchEngine {
  constructor() {
    this.indices = new Map();
  }

  createIndex(name, body = {}) {
    this.indices.set(name, new Index(name, body));
    return { acknowledged: true, shards_acknowledged: true, index: name };
  }

  deleteIndex(name) {
    if (!this.indices.delete(name)) {
      throw new IndexNotFoundError(name);
    }
    return { acknowledged: true };
  }

  requireIndex(name) {
    const idx = this.indices.get(name);
    if (!idx) {
      throw new IndexNotFoundError(name);
    }
    return idx;
  }

  indexDoc(name, docId, body = {}) {
    const idx = this.requireIndex(name);
    idx.docs.set(docId, body);
    return {
      _index: name,
      _id: docId,
      result: "created",
      _version: idx.docs.size,
      _shards: { total: 1, successful: 1, failed: 0 },
    };
  }

  deleteDoc(name, docId) {
    const idx = this.requireIndex(name);
    idx.docs.delete(docId);
    return { _index: name, _id: docId, result: "deleted" };
  }

  bulk(ops, defaultIndex = null) {
    const items = [];
    for (let i = 0; i < ops.length; i += 1) {
      const op = ops[i];
      if (!op || typeof op !== "object" || Object.keys(op).length === 0) continue;
      const [action, meta] = Object.entries(op)[0];
      if (!["index", "create", "update", "delete"].includes(action) || !meta) continue;
      const idxName = meta._index || defaultIndex;
      const docId = String(meta._id ?? i);

      if (action === "delete") {
        this.deleteDoc(idxName, docId);
        items.push({ delete: { _index: idxName, _id: docId, status: 200 } });
        continue;
      }

      let src = op.doc ?? op.doc_as_upsert;
      if (!src && i + 1 < ops.length) {
        const nextOp = ops[i + 1];
        const firstKey = nextOp && Object.keys(nextOp)[0];
        if (!["index", "create", "update", "delete"].includes(firstKey)) {
          src = nextOp;
          i += 1;
        }
      }
      if (action === "update" && src && typeof src === "object" && src.doc) {
        src = src.doc;
      }
      this.indexDoc(idxName, docId, src || {});
      items.push({ [action]: { _index: idxName, _id: docId, status: 200 } });
    }
    return { took: 1, errors: false, items };
  }

  count(name, query) {
    const docs = this._run(name, query, 1e9);
    return docs.length;
  }

  deleteByQuery(name, query) {
    const idx = this.requireIndex(name);
    const docs = this._run(name, query, 1e9);
    for (const [docId] of docs) {
      idx.docs.delete(docId);
    }
    return docs.length;
  }

  search(name, body = {}) {
    const idx = this.requireIndex(name);
    const query = body.query || { match_all: {} };
    const size = Number(body.size ?? 10);
    const from = Number(body.from ?? 0) || 0;
    const docs = this._run(name, query, size + from);

    const hits = docs.slice(from, from + size).map(([docId, score]) => ({
      _index: name,
      _id: docId,
      _score: Math.round(score * 1e6) / 1e6,
      _source: idx.docs.get(docId),
    }));

    const out = {
      took: 1,
      timed_out: false,
      _shards: { total: 1, successful: 1, skipped: 0, failed: 0 },
      hits: {
        total: { value: docs.length, relation: "eq" },
        max_score: hits.length ? Math.max(...hits.map((h) => h._score)) : null,
        hits,
      },
    };
    if (body.sort) {
      out.hits.sort = hits.map((h) => h._score);
    }
    return out;
  }

  _run(name, query, limit) {
    const idx = this.requireIndex(name);
    const results = this._eval(idx, query);
    return results.slice(0, limit);
  }

  _eval(idx, query) {
    if (!query || typeof query !== "object") return [];
    if ("bool" in query) return this._evalBool(idx, query.bool);
    if ("function_score" in query) {
      const inner = query.function_score.query || { match_all: {} };
      const scored = this._eval(idx, inner);
      let boost = 1.0;
      for (const fn of query.function_score.functions || []) {
        if ("weight" in fn) boost = Number(fn.weight);
      }
      return scored.map(([d, s]) => [d, s * boost]);
    }
    if ("match_all" in query) {
      return [...idx.docs.keys()].map((d) => [d, 1.0]);
    }
    if ("match" in query) return this._evalMatch(idx, query.match);
    if ("term" in query) return this._evalTerm(idx, query.term);
    if ("terms" in query) return this._evalTerms(idx, query.terms);
    if ("range" in query) return this._evalRange(idx, query.range);
    if ("knn" in query) return this._evalKnn(idx, query.knn);
    if ("ids" in query) {
      const wanted = new Set(query.ids?.values || []);
      return [...idx.docs.keys()].filter((d) => wanted.has(d)).map((d) => [d, 1.0]);
    }
    if ("exists" in query) {
      const field = query.exists?.field;
      const out = [];
      for (const [d, src] of idx.docs.entries()) {
        const val = src?.[field];
        if (val !== undefined && val !== null && val !== "" && !(Array.isArray(val) && val.length === 0)) {
          out.push([d, 1.0]);
        }
      }
      return out;
    }
    return [];
  }

  _evalBool(idx, clause = {}) {
    const must = (clause.must || []).map((c) => this._eval(idx, c));
    const should = (clause.should || []).map((c) => this._eval(idx, c));
    const mustNot = (clause.must_not || []).map((c) => this._eval(idx, c));
    const filt = (clause.filter || []).map((c) => this._eval(idx, c));

    let base = new Map();
    if (must.length > 0) {
      for (const [d, s] of must[0]) {
        base.set(d, s);
      }
      for (const extra of must.slice(1)) {
        const nextBase = new Map();
        for (const [d, s] of extra) {
          if (base.has(d)) {
            nextBase.set(d, base.get(d) + s);
          }
        }
        base = nextBase;
      }
    } else if (should.length > 0) {
      for (const group of should) {
        for (const [d, s] of group) {
          base.set(d, (base.get(d) || 0) + s);
        }
      }
    } else {
      for (const d of idx.docs.keys()) {
        base.set(d, 0.0);
      }
    }

    for (const group of mustNot) {
      for (const [d] of group) {
        base.delete(d);
      }
    }
    for (const group of filt) {
      const keep = new Set(group.map(([d]) => d));
      for (const d of [...base.keys()]) {
        if (!keep.has(d)) base.delete(d);
      }
    }

    return [...base.entries()].sort((a, b) => (b[1] - a[1]) || a[0].localeCompare(b[0]));
  }

  _evalMatch(idx, spec) {
    const field = Object.keys(spec)[0];
    if (!field) return [];
    const opts = spec[field];
    const text = typeof opts === "string" ? opts : (opts?.query ?? "");
    const operator = typeof opts === "string" ? "or" : (opts?.operator ?? "or");
    const tokens = [...new Set(analyze(text).filter((t) => !STOPWORDS.has(t)))];

    if (tokens.length === 0) {
      return [...idx.docs.keys()].map((d) => [d, 0.0]);
    }

    const nDocs = idx.docs.size;
    let totalLen = 0;
    for (const d of idx.docs.keys()) {
      totalLen += idx.docLen(d);
    }
    const avgLen = totalLen / Math.max(1, nDocs);

    const scores = new Map();
    const perDocHits = new Map();

    for (const tok of tokens) {
      let nTok = 0;
      for (const d of idx.docs.keys()) {
        if (idx.termFreq(d, tok) > 0) nTok += 1;
      }
      if (nTok === 0) continue;

      const idf = Math.log(1 + (nDocs - nTok + 0.5) / (nTok + 0.5));
      for (const docId of idx.docs.keys()) {
        const f = idx.termFreq(docId, tok);
        if (!f) continue;
        const norm = K1 * (1 - B + (B * idx.docLen(docId)) / avgLen);
        const add = idf * ((f * (K1 + 1)) / (f + norm));
        scores.set(docId, (scores.get(docId) || 0) + add);
        perDocHits.set(docId, (perDocHits.get(docId) || 0) + 1);
      }
    }

    let entries = [...scores.entries()];
    if (operator === "and" && tokens.length > 1) {
      entries = entries.filter(([d]) => perDocHits.get(d) === tokens.length);
    }
    return entries.sort((a, b) => (b[1] - a[1]) || a[0].localeCompare(b[0]));
  }

  _evalTerm(idx, spec) {
    const field = Object.keys(spec)[0];
    if (!field) return [];
    let value = spec[field];
    if (value && typeof value === "object") {
      value = value.value;
    }
    if (idx.isText(field) && idx.fields().includes(field)) {
      const toks = analyze(String(value ?? ""));
      value = toks.length ? toks[0] : String(value ?? "");
    }
    const out = [];
    for (const [d, src] of idx.docs.entries()) {
      if (String(src?.[field] ?? "") === String(value ?? "")) {
        out.push([d, 1.0]);
      }
    }
    return out;
  }

  _evalTerms(idx, spec) {
    const field = Object.keys(spec)[0];
    if (!field) return [];
    const wanted = new Set((spec[field] || []).map((v) => String(v)));
    const out = [];
    for (const [d, src] of idx.docs.entries()) {
      if (wanted.has(String(src?.[field] ?? ""))) {
        out.push([d, 1.0]);
      }
    }
    return out;
  }

  _evalRange(idx, spec) {
    const field = Object.keys(spec)[0];
    if (!field) return [];
    const bounds = spec[field] || {};
    const out = [];
    for (const [d, src] of idx.docs.entries()) {
      const raw = src?.[field];
      if (raw === undefined || raw === null) continue;
      const val = Number(raw);
      if (Number.isNaN(val)) continue;
      let ok = true;
      if ("gt" in bounds && !(val > Number(bounds.gt))) ok = false;
      if ("gte" in bounds && !(val >= Number(bounds.gte))) ok = false;
      if ("lt" in bounds && !(val < Number(bounds.lt))) ok = false;
      if ("lte" in bounds && !(val <= Number(bounds.lte))) ok = false;
      if (ok) out.push([d, 1.0]);
    }
    return out.sort((a, b) => a[0].localeCompare(b[0]));
  }

  _evalKnn(idx, spec) {
    const field = spec.field || idx.vectorFields[0] || null;
    const vec = spec.vector || spec.query_vector || [];
    const k = Number(spec.k ?? 10);
    const nq = Math.sqrt(vec.reduce((sum, v) => sum + v * v, 0)) || 1.0;

    const scored = [];
    for (const [d, src] of idx.docs.entries()) {
      const dv = src?.[field];
      if (!Array.isArray(dv) || dv.length === 0) continue;
      let dot = 0;
      let ndSq = 0;
      const len = Math.min(vec.length, dv.length);
      for (let i = 0; i < len; i += 1) {
        dot += vec[i] * dv[i];
      }
      for (let i = 0; i < dv.length; i += 1) {
        ndSq += dv[i] * dv[i];
      }
      const nd = Math.sqrt(ndSq) || 1.0;
      scored.push([d, dot / (nq * nd)]);
    }
    return scored
      .sort((a, b) => (b[1] - a[1]) || a[0].localeCompare(b[0]))
      .slice(0, k);
  }
}

class IndexNotFoundError extends Error {
  constructor(indexName) {
    super(`no such index [${indexName}]`);
    this.indexName = indexName;
  }
}

const engine = new SearchEngine();
const app = express();

app.use((req, res, next) => {
  res.setHeader("X-Elastic-Product", "Elasticsearch");
  res.setHeader("X-OpenSearch-Product", "OpenSearch");
  next();
});

app.use(express.text({ type: ["application/x-ndjson", "application/ndjson", "text/plain"], limit: "10mb" }));
app.use(express.json({ type: ["application/json", "application/*+json"], limit: "10mb" }));

function sendError(res, code, reason, extra = {}) {
  res.status(code).json({
    error: { root_cause: [{ type: reason, reason }], ...extra },
    status: code,
  });
}

function parseNdjson(raw) {
  if (typeof raw !== "string") {
    return raw && typeof raw === "object" ? [raw] : [];
  }
  const ops = [];
  for (const line of raw.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    ops.push(JSON.parse(trimmed));
  }
  return ops;
}

function queryFromParams(query) {
  const out = {};
  if (query.q) {
    const text = Array.isArray(query.q) ? query.q[0] : query.q;
    const df = query.df ? (Array.isArray(query.df) ? query.df[0] : query.df) : "_all";
    out.query = { match: { [df]: text } };
  }
  if (query.size) {
    out.size = Number(Array.isArray(query.size) ? query.size[0] : query.size);
  }
  return out;
}

// Serve static mock shop, datasets, intro deck, and offline vendor bundles
app.use((req, res, next) => {
  if (req.method === "GET" && (req.url === "/mock_shop" || req.url === "/setup/mock_shop")) {
    return res.redirect(301, `${req.url}/`);
  }
  return next();
});
app.use("/mock_shop", express.static(path.join(__dirname, "setup/mock_shop")));
app.use("/setup/mock_shop", express.static(path.join(__dirname, "setup/mock_shop")));
app.use("/datasets", express.static(path.join(__dirname, "datasets")));
app.get("/vendor/marked.min.js", (_req, res) => {
  res.sendFile(path.join(__dirname, "node_modules/marked/lib/marked.umd.js"));
});
app.get("/vendor/mermaid.min.js", (_req, res) => {
  res.sendFile(path.join(__dirname, "node_modules/mermaid/dist/mermaid.min.js"));
});
app.get(["/intro", "/Intro.html"], (_req, res) => {
  res.sendFile(path.join(__dirname, "Intro.html"));
});

const PART_MAP = [
  { min: 1, max: 4, part: "Part I · Foundations" },
  { min: 5, max: 10, part: "Part II · Lexical Retrieval" },
  { min: 11, max: 14, part: "Part III · Efficiency & Semantics" },
  { min: 15, max: 19, part: "Part IV · ML & Web Crawling" },
  { min: 20, max: 23, part: "Part V · Scale & Hybrid" },
  { min: 24, max: 25, part: "Part VI · Capstone" },
];

function listCourseSessions() {
  const entries = fs.readdirSync(__dirname, { withFileTypes: true });
  const sessions = [];
  for (const entry of entries) {
    if (!entry.isDirectory()) continue;
    const m = /^session-(\d{2})-(.+)$/.exec(entry.name);
    if (!m) continue;
    const num = Number(m[1]);
    const folder = entry.name;
    const readmePath = path.join(__dirname, folder, "README.md");
    const workshopPath = path.join(__dirname, folder, "workshop", "WORKSHOP.md");
    const imagesDir = path.join(__dirname, folder, "images");
    const hasReadme = fs.existsSync(readmePath) && fs.statSync(readmePath).size > 0;
    const hasWorkshop = fs.existsSync(workshopPath) && fs.statSync(workshopPath).size > 0;
    let title = m[2].replace(/-/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
    let hook = "";
    if (hasReadme) {
      const firstLines = fs.readFileSync(readmePath, "utf-8").split(/\r?\n/).slice(0, 8);
      const h1 = firstLines.find((l) => l.startsWith("# "));
      if (h1) {
        title = h1.replace(/^#\s+Session\s+\d+\s+[—-]\s+/i, "").replace(/^#\s+/, "").trim();
      }
      const quote = firstLines.find((l) => l.startsWith("> "));
      if (quote) hook = quote.replace(/^>\s*/, "").trim();
    }
    let imageCount = 0;
    if (fs.existsSync(imagesDir)) {
      imageCount = fs.readdirSync(imagesDir).filter((f) => f.endsWith(".png")).length;
    }
    const partInfo = PART_MAP.find((p) => num >= p.min && num <= p.max) || PART_MAP[0];
    sessions.push({
      id: m[1],
      num,
      folder,
      title,
      hook,
      part: partInfo.part,
      hasReadme,
      hasWorkshop,
      imageCount,
    });
  }
  return sessions.sort((a, b) => a.num - b.num);
}

app.get("/api/sessions", (_req, res) => {
  res.json({ sessions: listCourseSessions() });
});

app.get("/api/sessions/:id/doc", (req, res) => {
  const padded = String(req.params.id).padStart(2, "0");
  const kind = req.query.kind === "workshop" ? "workshop" : "readme";
  const sessions = listCourseSessions();
  const sess = sessions.find((s) => s.id === padded);
  if (!sess) {
    return res.status(404).json({ error: `Session ${padded} not found` });
  }
  const target = kind === "workshop"
    ? path.join(__dirname, sess.folder, "workshop", "WORKSHOP.md")
    : path.join(__dirname, sess.folder, "README.md");
  if (!fs.existsSync(target)) {
    return res.status(404).json({ error: `${kind} not available for session ${padded}` });
  }
  const markdown = fs.readFileSync(target, "utf-8");
  return res.json({
    id: sess.id,
    num: sess.num,
    folder: sess.folder,
    part: sess.part,
    title: sess.title,
    kind,
    hasReadme: sess.hasReadme,
    hasWorkshop: sess.hasWorkshop,
    markdown,
  });
});

// Root: serve Course Reader for browsers, OpenSearch version handshake for API clients
app.get("/", (req, res) => {
  const accept = req.headers.accept || "";
  const ua = (req.headers["user-agent"] || "").toLowerCase();
  const wantsJson =
    req.query.format === "json" ||
    ua.includes("opensearch") ||
    ua.includes("python") ||
    ua.includes("curl") ||
    (accept.includes("application/json") && !accept.includes("text/html"));

  if (!wantsJson) {
    return res.sendFile(path.join(__dirname, "public/index.html"));
  }
  return res.json({
    name: "ir-course",
    cluster_name: "ir-course",
    version: VERSION,
    tagline: "For searchers",
  });
});

app.get(["/_cluster/health", "/api/health"], (_req, res) => {
  let docs = 0;
  for (const idx of engine.indices.values()) {
    docs += idx.docs.size;
  }
  const nIdx = engine.indices.size;
  res.json({
    cluster_name: "ir-course",
    status: "green",
    timed_out: false,
    number_of_nodes: 1,
    number_of_data_nodes: 1,
    active_primary_shards: nIdx,
    active_shards: nIdx,
    relocating_shards: 0,
    initializing_shards: 0,
    unassigned_shards: 0,
    delayed_unassigned_shards: 0,
    number_of_pending_tasks: 0,
    number_of_in_flight_fetch: 0,
    task_max_waiting_in_queue_millis: 0,
    active_shards_percent_as_number: 100.0,
    _nodes: { total: 1, successful: 1, failed: 0 },
    _shards: { total: Math.max(1, nIdx), successful: Math.max(1, nIdx), skipped: 0, failed: 0 },
    _doc_count: docs,
  });
});

app.post(["/_bulk", "/:index/_bulk"], (req, res) => {
  try {
    const ops = parseNdjson(req.body);
    res.json(engine.bulk(ops, req.params.index || null));
  } catch (err) {
    if (err instanceof IndexNotFoundError) {
      return sendError(res, 404, "index_not_found_exception", { index: err.indexName });
    }
    return sendError(res, 400, "parse_exception", { reason: err.message });
  }
});

app.post("/:index/_analyze", (req, res) => {
  const { index } = req.params;
  const idx = engine.indices.get(index) || new Index(index);
  const body = req.body && typeof req.body === "object" ? req.body : {};
  let text = body.text ?? "";
  if (Array.isArray(text)) text = text.join(" ");
  const field = body.field || "";
  let analyzer = body.analyzer || "standard";
  if (field && idx.isText(field)) {
    analyzer = "standard";
  }
  const tokens = analyze(text, analyzer);
  if (body.explain) {
    return res.json({
      tokens: tokens.map((token, position) => ({
        token,
        start_offset: 0,
        end_offset: token.length,
        type: "<ALPHANUM>",
        position,
      })),
    });
  }
  return res.json({ tokens });
});

app.post("/:index/_refresh", (_req, res) => {
  res.json({ _shards: { total: 1, successful: 1, failed: 0 } });
});

app.post("/:index/_count", (req, res) => {
  try {
    const body = req.body && typeof req.body === "object" ? req.body : {};
    const count = engine.count(req.params.index, body.query || { match_all: {} });
    res.json({
      count,
      _shards: { total: 1, successful: 1, skipped: 0, failed: 0 },
    });
  } catch (err) {
    if (err instanceof IndexNotFoundError) {
      return sendError(res, 404, "index_not_found_exception", {
        index: req.params.index,
        "resource.id": req.params.index,
      });
    }
    return sendError(res, 400, "query_shard_exception", { reason: err.message });
  }
});

app.post("/:index/_delete_by_query", (req, res) => {
  try {
    const body = req.body && typeof req.body === "object" ? req.body : {};
    const deleted = engine.deleteByQuery(req.params.index, body.query || { match_all: {} });
    res.json({ deleted, took: 1, failures: [] });
  } catch (err) {
    if (err instanceof IndexNotFoundError) {
      return sendError(res, 404, "index_not_found_exception", {
        index: req.params.index,
        "resource.id": req.params.index,
      });
    }
    return sendError(res, 400, "query_shard_exception", { reason: err.message });
  }
});

app.route("/:index/_search")
  .get((req, res) => {
    try {
      res.json(engine.search(req.params.index, queryFromParams(req.query)));
    } catch (err) {
      if (err instanceof IndexNotFoundError) {
        return sendError(res, 404, "index_not_found_exception", {
          index: req.params.index,
          "resource.id": req.params.index,
        });
      }
      return sendError(res, 400, "query_shard_exception", { reason: err.message });
    }
  })
  .post((req, res) => {
    try {
      const body = req.body && typeof req.body === "object" ? req.body : {};
      res.json(engine.search(req.params.index, body));
    } catch (err) {
      if (err instanceof IndexNotFoundError) {
        return sendError(res, 404, "index_not_found_exception", {
          index: req.params.index,
          "resource.id": req.params.index,
        });
      }
      return sendError(res, 400, "query_shard_exception", { reason: err.message });
    }
  });

app.get("/:index/_mapping", (req, res) => {
  try {
    const idx = engine.requireIndex(req.params.index);
    const props = {};
    for (const f of idx.textFields) props[f] = { type: "text" };
    for (const f of idx.keywordFields) props[f] = { type: "keyword" };
    for (const f of idx.vectorFields) props[f] = { type: "knn_vector" };
    res.json({ [req.params.index]: { mappings: { properties: props } } });
  } catch (err) {
    if (err instanceof IndexNotFoundError) {
      return sendError(res, 404, "index_not_found_exception", {
        index: req.params.index,
        "resource.id": req.params.index,
      });
    }
    return sendError(res, 400, "bad_request", { reason: err.message });
  }
});

app.head("/:index", (req, res) => {
  const exists = engine.indices.has(req.params.index);
  res.status(exists ? 200 : 404).end();
});

app.put("/:index/_doc/:id", (req, res) => {
  try {
    const body = req.body && typeof req.body === "object" ? req.body : {};
    res.status(201).json(engine.indexDoc(req.params.index, req.params.id, body));
  } catch (err) {
    if (err instanceof IndexNotFoundError) {
      return sendError(res, 404, "index_not_found_exception", { index: req.params.index });
    }
    return sendError(res, 400, "parse_exception", { reason: err.message });
  }
});

app.post("/:index/_doc", (req, res) => {
  try {
    const body = req.body && typeof req.body === "object" ? { ...req.body } : {};
    const docId = String(body._id ?? body.id ?? "0");
    delete body._id;
    delete body.id;
    res.status(201).json(engine.indexDoc(req.params.index, docId, body));
  } catch (err) {
    if (err instanceof IndexNotFoundError) {
      return sendError(res, 404, "index_not_found_exception", { index: req.params.index });
    }
    return sendError(res, 400, "parse_exception", { reason: err.message });
  }
});

app.delete("/:index/_doc/:id", (req, res) => {
  try {
    res.json(engine.deleteDoc(req.params.index, req.params.id));
  } catch (err) {
    if (err instanceof IndexNotFoundError) {
      return sendError(res, 404, "index_not_found_exception", { index: req.params.index });
    }
    return sendError(res, 400, "bad_request", { reason: err.message });
  }
});

app.put("/:index", (req, res) => {
  const body = req.body && typeof req.body === "object" ? req.body : {};
  res.json(engine.createIndex(req.params.index, body));
});

app.delete("/:index", (req, res) => {
  try {
    res.json(engine.deleteIndex(req.params.index));
  } catch (err) {
    if (err instanceof IndexNotFoundError) {
      return sendError(res, 404, "index_not_found_exception", { index: req.params.index });
    }
    return sendError(res, 400, "bad_request", { reason: err.message });
  }
});

app.get("/:index", (req, res, next) => {
  if (engine.indices.has(req.params.index)) {
    return res.json(engine.search(req.params.index, queryFromParams(req.query)));
  }
  const candidate = path.join(__dirname, req.params.index);
  if (fs.existsSync(candidate)) {
    return next();
  }
  return sendError(res, 404, "index_not_found_exception", {
    index: req.params.index,
    "resource.id": req.params.index,
  });
});

// Serve remaining static course files (Intro.html, sessions, images, markdown)
app.use(express.static(__dirname, { index: false }));

app.listen(PORT, HOST, () => {
  console.log(`Modern Information Retrieval server listening on http://${HOST}:${PORT}`);
  console.log("  GET  /                 Course intro deck (or OpenSearch JSON handshake)");
  console.log("  GET  /mock_shop/       128-product static mock shop");
  console.log("  POST /<index>/_search  OpenSearch-compatible BM25 & kNN search");
});
