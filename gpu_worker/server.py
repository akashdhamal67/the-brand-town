"""
Self-Hosted GPU Inference Server for THE BRAND TOWN Virtual Try-On
Model: fashn-AI/fashn-vton-1.5 (Apache 2.0 — Commercial Use Permitted)

- Zero third-party AI API keys.
- Strictly in-memory image processing (no customer photos written to persistent disk).
- Thread-safe lazy pipeline loading with GPU lock to prevent VRAM OOM under concurrency.
"""
from __future__ import annotations

import base64
import hmac
import io
import os
import threading
import time
from typing import Literal

from contextlib import asynccontextmanager
from fastapi import FastAPI, Header, HTTPException
from PIL import Image, ImageOps
from pydantic import BaseModel, Field

WEIGHTS_DIR = os.environ.get("VTON_WEIGHTS_DIR", "./weights")
WORKER_TOKEN = os.environ.get("VTON_WORKER_TOKEN", "").strip()
DEFAULT_TIMESTEPS = int(os.environ.get("VTON_INFERENCE_STEPS", "30"))
DEFAULT_GUIDANCE = float(os.environ.get("VTON_GUIDANCE_SCALE", "1.5"))

_PIPELINE = None
_PIPELINE_LOAD_LOCK = threading.Lock()
_INFERENCE_LOCK = threading.Lock()

@asynccontextmanager
async def _lifespan(_app: FastAPI):
    if os.environ.get("VTON_PRELOAD", "0").strip() == "1":
        _get_pipeline()
    yield


app = FastAPI(
    title="The Brand Town — Self-Hosted VTON Worker",
    version="1.5.0",
    docs_url=None,
    redoc_url=None,
    lifespan=_lifespan,
)


class TryOnRequest(BaseModel):
    person_image: str = Field(..., min_length=32, description="Base64 or data URI of customer photo")
    garment_image: str = Field(..., min_length=32, description="Base64 or data URI of product garment")
    category: Literal["tops", "bottoms", "one-pieces"] = "tops"
    garment_photo_type: Literal["flat-lay", "model"] = "flat-lay"
    num_timesteps: int = Field(default=DEFAULT_TIMESTEPS, ge=10, le=60)
    guidance_scale: float = Field(default=DEFAULT_GUIDANCE, ge=1.0, le=5.0)
    seed: int = Field(default=42, ge=0)


def _get_pipeline():
    global _PIPELINE
    if _PIPELINE is None:
        with _PIPELINE_LOAD_LOCK:
            if _PIPELINE is None:
                from fashn_vton import TryOnPipeline

                _PIPELINE = TryOnPipeline(weights_dir=WEIGHTS_DIR)
    return _PIPELINE


def _decode_image(b64_or_uri: str) -> Image.Image:
    raw_b64 = b64_or_uri.split(",", 1)[1] if "," in b64_or_uri else b64_or_uri
    raw_bytes = base64.b64decode(raw_b64, validate=True)
    img = Image.open(io.BytesIO(raw_bytes))
    return ImageOps.exif_transpose(img).convert("RGB")


def _encode_jpeg_data_uri(img: Image.Image, quality: int = 92) -> str:
    buf = io.BytesIO()
    img.save(buf, format="JPEG", quality=quality, optimize=True)
    b64 = base64.b64encode(buf.getvalue()).decode("ascii")
    return f"data:image/jpeg;base64,{b64}"


def run_tryon_inference(req: TryOnRequest) -> dict:
    t0 = time.perf_counter()
    person_img = _decode_image(req.person_image)
    garment_img = _decode_image(req.garment_image)

    with _INFERENCE_LOCK:
        pipeline = _get_pipeline()
        result = pipeline(
            person_image=person_img,
            garment_image=garment_img,
            category=req.category,
            garment_photo_type=req.garment_photo_type,
            num_timesteps=req.num_timesteps,
            guidance_scale=req.guidance_scale,
            seed=req.seed,
        )

    out_img = result.images[0] if hasattr(result, "images") else result
    if not isinstance(out_img, Image.Image):
        raise RuntimeError("Unexpected output type from TryOnPipeline")

    out_uri = _encode_jpeg_data_uri(out_img)
    elapsed = round(time.perf_counter() - t0, 2)
    return {
        "status": "completed",
        "model": "fashn-vton-1.5",
        "output_image": out_uri,
        "inference_seconds": elapsed,
    }


def _verify_bearer(authorization: str | None) -> None:
    if not WORKER_TOKEN:
        return
    expected = f"Bearer {WORKER_TOKEN}"
    if not authorization or not hmac.compare_digest(authorization.strip(), expected):
        raise HTTPException(status_code=401, detail="Unauthorized worker token")


@app.get("/health")
def health():
    cuda_ok = False
    device_name = "cpu"
    try:
        import torch

        cuda_ok = bool(torch.cuda.is_available())
        if cuda_ok:
            device_name = torch.cuda.get_device_name(0)
    except Exception:
        pass
    return {
        "status": "ok",
        "model": "fashn-vton-1.5",
        "license": "Apache-2.0",
        "cuda": cuda_ok,
        "device": device_name,
        "weights_loaded": _PIPELINE is not None,
    }


@app.post("/tryon")
def tryon(req: TryOnRequest, authorization: str | None = Header(default=None)):
    _verify_bearer(authorization)
    try:
        return run_tryon_inference(req)
    except HTTPException:
        raise
    except Exception as exc:
        raise HTTPException(status_code=500, detail=f"Inference failed: {exc}") from exc
