"""Dominant palette (OpenCV K-means), color temperature and low-level image statistics."""

import threading

import cv2
import numpy as np

_KMEANS_LOCK = threading.Lock()  # cv2.setRNGSeed is global state; keep results deterministic


def _shrink(rgb: np.ndarray, max_side: int) -> np.ndarray:
    h, w = rgb.shape[:2]
    scale = max_side / float(max(h, w))
    if scale >= 1:
        return rgb
    return cv2.resize(rgb, (max(1, int(w * scale)), max(1, int(h * scale))), interpolation=cv2.INTER_AREA)


def extract_palette(rgb: np.ndarray, k: int = 5, max_side: int = 160, seed: int = 42) -> list:
    """Return up to k dominant colors as [{"hex": "#RRGGBB", "ratio": 0..1}], largest first."""
    pixels = _shrink(rgb, max_side).reshape(-1, 3)
    k_eff = int(min(k, len(np.unique(pixels, axis=0))))
    data = pixels.astype(np.float32)
    criteria = (cv2.TERM_CRITERIA_EPS + cv2.TERM_CRITERIA_MAX_ITER, 25, 0.5)
    with _KMEANS_LOCK:
        cv2.setRNGSeed(seed)
        _, labels, centers = cv2.kmeans(data, k_eff, None, criteria, 3, cv2.KMEANS_PP_CENTERS)
    counts = np.bincount(labels.ravel(), minlength=k_eff)
    palette = []
    for idx in np.argsort(-counts):
        if counts[idx] == 0:
            continue
        r, g, b = (int(v) for v in np.clip(np.rint(centers[idx]), 0, 255))
        palette.append({"hex": f"#{r:02X}{g:02X}{b:02X}", "ratio": round(float(counts[idx]) / len(pixels), 4)})
    return palette


def hex_to_rgb(value: str):
    value = (value or "").strip().lstrip("#")
    if len(value) == 3:
        value = "".join(c * 2 for c in value)
    if len(value) != 6:
        return None
    try:
        return tuple(int(value[i:i + 2], 16) for i in (0, 2, 4))
    except ValueError:
        return None


def color_temperature(palette: list) -> dict:
    """Warmth in [-1, 1] from the palette's weighted (R - B); label warm / neutral / cool."""
    total = 0.0
    acc = 0.0
    for item in palette:
        rgb = hex_to_rgb(item["hex"])
        if rgb is None:
            continue
        weight = float(item.get("ratio", 0)) or 0.0
        acc += weight * (rgb[0] - rgb[2]) / 255.0
        total += weight
    score = acc / total if total else 0.0
    label = "warm" if score > 0.12 else "cool" if score < -0.12 else "neutral"
    return {"label": label, "score": round(score, 3)}


def image_stats(rgb: np.ndarray, max_side: int = 256) -> dict:
    """Brightness, saturation, contrast, edge density, and warm / sky / green pixel fractions."""
    small = _shrink(rgb, max_side)
    hsv = cv2.cvtColor(small, cv2.COLOR_RGB2HSV)
    hue, sat, val = hsv[..., 0], hsv[..., 1], hsv[..., 2]
    gray = cv2.cvtColor(small, cv2.COLOR_RGB2GRAY)
    edges = cv2.Canny(gray, 100, 200)
    top = slice(0, max(1, int(0.4 * small.shape[0])))
    warm = (hue >= 5) & (hue <= 30) & (sat >= 80) & (val >= 100)
    sky = (hue >= 90) & (hue <= 130) & (sat >= 40) & (val >= 140)
    green = (hue >= 35) & (hue <= 85) & (sat >= 50) & (val >= 40)
    return {
        "brightness": float(val.mean()) / 255.0,
        "saturation": float(sat.mean()) / 255.0,
        "contrast": float(gray.std()) / 255.0,
        "edge_density": float((edges > 0).mean()),
        "warm_fraction": float(warm.mean()),
        "sky_fraction": float(sky[top].mean()),
        "green_fraction": float(green.mean()),
    }
