FROM pytorch/pytorch:2.4.0-cuda12.1-cudnn9-runtime

ENV DEBIAN_FRONTEND=noninteractive \
    PYTHONUNBUFFERED=1 \
    VTON_WEIGHTS_DIR=/app/weights \
    VTON_PRELOAD=1

WORKDIR /app

RUN apt-get update && apt-get install -y --no-install-recommends \
    git \
    libgl1 \
    libglib2.0-0 \
    && rm -rf /var/lib/apt/lists/*

# Install fashn-vton-1.5 (Apache 2.0) and download weights
RUN git clone --depth 1 https://github.com/fashn-AI/fashn-vton-1.5.git /opt/fashn-vton-1.5 \
    && pip install --no-cache-dir -e /opt/fashn-vton-1.5 \
    && python /opt/fashn-vton-1.5/scripts/download_weights.py --weights-dir /app/weights

COPY requirements.txt /app/requirements.txt
RUN pip install --no-cache-dir -r /app/requirements.txt

COPY server.py /app/server.py
COPY runpod_handler.py /app/runpod_handler.py

EXPOSE 8001

# Default: HTTP FastAPI server (override CMD to `python runpod_handler.py` for RunPod Serverless)
CMD ["uvicorn", "server:app", "--host", "0.0.0.0", "--port", "8001", "--workers", "1"]
