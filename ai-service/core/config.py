"""Runtime settings, read from environment variables at call time (easy to override in tests)."""

import os


def _int(name: str, default: int) -> int:
    try:
        return int(os.getenv(name, default))
    except (TypeError, ValueError):
        return default


def _float(name: str, default: float) -> float:
    try:
        return float(os.getenv(name, default))
    except (TypeError, ValueError):
        return default


def yolo_model() -> str:
    return os.getenv("AI_YOLO_MODEL", "yolov8n.pt")


def yolo_confidence() -> float:
    return _float("AI_YOLO_CONF", 0.25)


def max_image_bytes() -> int:
    return _int("AI_MAX_IMAGE_BYTES", 10 * 1024 * 1024)


def fetch_timeout() -> float:
    return _float("AI_FETCH_TIMEOUT", 8.0)


def max_redirects() -> int:
    return _int("AI_MAX_REDIRECTS", 3)


def max_url_analyses() -> int:
    """Max candidate images /recommend may download and analyze in one request."""
    return _int("AI_MAX_URL_ANALYSES", 24)


def allowed_image_hosts() -> list:
    """Optional allow-list (comma separated, subdomains included). Empty = any public host."""
    raw = os.getenv("AI_ALLOWED_IMAGE_HOSTS", "")
    return [h.strip().lower().rstrip(".") for h in raw.split(",") if h.strip()]


def api_key() -> str:
    """Shared secret the Node backend sends as X-API-Key. Empty = auth disabled (local dev)."""
    return os.getenv("AI_SERVICE_API_KEY", "")
