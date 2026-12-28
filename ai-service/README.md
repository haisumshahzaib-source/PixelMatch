# PixelMatch AI Service

FastAPI microservice for image analysis and portfolio-based photographer recommendations.
The Node backend calls it at `AI_SERVICE_URL` (default `http://localhost:8000`).

## Run

```bash
cd ai-service
python -m venv .venv && source .venv/bin/activate     # Windows: .venv\Scripts\activate
pip install -r requirements.txt                        # Python 3.10+
uvicorn main:app --host 127.0.0.1 --port 8000
```

The first start downloads `yolov8n.pt` (~6 MB) via ultralytics, so it needs internet once.
If YOLO cannot load, the service still runs in colour/heuristic-only mode and
`GET /health` reports `detector.available: false`.

Then start the backend as usual; mood board uploads are analyzed automatically.

```bash
curl http://localhost:8000/health
curl -F file=@photo.jpg http://localhost:8000/analyze
curl -F url=https://example.com/photo.jpg http://localhost:8000/analyze
```

## Endpoints

| Method | Path | Purpose |
|---|---|---|
| GET | `/health` | Liveness, version, detector status |
| POST | `/analyze` | Multipart `file` **or** form field `url` → `{ dominantColors, colorTemperature, tags, tagScores, sceneType, confidence, detections, faces, detectorAvailable }` |
| POST | `/recommend` | JSON `{ referenceImageUrl \| referenceFeatures, candidatePortfolios: [{ photographerId, images: [{ url?, tags?, dominantColors? }] }], limit?, minScore? }` → ranked `results` with `score` 0–100, `matchedTags`, `bestImageUrl` |

`dominantColors` is `[{ "hex": "#E08C28", "ratio": 0.31 }]` (top 5, K-means). `confidence` is a
heuristic strength of the detected `sceneType` in 0–1, **not** a calibrated probability.
Candidate images with no precomputed `tags`/`dominantColors` are downloaded and analyzed on the fly
(at most `AI_MAX_URL_ANALYSES` per request); the Node backend normally sends cached features instead.

### Backend routes (Node, require login)

`GET /api/v1/ai/health` · `POST /api/v1/ai/analyze-image` (multipart `image` or `{ imageUrl }`) ·
`POST /api/v1/ai/recommend-photographers` (multipart `image` or `{ referenceImageUrl }`, optional
`limit`, `minScore`, `city`, `category`).

## How matching works

- **Colour:** OpenCV K-means (k=5) on a downscaled image; temperature from the palette's red–blue balance.
- **Tags:** YOLOv8n objects + OpenCV face cascade + colour/lighting statistics feed a rule set
  (Portrait, Group Photo, Wedding, Landscape, Nature, Wildlife, Pets, Street, Commercial, Food,
  Indoor/Outdoor, Golden Hour, Vibrant, Moody, Minimalist, ...). COCO has no wedding or landscape
  classes, so those are inferred from co-occurring cues; swap in a fine-tuned classifier later.
- **Similarity:** per image `0.7 × (Jaccard + cosine on tags) / 2 + 0.3 × CIELAB palette match`;
  a photographer scores `0.6 × best image + 0.4 × mean of top 3`, shown as 0–100%.

## Configuration (env)

| Variable | Default | Meaning |
|---|---|---|
| `AI_SERVICE_API_KEY` | _(empty)_ | If set, callers must send `X-API-Key` (set the same value in the backend) |
| `AI_ALLOWED_IMAGE_HOSTS` | _(any public host)_ | Comma list, e.g. `res.cloudinary.com`; **recommended in production** |
| `AI_YOLO_MODEL` / `AI_YOLO_CONF` | `yolov8n.pt` / `0.25` | Weights path and detection threshold |
| `AI_MAX_IMAGE_BYTES` | `10485760` | Upload / download size cap |
| `AI_FETCH_TIMEOUT` | `8` | Seconds per remote image download |
| `AI_MAX_URL_ANALYSES` | `24` | On-demand URL analyses per `/recommend` call |

Security: remote image URLs are limited to http(s) on ports 80/443, must resolve to public IPs
(re-checked on every redirect), and are size-capped. A DNS-rebinding window remains between the check
and the connection, so use the host allow-list and keep the service bound to `127.0.0.1` / a private network.

## Tests

```bash
python -m unittest discover -s tests -v     # CV core: palette, tagging, similarity, URL safety
node --test ../backend/tests/ai.test.js     # Node client + controllers against a stub of this service
```
