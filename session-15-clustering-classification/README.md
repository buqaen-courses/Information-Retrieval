# Session 15 — Classification & Clustering
> So far every query came from a human typing in a search box. Today you teach the engine to organize the collection on its own—grouping unlabeled documents into topics (clustering) and routing new documents into known categories (classification).

## What you'll learn
- How text becomes numerical features (TF-IDF vectors) for classic machine learning
- Unsupervised clustering with **k-means** and **hierarchical clustering**
- How to check cluster quality using the **silhouette score**
- Supervised text classification with **Multinomial Naïve Bayes**

## Concepts

### 15.1 Unsupervised vs. supervised: organizing a library

```mermaid
flowchart LR
    subgraph C ["Clustering (Unsupervised — No Labels)"]
        direction TB
        D1["204 unlabeled docs"] --> K["k-means finds 6 natural groups"]
        K --> G["Group A, Group B, ...<br/>(you name them afterward)"]
    end
    subgraph CL ["Classification (Supervised — Known Labels)"]
        direction TB
        D2["Labeled docs<br/>(sports, books, tech...)"] --> NB["Naïve Bayes learns word odds"]
        NB --> P["Predicts label for new doc"]
    end
```

When 10,000 new documents arrive, you often want structure before anyone searches. There are two different tasks:
- **Clustering** is **unsupervised**: you have zero labels. You tell the algorithm "find `k = 6` natural piles," and it groups documents whose TF-IDF vectors point in similar directions.
- **Classification** is **supervised**: you already have labeled examples (like `electronics`, `kitchen`, `sports`, `books`), train a model on word probabilities, and automatically tag every incoming product.

Analogy: clustering is sorting a box of mixed buttons by color without knowing their names; classification is sorting mail into labeled cubbies (`Bills`, `Personal`, `Ads`). Key terms: **unsupervised**, **supervised**, **clustering**, **classification**.

### 15.2 K-means clustering & silhouette score

<svg viewBox="0 0 680 210" width="100%" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="K-means cluster centroids illustration">
  <rect width="680" height="210" rx="10" fill="#F8FAFC" stroke="#E2E8F0"/>
  <text x="170" y="28" text-anchor="middle" font-family="sans-serif" font-size="13" font-weight="700" fill="#0F172A">Step 1: Random Centroids</text>
  <rect x="25" y="42" width="290" height="145" rx="8" fill="#FFFFFF" stroke="#CBD5E1"/>
  <circle cx="75" cy="85" r="5" fill="#94A3B8"/><circle cx="95" cy="70" r="5" fill="#94A3B8"/><circle cx="85" cy="105" r="5" fill="#94A3B8"/>
  <circle cx="240" cy="145" r="5" fill="#94A3B8"/><circle cx="260" cy="130" r="5" fill="#94A3B8"/><circle cx="255" cy="160" r="5" fill="#94A3B8"/>
  <polygon points="150,70 156,82 144,82" fill="#0284C7"/>
  <polygon points="180,145 186,157 174,157" fill="#D97706"/>
  <text x="170" y="176" text-anchor="middle" font-family="sans-serif" font-size="11" fill="#64748B">Points wait to be assigned</text>

  <line x1="322" y1="115" x2="352" y2="115" stroke="#0F172A" stroke-width="2"/>
  <polygon points="352,110 362,115 352,120" fill="#0F172A"/>

  <text x="510" y="28" text-anchor="middle" font-family="sans-serif" font-size="13" font-weight="700" fill="#0F172A">Step 2: Assign &amp; Recenter</text>
  <rect x="365" y="42" width="290" height="145" rx="8" fill="#FFFFFF" stroke="#CBD5E1"/>
  <circle cx="435" cy="95" r="38" fill="#E0F2FE" fill-opacity="0.55" stroke="#0284C7" stroke-dasharray="4 3"/>
  <circle cx="420" cy="85" r="5" fill="#0284C7"/><circle cx="440" cy="70" r="5" fill="#0284C7"/><circle cx="430" cy="105" r="5" fill="#0284C7"/>
  <polygon points="430,82 436,94 424,94" fill="#0369A1"/>
  <circle cx="590" cy="145" r="38" fill="#FEF3C7" fill-opacity="0.55" stroke="#D97706" stroke-dasharray="4 3"/>
  <circle cx="575" cy="145" r="5" fill="#D97706"/><circle cx="595" cy="130" r="5" fill="#D97706"/><circle cx="590" cy="160" r="5" fill="#D97706"/>
  <polygon points="587,140 593,152 581,152" fill="#B45309"/>
  <text x="510" y="176" text-anchor="middle" font-family="sans-serif" font-size="11" fill="#059669">Tight clusters → higher silhouette</text>
</svg>

**K-means** repeats two simple moves until nothing changes:
1. **Assign** every document to its nearest cluster center (**centroid**).
2. **Update** each centroid to be the average vector of all documents assigned to it.

How do you pick `k` if you do not know how many topics exist? You measure the **silhouette score** (from `-1` to `+1`), which compares how close a document is to its own cluster versus the nearest neighboring cluster. Higher silhouette means cleaner, well-separated clusters.

Analogy: placing `k` coffee shops in a city—each resident walks to the nearest shop, then each shop moves to the center of its customers' homes until locations stabilize. Key terms: **k-means**, **centroid**, **convergence**, **silhouette score**.

