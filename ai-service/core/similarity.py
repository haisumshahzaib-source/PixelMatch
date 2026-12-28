"""Feature similarity: tag Jaccard/cosine blended with CIELAB palette matching."""

import math

import cv2
import numpy as np

from .colors import hex_to_rgb

TAG_WEIGHT = 0.7
COLOR_WEIGHT = 0.3
COLOR_TAU = 25.0  # CIE76 delta-E at which a palette match decays to ~37%
TOP_K_IMAGES = 3


def _norm(tag: str) -> str:
    return tag.strip().casefold()


def tag_weights(features: dict) -> dict:
    """{normalized tag: weight}, using tagScores when present, else 1.0 per tag."""
    scores = features.get("tagScores") or {}
    lowered = {_norm(k): float(v) for k, v in scores.items()}
    weights = {}
    for tag in features.get("tags") or []:
        key = _norm(tag)
        if key:
            weights[key] = lowered.get(key, 1.0) or 1.0
    return weights


def jaccard(a: set, b: set) -> float:
    union = a | b
    return len(a & b) / len(union) if union else 0.0


def cosine(a: dict, b: dict) -> float:
    dot = sum(w * b.get(t, 0.0) for t, w in a.items())
    na = math.sqrt(sum(w * w for w in a.values()))
    nb = math.sqrt(sum(w * w for w in b.values()))
    return dot / (na * nb) if na and nb else 0.0


def tag_similarity(a: dict, b: dict) -> float:
    return 0.5 * jaccard(set(a), set(b)) + 0.5 * cosine(a, b)


def normalize_palette(items) -> list:
    """Accept [{"hex","ratio"}] or ["#RRGGBB"]; return [(rgb, weight)] with weights summing to 1."""
    parsed = []
    for item in items or []:
        if isinstance(item, str):
            rgb, weight = hex_to_rgb(item), 1.0
        else:
            rgb, weight = hex_to_rgb(item.get("hex", "")), float(item.get("ratio") or 0.0)
        if rgb is not None:
            parsed.append((rgb, weight))
    if not parsed:
        return []
    total = sum(w for _, w in parsed)
    if total <= 0:
        return [(rgb, 1.0 / len(parsed)) for rgb, _ in parsed]
    return [(rgb, w / total) for rgb, w in parsed]


def _to_lab(palette: list) -> np.ndarray:
    arr = np.array([rgb for rgb, _ in palette], dtype=np.float32).reshape(1, -1, 3) / 255.0
    return cv2.cvtColor(arr, cv2.COLOR_RGB2Lab).reshape(-1, 3)


def palette_similarity(a_items, b_items):
    """Symmetric weighted nearest-colour match in CIELAB, 0..1. None if either palette is empty."""
    a, b = normalize_palette(a_items), normalize_palette(b_items)
    if not a or not b:
        return None
    la, lb = _to_lab(a), _to_lab(b)
    dist = np.linalg.norm(la[:, None, :] - lb[None, :, :], axis=2)
    wa = np.array([w for _, w in a])
    wb = np.array([w for _, w in b])
    a_to_b = float((wa * np.exp(-dist.min(axis=1) / COLOR_TAU)).sum())
    b_to_a = float((wb * np.exp(-dist.min(axis=0) / COLOR_TAU)).sum())
    return 0.5 * (a_to_b + b_to_a)


def image_similarity(query: dict, candidate: dict) -> float:
    """0..1 similarity between two feature dicts ({tags, tagScores, dominantColors})."""
    qw, cw = tag_weights(query), tag_weights(candidate)
    terms = []
    if qw:
        terms.append((TAG_WEIGHT, tag_similarity(qw, cw)))
    color = palette_similarity(query.get("dominantColors"), candidate.get("dominantColors"))
    if color is not None:
        terms.append((COLOR_WEIGHT, color))
    total_weight = sum(w for w, _ in terms)
    if not total_weight:
        return 0.0
    return sum(w * v for w, v in terms) / total_weight


def rank_candidates(query: dict, candidates: list, limit: int = 10, min_score: float = 0.0) -> list:
    """candidates: [{"id", "images": [feature dicts with optional "url"]}] -> ranked results.

    A photographer's score blends their single best image with the mean of their top
    images (0.6 / 0.4), so one standout shot counts but consistency is rewarded.
    """
    q_tags = tag_weights(query)
    q_original = {_norm(t): t for t in query.get("tags") or []}
    results = []
    for cand in candidates:
        scored = [(image_similarity(query, img), img) for img in cand.get("images") or []]
        if not scored:
            continue
        scored.sort(key=lambda p: p[0], reverse=True)
        top = scored[:TOP_K_IMAGES]
        combined = 0.6 * top[0][0] + 0.4 * (sum(s for s, _ in top) / len(top))
        percent = round(100.0 * combined, 1)
        if percent < min_score:
            continue
        seen = set()
        for _, img in top:
            seen |= set(tag_weights(img))
        matched = [q_original[t] for t in sorted(q_tags, key=lambda t: -q_tags[t]) if t in seen]
        results.append({
            "photographerId": cand["id"],
            "score": percent,
            "matchedTags": matched,
            "bestImageUrl": top[0][1].get("url"),
            "imagesCompared": len(scored),
        })
    results.sort(key=lambda r: (-r["score"], str(r["photographerId"])))
    return results[:limit]
