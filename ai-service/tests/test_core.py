"""Unit tests for the CV core. Run:  python -m unittest discover -s tests -v
(no FastAPI / YOLO needed; the HTTP layer in main.py is covered by the Node-side stub tests
and by the manual curl checks in README.md)."""

import http.server
import io
import os
import sys
import threading
import unittest
from unittest import mock

import numpy as np
from PIL import Image

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))

from core import imaging  # noqa: E402
from core.analyzer import analyze_image  # noqa: E402
from core.colors import color_temperature, extract_palette, image_stats  # noqa: E402
from core.detector import Detection, FaceDetector  # noqa: E402
from core.similarity import image_similarity, palette_similarity, rank_candidates  # noqa: E402
from core.tagging import build_tags  # noqa: E402


def solid(rgb, size=(120, 160)):
    return np.full((size[0], size[1], 3), rgb, dtype=np.uint8)


def png_bytes(arr, mode="RGB"):
    buf = io.BytesIO()
    Image.fromarray(arr, mode).save(buf, "PNG")
    return buf.getvalue()


class NoDetector:
    available = False

    def detect(self, rgb):
        return []


class FakeDetector:
    available = True

    def __init__(self, dets):
        self._dets = dets

    def detect(self, rgb):
        return self._dets


def tags_for(rgb, dets=(), faces=None):
    palette = extract_palette(rgb)
    return build_tags(image_stats(rgb), palette, color_temperature(palette), list(dets),
                      faces or {"count": 0, "largest_ratio": 0.0})


class PaletteTests(unittest.TestCase):
    def test_two_color_image(self):
        img = np.zeros((100, 200, 3), np.uint8)
        img[:, :100] = (255, 0, 0)
        img[:, 100:] = (0, 0, 255)
        pal = extract_palette(img)
        self.assertEqual({p["hex"] for p in pal}, {"#FF0000", "#0000FF"})
        self.assertAlmostEqual(sum(p["ratio"] for p in pal), 1.0, places=2)
        self.assertAlmostEqual(pal[0]["ratio"], 0.5, delta=0.02)

    def test_returns_five_for_rich_image(self):
        rng = np.random.default_rng(1)
        pal = extract_palette(rng.integers(0, 256, (80, 80, 3), dtype=np.uint8))
        self.assertEqual(len(pal), 5)
        self.assertEqual([p["ratio"] for p in pal], sorted((p["ratio"] for p in pal), reverse=True))

    def test_single_color_image(self):
        pal = extract_palette(solid((10, 200, 30)))
        self.assertEqual(pal, [{"hex": "#0AC81E", "ratio": 1.0}])

    def test_deterministic(self):
        rng = np.random.default_rng(2)
        img = rng.integers(0, 256, (60, 60, 3), dtype=np.uint8)
        self.assertEqual(extract_palette(img), extract_palette(img))

    def test_temperature(self):
        self.assertEqual(color_temperature(extract_palette(solid((230, 140, 40))))["label"], "warm")
        self.assertEqual(color_temperature(extract_palette(solid((40, 100, 220))))["label"], "cool")
        self.assertEqual(color_temperature(extract_palette(solid((128, 128, 128))))["label"], "neutral")


