"""PixelMatch AI microservice (FastAPI).

Endpoints
  GET  /health     liveness + detector status
  POST /analyze    multipart `file` OR form field `url`  -> palette, temperature, tags, sceneType
  POST /recommend  reference image/features + candidate portfolios -> ranked photographers (0-100)

Run:  uvicorn main:app --host 127.0.0.1 --port 8000
"""

import logging
import secrets
import time
from contextlib import asynccontextmanager
from datetime import datetime, timezone
from typing import Optional, Union

import numpy as np
from fastapi import Depends, FastAPI, File, Form, Header, HTTPException, UploadFile
from fastapi.responses import JSONResponse
from pydantic import BaseModel, Field, model_validator

import sys
from pathlib import Path

# Ensure ai-service root is in sys.path for direct execution and language servers
_AI_DIR = str(Path(__file__).resolve().parent)
if _AI_DIR not in sys.path:
    sys.path.insert(0, _AI_DIR)

from core import config
from core.analyzer import analyze_image
from core.detector import FaceDetector, ObjectDetector
from core.imaging import ImageError, RemoteFetchError, decode_image, fetch_image_bytes
from core.similarity import rank_candidates

VERSION = "1.0.0"
logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s: %(message)s")

log = logging.getLogger("pixelmatch.ai")
detector = ObjectDetector()
face_detector = FaceDetector()


@asynccontextmanager
async def lifespan(_: FastAPI):
    detector.load()  # never raises; failure => heuristic-only mode, reported by /health
    _warm_up()
    yield


def _warm_up() -> None:
    """Run one analysis on a synthetic image at startup.

    The first YOLO prediction initialises PyTorch and takes 10-15 s; without this,
    the first user request pays that cost and can exceed the backend's timeout.
    """
    started = time.perf_counter()
    try:
        yy, xx = np.mgrid[0:480, 0:640]
        rgb = np.stack([xx % 256, yy % 256, (xx + yy) % 256], axis=-1).astype(np.uint8)
        analyze_image(rgb, detector, face_detector)
        log.info("Warm-up analysis finished in %.1f s", time.perf_counter() - started)
    except Exception as exc:  # noqa: BLE001 - warm-up must never stop the service
        log.warning("Warm-up analysis failed (%s); the first request will be slower.", exc)


app = FastAPI(title="PixelMatch AI Service", version=VERSION, lifespan=lifespan)


# ---------------------------------------------------------------- errors / auth ----------

@app.exception_handler(ImageError)
async def _image_error(_, exc: ImageError):
    return JSONResponse(status_code=exc.status_code, content={"detail": str(exc)})


@app.exception_handler(RemoteFetchError)
async def _fetch_error(_, exc: RemoteFetchError):
    return JSONResponse(status_code=exc.status_code, content={"detail": str(exc)})


def require_api_key(x_api_key: Optional[str] = Header(default=None)) -> None:
    expected = config.api_key()
    if expected and not (x_api_key and secrets.compare_digest(x_api_key, expected)):
        raise HTTPException(status_code=401, detail="Invalid or missing API key")


# ---------------------------------------------------------------- schemas ----------------

class ColorItem(BaseModel):
    hex: str
    ratio: float = 0.0


class Features(BaseModel):
    tags: list[str] = Field(default_factory=list, max_length=50)
    tagScores: Optional[dict[str, float]] = None
    dominantColors: list[Union[ColorItem, str]] = Field(default_factory=list, max_length=10)


class CandidateImage(Features):
    url: Optional[str] = Field(default=None, max_length=2048)


class Candidate(BaseModel):
    photographerId: str = Field(min_length=1, max_length=64)
    images: list[CandidateImage] = Field(default_factory=list, max_length=40)


class RecommendRequest(BaseModel):
    referenceImageUrl: Optional[str] = Field(default=None, max_length=2048)
    referenceFeatures: Optional[Features] = None
    candidatePortfolios: list[Candidate] = Field(max_length=500)
    limit: int = Field(default=10, ge=1, le=50)
    minScore: float = Field(default=0.0, ge=0.0, le=100.0)

    @model_validator(mode="after")
    def _one_reference(self):
        if bool(self.referenceImageUrl) == bool(self.referenceFeatures):
            raise ValueError("Provide exactly one of referenceImageUrl or referenceFeatures")
        return self


def _features_dict(model: Features) -> dict:
    return {
        "tags": list(model.tags),
        "tagScores": model.tagScores,
        "dominantColors": [c.model_dump() if isinstance(c, ColorItem) else c for c in model.dominantColors],
    }


def _analyze_bytes(data: bytes) -> dict:
    return analyze_image(decode_image(data), detector, face_detector)


# ---------------------------------------------------------------- endpoints --------------

@app.get("/health")
def health():
    return {
        "status": "ok",
        "service": "pixelmatch-ai",
        "version": VERSION,
        "detector": detector.status(),
        "time": datetime.now(timezone.utc).isoformat(),
    }


@app.post("/analyze", dependencies=[Depends(require_api_key)])
def analyze(file: Optional[UploadFile] = File(default=None), url: Optional[str] = Form(default=None)):
    has_file = file is not None and bool(file.filename)
    has_url = bool(url and url.strip())
    if has_file == has_url:
        raise HTTPException(status_code=400, detail="Provide exactly one of 'file' or 'url'")

    if has_file and file is not None:
        limit = config.max_image_bytes()
        data = file.file.read(limit + 1)
        if len(data) > limit:
            raise HTTPException(status_code=413, detail="Image is too large")
    elif url is not None:
        data = fetch_image_bytes(url.strip())
    else:
        raise HTTPException(status_code=400, detail="Provide exactly one of 'file' or 'url'")
    return _analyze_bytes(data)


@app.post("/recommend", dependencies=[Depends(require_api_key)])
def recommend(req: RecommendRequest):
    if req.referenceFeatures is not None:
        reference = _features_dict(req.referenceFeatures)
    elif req.referenceImageUrl is not None:
        reference = _analyze_bytes(fetch_image_bytes(req.referenceImageUrl))
    else:
        raise HTTPException(status_code=400, detail="Provide referenceImageUrl or referenceFeatures")

    budget = config.max_url_analyses()
    analyzed_now = skipped = 0
    candidates = []
    for cand in req.candidatePortfolios:
        images = []
        for img in cand.images:
            feats = _features_dict(img)
            feats["url"] = img.url
            if not feats["tags"] and not feats["dominantColors"]:
                # No precomputed features: analyze by URL, within a per-request budget.
                if not img.url or budget <= 0:
                    skipped += 1
                    continue
                try:
                    feats.update(_analyze_bytes(fetch_image_bytes(img.url)))
                    analyzed_now += 1
                except (ImageError, RemoteFetchError):
                    skipped += 1
                    continue
                finally:
                    budget -= 1
            images.append(feats)
        candidates.append({"id": cand.photographerId, "images": images})

    results = rank_candidates(reference, candidates, limit=req.limit, min_score=req.minScore)
    return {
        "reference": {"tags": reference.get("tags", []), "dominantColors": reference.get("dominantColors", [])},
        "results": results,
        "totalCandidates": len(req.candidatePortfolios),
        "analyzedOnDemand": analyzed_now,
        "skippedImages": skipped,
    }
