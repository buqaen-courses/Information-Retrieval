# Workshop 15 — Clustering & Classifying the Corpus (≈45 min)

Today you let the data speak for itself: first grouping the 204 corpus documents without looking at their labels, then training a classifier that predicts a document's topic from its words alone.

**What you will walk away with:** a k-means topic clusterer with silhouette evaluation across `k`, a top-terms inspector for each discovered cluster, and a Multinomial Naïve Bayes classifier evaluated on held-out documents.

## Setup
Use `datasets/corpus/doc-001.txt` .. `doc-204.txt` (6 underlying topics: python, search, cooking, football, space, health).

## The journey

### Stop 1 — Convert corpus to TF-IDF vectors (≈10 min)
Load all 204 text files sorted by filename and build a TF-IDF matrix:

```python
from pathlib import Path
from sklearn.feature_extraction.text import TfidfVectorizer

files = sorted(Path("../datasets/corpus").glob("doc-*.txt"))
texts = [f.read_text(encoding="utf-8") for f in files]
vectorizer = TfidfVectorizer(stop_words="english", max_features=2000)
X = vectorizer.fit_transform(texts)
print("Matrix shape:", X.shape)
```

**Checkpoint:** Prints `Matrix shape: (204, ...)` with zero empty documents.
*What you just learned: TF-IDF turns variable-length prose into a fixed-width geometric table ready for ML.*

### Stop 2 — Run k-means & pick `k` via silhouette score (≈15 min)
Loop `k` from `3` to `8`, fit `KMeans(n_clusters=k, random_state=42, n_init=10)`, and compute `silhouette_score(X, labels)`. At `k = 6`, print the top 5 highest-weight words of each centroid using `vectorizer.get_feature_names_out()`.

**Checkpoint:** Silhouette score peaks near `k = 6`, and each cluster's top 5 words clearly name one of the 6 corpus topics.
*What you just learned: even without labels, k-means + silhouette rediscovers the hidden topic structure.*

### Stop 3 — Train & evaluate Multinomial Naïve Bayes (≈15 min)
Load topic labels from `datasets/qrels.json` or filename/keyword rules, split 80/20 (`train_test_split(..., stratify=labels, random_state=42)`), fit `MultinomialNB(alpha=1.0)`, and print test accuracy plus a confusion matrix.

## Expected output
```text
k=4  silhouette=0.048
k=5  silhouette=0.061
k=6  silhouette=0.079   <-- peak matches 6 corpus topics
Cluster 0 top terms: python, venv, pip, install, requests
Cluster 1 top terms: bm25, index, inverted, postings, query
...
MultinomialNB test accuracy: 0.95+
```

## Stretch goals (optional)
- Run `AgglomerativeClustering(n_clusters=6)` on `X.toarray()` and compare its cluster purity against k-means.
- Compare classification accuracy using `all-MiniLM-L6-v2` embeddings + LogisticRegression vs. TF-IDF + MultinomialNB.

## Where this leads
In **Session 16 (Learning to Rank)**, you move from predicting *categories* to predicting *relevance ordering* using gradient-boosted trees.
