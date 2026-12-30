FROM python:3.11-slim
WORKDIR /app
ENV PORT=8000 OMP_NUM_THREADS=1 MKL_NUM_THREADS=1 OPENBLAS_NUM_THREADS=1 YOLO_CONFIG_DIR=/tmp/ultra PYTHONUNBUFFERED=1
RUN apt-get update && apt-get install -y --no-install-recommends libglib2.0-0 libgomp1 libgl1 curl ca-certificates && rm -rf /var/lib/apt/lists/*
RUN pip install --no-cache-dir --index-url https://download.pytorch.org/whl/cpu torch==2.6.0+cpu torchvision==0.21.0+cpu
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt
RUN curl -fLS --retry 3 https://github.com/ultralytics/assets/releases/download/v8.3.0/yolov8n.pt -o yolov8n.pt
COPY . .
RUN python -c "from core.detector import ObjectDetector; d=ObjectDetector(); d.load(); assert d.available,d.status()"
EXPOSE 8000
CMD ["uvicorn","main:app","--host","0.0.0.0","--port","8000"]