class TaggingTests(unittest.TestCase):
    def test_black_and_white(self):
        gradient = np.tile(np.linspace(0, 255, 160, dtype=np.uint8), (120, 1))
        res = tags_for(np.stack([gradient] * 3, axis=-1))
        self.assertIn("Black & White", res["tags"])
        self.assertNotIn("Vibrant", res["tags"])

    def test_landscape_from_sky_and_grass(self):
        img = np.zeros((200, 300, 3), np.uint8)
        img[:100] = (90, 150, 235)   # sky
        img[100:] = (40, 150, 50)    # grass
        res = tags_for(img)
        self.assertIn("Landscape", res["tags"])
        self.assertIn("Outdoor", res["tags"])
        self.assertEqual(res["sceneType"], "Landscape")

    def test_portrait_group_wedding_pets(self):
        one = [Detection("person", 0.9, 0.45)]
        self.assertEqual(tags_for(solid((150, 120, 110)), one)["sceneType"], "Portrait")
        four = [Detection("person", 0.8, 0.1)] * 4
        self.assertEqual(tags_for(solid((150, 120, 110)), four)["sceneType"], "Group Photo")
        wedding = [Detection("person", 0.8, 0.2), Detection("person", 0.8, 0.2), Detection("tie", 0.7, 0.02),
                   Detection("cake", 0.6, 0.03)]
        self.assertEqual(tags_for(solid((220, 215, 210)), wedding)["sceneType"], "Wedding")
        res = tags_for(solid((150, 120, 110)), [Detection("dog", 0.9, 0.3)])
        self.assertIn("Pets", res["tags"])
        self.assertIn("Animals", res["tags"])

    def test_faces_are_a_weak_fallback(self):
        big_face = {"count": 1, "largest_ratio": 0.08}
        grey = solid((150, 120, 110))
        pal = extract_palette(grey)
        args = (image_stats(grey), pal, color_temperature(pal), [])
        # heuristic-only mode: face evidence yields a Portrait, but capped below YOLO-backed scores
        res = build_tags(*args, big_face, detector_available=False)
        self.assertEqual(res["sceneType"], "Portrait")
        self.assertLessEqual(res["tagScores"]["Portrait"], 0.55)
        # YOLO running and sees nobody: a Haar-only "face" must not create a Portrait
        res = build_tags(*args, big_face, detector_available=True)
        self.assertNotIn("Portrait", res["tags"])

    def test_commercial_only_without_people(self):
        bottle = [Detection("bottle", 0.8, 0.2), Detection("cup", 0.7, 0.1)]
        self.assertEqual(tags_for(solid((200, 200, 200)), bottle)["sceneType"], "Commercial")
        self.assertNotEqual(tags_for(solid((200, 200, 200)), bottle + [Detection("person", 0.9, 0.5)])["sceneType"],
                            "Commercial")

    def test_style_tags(self):
        self.assertIn("Moody", tags_for(solid((20, 20, 25)))["tags"])
        self.assertIn("Vibrant", tags_for(solid((255, 40, 40)))["tags"])
        self.assertIn("Minimalist", tags_for(solid((240, 240, 240)))["tags"])

    def test_golden_hour_warm_outdoor(self):
        img = np.zeros((200, 300, 3), np.uint8)
        img[:100] = (240, 160, 60)
        img[100:] = (200, 110, 40)
        self.assertIn("Golden Hour", tags_for(img)["tags"])

    def test_unknown_scene_is_general_with_zero_confidence(self):
        rng = np.random.default_rng(5)
        res = tags_for(rng.integers(90, 160, (120, 160, 3), dtype=np.uint8))
        # "General" must always come with zero confidence, and a recognised scene never does
        self.assertEqual(res["sceneType"] == "General", res["confidence"] == 0.0)
        self.assertLessEqual(len(res["tags"]), 8)

    def test_analyze_without_detector(self):
        out = analyze_image(solid((90, 150, 235)), NoDetector(), FaceDetector())
        self.assertFalse(out["detectorAvailable"])
        self.assertEqual(len(out["dominantColors"]), 1)
        for key in ("tags", "tagScores", "sceneType", "confidence", "colorTemperature", "detections", "faces"):
            self.assertIn(key, out)
        self.assertIsInstance(out["confidence"], float)

    def test_analyze_with_fake_detector(self):
        out = analyze_image(solid((150, 120, 110)), FakeDetector([Detection("person", 0.9, 0.5)]), FaceDetector())
        self.assertEqual(out["sceneType"], "Portrait")
        self.assertEqual(out["detections"][0]["label"], "person")


class SimilarityTests(unittest.TestCase):
    A = {"tags": ["Portrait", "Golden Hour", "Outdoor"], "dominantColors": [{"hex": "#E08C28", "ratio": 1.0}]}
    B = {"tags": ["Commercial", "Indoor", "Minimalist"], "dominantColors": [{"hex": "#2850DC", "ratio": 1.0}]}

    def test_identical_is_near_100(self):
        self.assertAlmostEqual(image_similarity(self.A, self.A), 1.0, places=3)

    def test_disjoint_is_low(self):
        self.assertLess(image_similarity(self.A, self.B), 0.1)

    def test_palette_symmetric_and_bounded(self):
        a = [{"hex": "#FF0000", "ratio": 0.7}, {"hex": "#00FF00", "ratio": 0.3}]
        b = ["#FF1010", "#0000FF"]
        ab, ba = palette_similarity(a, b), palette_similarity(b, a)
        self.assertAlmostEqual(ab, ba, places=6)
        self.assertTrue(0.0 <= ab <= 1.0)
        self.assertIsNone(palette_similarity([], b))

    def test_query_without_tags_uses_colour_only(self):
        q = {"tags": [], "dominantColors": self.A["dominantColors"]}
        self.assertAlmostEqual(image_similarity(q, self.A), 1.0, places=3)

    def test_ranking_and_fields(self):
        cands = [
            {"id": "far", "images": [dict(self.B, url="b.jpg")]},
            {"id": "near", "images": [dict(self.A, url="a1.jpg"), dict(self.B, url="b2.jpg")]},
            {"id": "empty", "images": []},
        ]
        res = rank_candidates(self.A, cands)
        self.assertEqual([r["photographerId"] for r in res], ["near", "far"])
        self.assertEqual(res[0]["bestImageUrl"], "a1.jpg")
        self.assertEqual(res[0]["matchedTags"][:1], ["Portrait"])
        self.assertTrue(0 <= res[0]["score"] <= 100)
        self.assertEqual(rank_candidates(self.A, cands, limit=1)[0]["photographerId"], "near")
        self.assertEqual(rank_candidates(self.A, cands, min_score=50)[0]["photographerId"], "near")
        self.assertEqual(len(rank_candidates(self.A, cands, min_score=50)), 1)