### 15.3 Hierarchical clustering: a tree of topics

```mermaid
flowchart TB
    Root["All 204 Documents"] --> L1["Tech & Web"]
    Root --> L2["Daily Life & Sports"]
    L1 --> L1a["Python & Venv"]
    L1 --> L1b["Search & Indexing"]
    L2 --> L2a["Football & Fitness"]
    L2 --> L2b["Cooking & Coffee"]
```

Unlike k-means, **agglomerative hierarchical clustering** does not require choosing `k` upfront. It starts with every document as its own tiny cluster and repeatedly merges the two closest clusters until everything joins into one tree (**dendrogram**). You can then slice the tree at any height: slice high for 2 broad themes, or slice low for 12 specific subtopics.

Analogy: a biological family tree—individual species merge into genera, families, and kingdoms, and you choose how zoomed-in to read it. Key terms: **hierarchical clustering**, **dendrogram**, **agglomerative**, **linkage**.

### 15.4 Multinomial Naïve Bayes for text classification

```mermaid
flowchart LR
    T["New Text:<br/>'stainless kettle boils fast'"] --> Tok["Tokenize & Count Words"]
    Tok --> P1["P(kitchen) × P(kettle|kitchen) × P(boils|kitchen) = 0.041"]
    Tok --> P2["P(sports) × P(kettle|sports) × P(boils|sports) = 0.0002"]
    P1 --> Win["Winner: kitchen"]
    P2 --> Win
```

**Multinomial Naïve Bayes** predicts a document's category by multiplying the category's prior probability by the probability of seeing each word inside that category (using **Laplace smoothing** `+1` so an unseen word never multiplies the score by zero). It is called "naïve" because it pretends words appear independently—yet for text routing, spam filtering, and search-intent classification, it is astonishingly fast and accurate.

Analogy: guessing which drawer a recipe card fell out of—seeing `"oven"`, `"flour"`, and `"sugar"` multiplies the odds heavily toward `Baking` and away from `Tax Receipts`. Key terms: **Naïve Bayes**, **prior**, **likelihood**, **Laplace smoothing**.

## Worked example
Train a 3-line Multinomial Naïve Bayes classifier on mini product titles and predict an unseen item:

```python
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.naive_bayes import MultinomialNB

texts = ["wireless kettle kitchen", "stainless coffee mug", "running shoes marathon", "tennis racket court"]
labels = ["kitchen", "kitchen", "sports", "sports"]

vec = TfidfVectorizer()
X = vec.fit_transform(texts)
clf = MultinomialNB().fit(X, labels)

print("Prediction:", clf.predict(vec.transform(["espresso kettle pot"]))[0])
```

Actual expected output:
```text
Prediction: kitchen
```

## Environment
Assumes the course environment (`scikit-learn`, `numpy`, `pandas`) is active per the main `README.md`, reading locally from `datasets/corpus/` and `datasets/fallback_products.json`.

## How this connects to the workshop
In the workshop you cluster the 204-document corpus using TF-IDF + k-means, inspect the top terms per cluster, check silhouette scores across `k = 3..8`, and evaluate a Multinomial Naïve Bayes classifier on held-out test documents.

## Common pitfalls
- **Forgetting `alpha > 0` smoothing in Naïve Bayes**: A single word in the test query that never appeared in training for a class gives `P(word|class) = 0`, wiping out the entire probability product.
- **Clustering raw unnormalized word counts**: Long documents have huge word counts and look "far" from short documents even on the exact same topic—always use TF-IDF (which L2-normalizes vectors).
- **Evaluating classification accuracy on the training set**: A model that memorizes training documents scores 100% on training data and fails on new text; always use `train_test_split`.
- **Treating arbitrary cluster IDs as fixed names**: Cluster `0` in one run might become Cluster `3` on another seed—always fix `random_state` and inspect top TF-IDF terms per centroid.

## Self-check quiz
1. What is the key difference between clustering and classification?
<details><summary>Answer</summary>Clustering is unsupervised (discovers groups without labels), while classification is supervised (learns from labeled examples to assign known categories to new inputs).</details>

2. Why does k-means require choosing `k` upfront, whereas hierarchical clustering does not?
<details><summary>Answer</summary>K-means places `k` centroids and iterates assignments to those fixed slots; hierarchical clustering builds a full merge tree (dendrogram) first, which you can cut at any desired number of clusters afterward.</details>

3. What does a silhouette score close to `+1` tell you?
<details><summary>Answer</summary>Documents sit tightly inside their own cluster and far away from neighboring clusters, indicating clean topic separation.</details>

4. Why is Naïve Bayes called "naïve", and why does it still work well for text?
<details><summary>Answer</summary>It assumes every word's probability is independent of every other word given the class. Even though real language violates that rule, the combined evidence across dozens of words usually picks the highest-scoring category accurately.</details>

5. Why do we pass TF-IDF vectors instead of raw integer word counts into k-means?
<details><summary>Answer</summary>TF-IDF down-weights common filler words and normalizes document length so Euclidean distance matches semantic topic closeness rather than document word count.</details>

## Next
[→ Start the workshop](workshop/WORKSHOP.md)
