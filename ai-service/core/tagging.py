"""Rule-based scene / style tagging from detections, faces, palette and image statistics.

Scores are heuristic strengths in [0, 1], NOT calibrated probabilities. YOLOv8's COCO classes
have no wedding / landscape concepts, so those themes are inferred from co-occurring cues
(suits + cake + several people, sky + greenery + no people, ...). Swap in a fine-tuned
classifier later without changing the response shape.
"""

from collections import Counter

TAG_THRESHOLD = 0.4
MAX_TAGS = 8

THEME_TAGS = ("Portrait", "Group Photo", "Wedding", "Landscape", "Nature",
              "Wildlife", "Pets", "Street", "Commercial", "Food")

_PET = {"cat", "dog"}
_WILD = {"bird", "elephant", "bear", "zebra", "giraffe"}
_FARM = {"horse", "sheep", "cow"}
_STREET = {"car", "bus", "truck", "bicycle", "motorcycle", "traffic light", "stop sign",
           "fire hydrant", "parking meter", "bench"}
_PRODUCT = {"bottle", "cup", "bowl", "handbag", "backpack", "suitcase", "laptop", "cell phone",
            "book", "vase", "scissors", "clock", "umbrella", "keyboard", "mouse", "remote"}
_FOOD = {"banana", "apple", "sandwich", "orange", "broccoli", "carrot", "hot dog", "pizza",
         "donut", "cake"}
_OUTDOOR = _STREET | _WILD | _FARM | {"boat", "airplane", "train", "kite", "surfboard", "skis",
                                      "snowboard", "sports ball", "frisbee"}
_INDOOR = {"chair", "couch", "bed", "dining table", "tv", "laptop", "refrigerator", "oven",
           "microwave", "toaster", "sink", "toilet", "book", "clock", "vase", "keyboard",
           "mouse", "remote", "bowl", "cup"}
_WEDDING_CUES = {"tie": 0.5, "cake": 0.4, "wine glass": 0.3, "vase": 0.2, "umbrella": 0.15}


def _clip(x: float) -> float:
    return max(0.0, min(1.0, x))