class ImagingTests(unittest.TestCase):
    def test_decode_png_with_alpha_and_garbage(self):
        rgba = np.zeros((40, 40, 4), np.uint8)
        out = imaging.decode_image(png_bytes(rgba, "RGBA"))
        self.assertEqual(out.shape, (40, 40, 3))
        self.assertEqual(tuple(out[0, 0]), (255, 255, 255))  # transparent -> white
        with self.assertRaises(imaging.ImageError):
            imaging.decode_image(b"not an image")
        with self.assertRaises(imaging.ImageError):
            imaging.decode_image(b"")

    def test_decode_downscales(self):
        out = imaging.decode_image(png_bytes(solid((1, 2, 3), (2000, 3000))), max_side=1280)
        self.assertEqual(max(out.shape[:2]), 1280)

    def test_url_validation_blocks_unsafe_targets(self):
        for bad in ["file:///etc/passwd", "ftp://example.com/a.jpg", "http://127.0.0.1/a.jpg",
                    "http://localhost/a.jpg", "http://169.254.169.254/latest/meta-data",
                    "http://10.0.0.5/a.jpg", "http://[::1]/a.jpg", "http://user:pw@example.com/a.jpg",
                    "https://example.com:8443/a.jpg", "", "not a url"]:
            with self.assertRaises(imaging.RemoteFetchError, msg=bad):
                imaging.validate_remote_url(bad)

    def test_allow_list(self):
        with mock.patch.dict(os.environ, {"AI_ALLOWED_IMAGE_HOSTS": "res.cloudinary.com"}):
            with self.assertRaises(imaging.RemoteFetchError):
                imaging.validate_remote_url("https://evil.example.com/a.jpg")

    def test_fetch_size_cap_and_content_type(self):
        payload = png_bytes(solid((5, 5, 5), (64, 64)))

        class H(http.server.BaseHTTPRequestHandler):
            def do_GET(self):
                if self.path == "/ok.png":
                    self.send_response(200); self.send_header("Content-Type", "image/png")
                    self.end_headers(); self.wfile.write(payload)
                elif self.path == "/page":
                    self.send_response(200); self.send_header("Content-Type", "text/html")
                    self.end_headers(); self.wfile.write(b"<html></html>")
                elif self.path == "/redir":
                    self.send_response(302); self.send_header("Location", "http://127.0.0.1:1/x")
                    self.end_headers()

            def log_message(self, *a):
                pass

        server = http.server.HTTPServer(("127.0.0.1", 0), H)
        threading.Thread(target=server.serve_forever, daemon=True).start()
        base = f"http://127.0.0.1:{server.server_port}"
        try:
            with mock.patch.object(imaging, "validate_remote_url", lambda u: None):
                self.assertEqual(imaging.fetch_image_bytes(base + "/ok.png"), payload)
                with mock.patch.dict(os.environ, {"AI_MAX_IMAGE_BYTES": "100"}):
                    with self.assertRaises(imaging.RemoteFetchError) as cm:
                        imaging.fetch_image_bytes(base + "/ok.png")
                    self.assertEqual(cm.exception.status_code, 413)
                with self.assertRaises(imaging.RemoteFetchError) as cm:
                    imaging.fetch_image_bytes(base + "/page")
                self.assertEqual(cm.exception.status_code, 422)
            # Redirects are re-validated: the real validator must reject the loopback hop.
            with self.assertRaises(imaging.RemoteFetchError):
                imaging.fetch_image_bytes(base + "/redir")
        finally:
            server.shutdown()


if __name__ == "__main__":
    unittest.main()
