"""Image decoding and safe remote fetching.

Remote fetching is an SSRF risk, so every URL (and every redirect hop) must resolve only to
public IP addresses, use http/https on the default ports, and stay under a size cap.
Residual risk: DNS rebinding between the check and the connection. In production set
AI_ALLOWED_IMAGE_HOSTS (e.g. res.cloudinary.com) so only known hosts are ever contacted.
"""

import http.client
import io
import ipaddress
import socket
import urllib.error
import urllib.parse
import urllib.request

import numpy as np
from PIL import Image, ImageOps, UnidentifiedImageError

from . import config

Image.MAX_IMAGE_PIXELS = 60_000_000  # decompression-bomb guard


class ImageError(Exception):
    """The bytes could not be turned into a usable image."""

    status_code = 422


class RemoteFetchError(Exception):
    def __init__(self, message: str, status_code: int = 400):
        super().__init__(message)
        self.status_code = status_code


def decode_image(data: bytes, max_side: int = 1280) -> np.ndarray:
    """Decode bytes to an RGB uint8 array (EXIF-rotated, alpha flattened on white, downscaled)."""
    if not data:
        raise ImageError("Empty image data")
    try:
        with Image.open(io.BytesIO(data)) as opened:
            im = ImageOps.exif_transpose(opened)
            if im.mode in ("RGBA", "LA") or (im.mode == "P" and "transparency" in im.info):
                rgba = im.convert("RGBA")
                flat = Image.new("RGBA", rgba.size, (255, 255, 255, 255))
                flat.alpha_composite(rgba)
                im = flat
            im = im.convert("RGB")
            im.thumbnail((max_side, max_side), Image.LANCZOS)
            arr = np.asarray(im, dtype=np.uint8).copy()
    except (UnidentifiedImageError, OSError, ValueError, Image.DecompressionBombError) as exc:
        raise ImageError("Could not decode image") from exc
    if min(arr.shape[:2]) < 8:
        raise ImageError("Image is too small to analyze")
    return arr


def validate_remote_url(url: str) -> urllib.parse.ParseResult:
    if not isinstance(url, str) or not url.strip() or len(url) > 2048:
        raise RemoteFetchError("Invalid image URL")
    parsed = urllib.parse.urlparse(url.strip())
    if parsed.scheme not in ("http", "https"):
        raise RemoteFetchError("Only http and https image URLs are allowed")
    if not parsed.hostname:
        raise RemoteFetchError("Invalid image URL")
    if parsed.username or parsed.password:
        raise RemoteFetchError("Credentials in image URLs are not allowed")
    try:
        port = parsed.port
    except ValueError:
        raise RemoteFetchError("Invalid image URL port")
    if port not in (None, 80, 443):
        raise RemoteFetchError("Only the default http/https ports are allowed")

    host = parsed.hostname.lower().rstrip(".")
    allowed = config.allowed_image_hosts()
    if allowed and not any(host == h or host.endswith("." + h) for h in allowed):
        raise RemoteFetchError("Image host is not on the allow-list")

    try:
        infos = socket.getaddrinfo(host, port or (443 if parsed.scheme == "https" else 80),
                                   type=socket.SOCK_STREAM)
    except socket.gaierror:
        raise RemoteFetchError("Could not resolve image host", 502)
    for info in infos:
        ip = ipaddress.ip_address(info[4][0].split("%")[0])
        mapped = getattr(ip, "ipv4_mapped", None)
        if mapped is not None:
            ip = mapped
        if not ip.is_global:
            raise RemoteFetchError("Image URL points to a non-public address")
    return parsed


class _NoRedirect(urllib.request.HTTPRedirectHandler):
    """Surface 3xx responses as errors so each hop can be re-validated by us."""

    def redirect_request(self, *args, **kwargs):  # noqa: D401
        return None


_REDIRECT_CODES = (301, 302, 303, 307, 308)


def fetch_image_bytes(url: str) -> bytes:
    limit = config.max_image_bytes()
    opener = urllib.request.build_opener(_NoRedirect)
    current = url
    for _ in range(config.max_redirects() + 1):
        validate_remote_url(current)
        request = urllib.request.Request(
            current, headers={"User-Agent": "PixelMatch-AI/1.0", "Accept": "image/*"}
        )
        try:
            response = opener.open(request, timeout=config.fetch_timeout())
        except urllib.error.HTTPError as exc:
            location = exc.headers.get("Location") if exc.headers else None
            exc.close()
            if exc.code in _REDIRECT_CODES and location:
                current = urllib.parse.urljoin(current, location)
                continue
            raise RemoteFetchError(f"Remote server returned HTTP {exc.code}", 502)
        except (urllib.error.URLError, OSError, http.client.HTTPException):
            raise RemoteFetchError("Could not download image", 502)

        with response:
            ctype = (response.headers.get("Content-Type") or "").lower()
            if ctype and not ctype.startswith(("image/", "application/octet-stream", "binary/octet-stream")):
                raise RemoteFetchError("URL did not return an image", 422)
            length = response.headers.get("Content-Length")
            if length and length.isdigit() and int(length) > limit:
                raise RemoteFetchError("Image is too large", 413)
            try:
                data = response.read(limit + 1)
            except (OSError, http.client.HTTPException):
                raise RemoteFetchError("Could not download image", 502)
            if len(data) > limit:
                raise RemoteFetchError("Image is too large", 413)
            return data
    raise RemoteFetchError("Too many redirects", 502)
