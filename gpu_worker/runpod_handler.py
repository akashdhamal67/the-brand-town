"""
RunPod Serverless Adapter for THE BRAND TOWN Self-Hosted VTON Worker.
Reuses the exact same in-memory TryOnPipeline from server.py.
"""
from __future__ import annotations

import runpod
from server import TryOnRequest, _get_pipeline, run_tryon_inference

# Pre-warm pipeline on container boot for faster serverless execution
try:
    _get_pipeline()
except Exception:
    pass


def handler(job: dict) -> dict:
    payload = job.get("input") or {}
    req = TryOnRequest(**payload)
    return run_tryon_inference(req)


if __name__ == "__main__":
    runpod.serverless.start({"handler": handler})
