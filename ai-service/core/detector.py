"""Object detection (YOLOv8) and face detection (OpenCV Haar cascade).

Both degrade gracefully: if ultralytics / the weights are unavailable the service keeps
running and analysis falls back to colour + scene heuristics (see `detectorAvailable`).
"""

import logging
import threading
from dataclasses import dataclass
from typing import Optional

import cv2
import numpy as np

from . import config

log = logging.getLogger("pixelmatch.ai")


@dataclass
class Detection:
    label: str
    confidence: float
    area_ratio: float  # bounding-box area / image area


class ObjectDetector:
    def __init__(self) -> None:
        self._model = None
        self._error: Optional[str] = None
        self._lock = threading.Lock()  # one inference at a time per loaded model

    @property
    def available(self) -> bool:
        return self._model is not None

    def load(self) -> None:
        name = config.yolo_model()
        try:
            from ultralytics import YOLO  # imported lazily so the rest works without it

            self._model = YOLO(name)
            self._error = None
            log.info("YOLO model loaded: %s", name)
        except Exception as exc:  # noqa: BLE001 - any failure must not stop the service
            self._model = None
            self._error = f"{type(exc).__name__}: {exc}"[:200]
            log.warning("YOLO unavailable (%s). Running in colour/heuristic-only mode.", self._error)

    def status(self) -> dict:
        return {"available": self.available, "model": config.yolo_model(), "error": self._error}

    def detect(self, rgb: np.ndarray) -> list:
        if self._model is None:
            return []
        bgr = cv2.cvtColor(rgb, cv2.COLOR_RGB2BGR)  # ultralytics treats ndarrays as BGR
        h, w = rgb.shape[:2]
        try:
            with self._lock:
                result = self._model.predict(bgr, conf=config.yolo_confidence(), imgsz=640, verbose=False)[0]
        except Exception as exc:  # noqa: BLE001
            log.warning("YOLO inference failed: %s", exc)
            return []
        names = result.names
        detections = []
        boxes = result.boxes
        if boxes is None:
            return detections
        for cls, conf, xyxyn in zip(boxes.cls.tolist(), boxes.conf.tolist(), boxes.xyxyn.tolist()):
            x1, y1, x2, y2 = xyxyn
            area = max(0.0, (x2 - x1)) * max(0.0, (y2 - y1))
            detections.append(Detection(str(names[int(cls)]), float(conf), float(min(1.0, area))))
        return detections


class FaceDetector:
    """Frontal-face Haar cascade shipped with OpenCV (no extra model download)."""

    def __init__(self) -> None:
        self._cascade = None
        self._lock = threading.Lock()
        try:
            if hasattr(cv2, "CascadeClassifier") and hasattr(cv2, "data") and hasattr(cv2.data, "haarcascades"):
                path = cv2.data.haarcascades + "haarcascade_frontalface_default.xml"
                cascade = cv2.CascadeClassifier(path)
                self._cascade = None if cascade.empty() else cascade
        except Exception as exc:
            log.warning("FaceDetector Haar cascade unavailable (%s). Continuing in heuristic mode.", exc)

    def detect(self, rgb: np.ndarray) -> dict:
        """Return {"count": n, "largest_ratio": largest face area / image area}."""
        if self._cascade is None:
            return {"count": 0, "largest_ratio": 0.0}
        gray = cv2.cvtColor(rgb, cv2.COLOR_RGB2GRAY)
        h, w = gray.shape
        min_side = max(24, int(0.04 * min(h, w)))
        with self._lock:
            faces = self._cascade.detectMultiScale(
                gray, scaleFactor=1.1, minNeighbors=8, minSize=(min_side, min_side)
            )
        if len(faces) == 0:
            return {"count": 0, "largest_ratio": 0.0}
        largest = max(int(fw) * int(fh) for (_, _, fw, fh) in faces)
        return {"count": int(len(faces)), "largest_ratio": largest / float(h * w)}
