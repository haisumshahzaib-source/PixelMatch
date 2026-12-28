"""Orchestrates palette, temperature, detection and tagging into the /analyze response."""

from .colors import color_temperature, extract_palette, image_stats
from .detector import FaceDetector, ObjectDetector
from .tagging import build_tags


def analyze_image(rgb, detector: ObjectDetector, face_detector: FaceDetector) -> dict:
    palette = extract_palette(rgb, k=5)
    temperature = color_temperature(palette)
    stats = image_stats(rgb)
    detections = detector.detect(rgb)
    faces = face_detector.detect(rgb)
    tagging = build_tags(stats, palette, temperature, detections, faces, detector.available)

    top_detections = sorted(detections, key=lambda d: -d.confidence)[:10]
    return {
        "dominantColors": palette,
        "colorTemperature": temperature,
        "tags": tagging["tags"],
        "tagScores": tagging["tagScores"],
        "sceneType": tagging["sceneType"],
        "confidence": tagging["confidence"],
        "detections": [{"label": d.label, "confidence": round(d.confidence, 2),
                        "areaRatio": round(d.area_ratio, 3)} for d in top_detections],
        "faces": faces["count"],
        "detectorAvailable": detector.available,
    }