def build_tags(stats: dict, palette: list, temperature: dict, detections: list, faces: dict,
               detector_available: bool = False) -> dict:
    """Return {"tags", "tagScores", "sceneType", "confidence"}.

    Haar-cascade faces are a weak signal (they fire on flowers, textures, ...). They are ignored
    when YOLO is running and, when they are the only evidence of people, their scores are capped.
    """
    sat, bright, contrast = stats["saturation"], stats["brightness"], stats["contrast"]
    sky, green = stats["sky_fraction"], stats["green_fraction"]
    warmth = temperature["score"]

    people = [d for d in detections if d.label == "person" and d.confidence >= 0.35]
    face_count = 0 if detector_available else faces.get("count", 0)
    face_ratio = 0.0 if detector_available else faces.get("largest_ratio", 0.0)
    n_people = max(len(people), face_count)
    largest_person = max((d.area_ratio for d in people), default=0.0)
    prominence = min(1.0, max(largest_person, 6.0 * face_ratio))
    face_only = not people  # evidence of people comes solely from the Haar cascade

    objects = Counter(d.label for d in detections if d.label != "person" and d.confidence >= 0.4)

    def count(group) -> int:
        return sum(objects[label] for label in group if label in objects)

    # ---- environment -------------------------------------------------------------------
    outdoor = _clip(2.0 * sky + 1.2 * green + 0.25 * count(_OUTDOOR))
    indoor = _clip(0.3 * count(_INDOOR) + (0.2 if sky < 0.02 and green < 0.1 and not count(_OUTDOOR) else 0.0))

    s = {}  # tag -> score

    # ---- themes ------------------------------------------------------------------------
    if 1 <= n_people <= 2 and prominence >= 0.12:
        s["Portrait"] = min(0.4 + 0.6 * min(1.0, prominence / 0.5), 0.55 if face_only else 1.0)
    if n_people >= 3:
        s["Group Photo"] = min(_clip(0.5 + 0.1 * (n_people - 3)), 0.6 if face_only else 1.0)
    cues = sum(w for label, w in _WEDDING_CUES.items() if objects.get(label))
    if cues:
        s["Wedding"] = min(0.9, cues + (0.1 if bright > 0.6 and sat < 0.35 else 0.0)) * (1.0 if n_people >= 2 else 0.5)
    if n_people <= 1 and prominence < 0.1:
        if outdoor >= 0.5 and (sky >= 0.1 or green >= 0.25):
            s["Landscape"] = _clip(0.3 + 1.5 * sky + 0.8 * green)
        if green >= 0.3:
            s["Nature"] = _clip(2.0 * green)
    if count(_PET):
        s["Pets"] = _clip(0.5 + 0.2 * count(_PET))
    if count(_WILD):
        s["Wildlife"] = _clip(0.5 + 0.2 * count(_WILD))
    if count(_PET | _WILD | _FARM):
        s["Animals"] = _clip(0.5 + 0.2 * count(_PET | _WILD | _FARM))
    if count(_STREET):
        s["Street"] = _clip(0.4 + 0.15 * count(_STREET))
    if n_people == 0 and count(_PRODUCT):
        s["Commercial"] = _clip(0.45 + 0.1 * count(_PRODUCT))
    if count(_FOOD):
        s["Food"] = _clip(0.5 + 0.1 * count(_FOOD))

    # ---- environment tag ---------------------------------------------------------------
    if outdoor >= TAG_THRESHOLD and outdoor >= indoor:
        s["Outdoor"] = outdoor
    elif indoor >= TAG_THRESHOLD:
        s["Indoor"] = indoor

    # ---- light / colour / style --------------------------------------------------------
    if sat <= 0.06:
        s["Black & White"] = 0.95
    else:
        if stats["warm_fraction"] >= 0.25 and sat >= 0.3 and warmth >= 0.15:
            gh = _clip(1.5 * stats["warm_fraction"] + 0.5 * warmth)
            s["Golden Hour"] = gh * (0.8 if indoor > outdoor else 1.0)
        if sat >= 0.44:
            s["Vibrant"] = _clip((sat - 0.3) / 0.4)
        elif sat <= 0.22:
            s["Muted"] = _clip((0.3 - sat) / 0.2)
        if warmth >= 0.15:
            s["Warm Tones"] = _clip(warmth / 0.4 + 0.2)
        elif warmth <= -0.15:
            s["Cool Tones"] = _clip(-warmth / 0.4 + 0.2)
    if bright <= 0.3:
        s["Moody"] = _clip((0.4 - bright) / 0.25)
    if bright >= 0.65 and contrast <= 0.22:
        s["Bright & Airy"] = _clip(0.5 + (bright - 0.65) * 2 + (0.22 - contrast))
    if contrast >= 0.28:
        s["High Contrast"] = _clip((contrast - 0.2) / 0.15)
    top_ratio = palette[0]["ratio"] if palette else 0.0
    simplicity = 0.6 * (1.0 - min(1.0, stats["edge_density"] / 0.12)) + 0.4 * min(1.0, top_ratio / 0.6)
    if simplicity >= 0.75 and sum(objects.values()) + n_people <= 2:
        s["Minimalist"] = _clip(simplicity)

    ranked = sorted(((tag, round(score, 2)) for tag, score in s.items() if score >= TAG_THRESHOLD),
                    key=lambda kv: (-kv[1], kv[0]))[:MAX_TAGS]
    tag_scores = dict(ranked)

    themes = {t: tag_scores[t] for t in THEME_TAGS if t in tag_scores}
    if themes:
        scene_type = max(themes, key=themes.get)
        confidence = themes[scene_type]
    elif "Outdoor" in tag_scores or "Indoor" in tag_scores:
        scene_type = "Outdoor" if "Outdoor" in tag_scores else "Indoor"
        confidence = tag_scores[scene_type]
    else:
        scene_type, confidence = "General", 0.0

    return {"tags": [t for t, _ in ranked], "tagScores": tag_scores,
            "sceneType": scene_type, "confidence": round(float(confidence), 2)}
