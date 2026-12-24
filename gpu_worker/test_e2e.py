"""
End-to-End Verification Script for Self-Hosted fashn-vton-1.5 GPU Worker & Website Backend.

Usage:
  1. Test GPU worker directly:
     python3 gpu_worker/test_e2e.py --gpu-url http://127.0.0.1:8000 --token YOUR_TOKEN \
       --person assets/images/vton-models/model-aarav-streetwear.jpg \
       --garment assets/images/catalog/clean/leather-01.jpg

  2. Test full website backend (local server.py or Vercel):
     python3 gpu_worker/test_e2e.py --site-url https://the-brand-town-git-main-akash-dhamal.vercel.app \
       --person assets/images/vton-models/model-aarav-streetwear.jpg \
       --product-id bt-leather-01
"""
from __future__ import annotations

import argparse
import base64
import json
import sys
import urllib.error
import urllib.request
from pathlib import Path


def to_data_uri(path: Path) -> str:
    raw = path.read_bytes()
    ext = path.suffix.lower()
    mime = "image/png" if ext == ".png" else ("image/webp" if ext == ".webp" else "image/jpeg")
    return f"data:{mime};base64,{base64.b64encode(raw).decode('ascii')}"


def save_data_uri(data_uri: str, out_path: Path) -> None:
    b64 = data_uri.split(",", 1)[1] if "," in data_uri else data_uri
    out_path.write_bytes(base64.b64decode(b64))


def http_json(method: str, url: str, payload: dict | None = None, token: str = "") -> tuple[int, dict]:
    data = json.dumps(payload).encode("utf-8") if payload is not None else None
    headers = {"User-Agent": "TheBrandTown-VTON-E2E/1.0"}
    if data is not None:
        headers["Content-Type"] = "application/json"
    if token:
        headers["Authorization"] = f"Bearer {token}"
    req = urllib.request.Request(url, data=data, headers=headers, method=method)
    try:
        with urllib.request.urlopen(req, timeout=120) as r:
            return r.status, json.loads(r.read().decode("utf-8"))
    except urllib.error.HTTPError as e:
        raw = e.read().decode("utf-8", errors="ignore")
        try:
            return e.code, json.loads(raw)
        except Exception:
            return e.code, {"error": raw}


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--gpu-url", help="Base URL of gpu_worker (e.g. http://127.0.0.1:8000)")
    ap.add_argument("--token", default="", help="VTON_WORKER_TOKEN if configured")
    ap.add_argument("--site-url", help="Base URL of website backend (e.g. http://127.0.0.1:8000)")
    ap.add_argument("--person", required=True, help="Path to customer/person photograph")
    ap.add_argument("--garment", help="Path to garment image (required for --gpu-url)")
    ap.add_argument("--product-id", default="bt-leather-01", help="Product ID (for --site-url)")
    ap.add_argument("--out", default="vton_test_result.jpg", help="Output image path")
    args = ap.parse_args()

    person_path = Path(args.person)
    if not person_path.is_file():
        print(f"Person image not found: {person_path}", file=sys.stderr)
        return 1

    if args.gpu_url:
        if not args.garment:
            print("--garment is required when testing --gpu-url", file=sys.stderr)
            return 1
        garment_path = Path(args.garment)
        if not garment_path.is_file():
            print(f"Garment image not found: {garment_path}", file=sys.stderr)
            return 1

        base = args.gpu_url.rstrip("/")
        print(f"1. Checking {base}/health ...")
        st, h = http_json("GET", f"{base}/health")
        print("   Health:", st, h)
        if st != 200 or not h.get("cuda"):
            print("   WARNING: Worker unhealthy or CUDA unavailable!", file=sys.stderr)

        print(f"2. Sending try-on inference to {base}/tryon ...")
        st, res = http_json(
            "POST",
            f"{base}/tryon",
            {
                "person_image": to_data_uri(person_path),
                "garment_image": to_data_uri(garment_path),
                "category": "tops",
                "garment_photo_type": "flat-lay",
            },
            token=args.token,
        )
        print("   Status:", st, "Inference seconds:", res.get("inference_seconds"))
        if st != 200 or not res.get("output_image"):
            print("   FAILED:", res, file=sys.stderr)
            return 1
        save_data_uri(res["output_image"], Path(args.out))
        print(f"3. Saved generated image to {args.out}")
        return 0

    if args.site_url:
        base = args.site_url.rstrip("/")
        print(f"1. Checking {base}/api/vton/config ...")
        st, cfg = http_json("GET", f"{base}/api/vton/config")
        print("   Config:", st, cfg)
        if not cfg.get("configured"):
            print("   Backend reports configured=False. Set VTON_GPU_ENDPOINT in server env.", file=sys.stderr)
            return 1

        print(f"2. Sending try-on request to {base}/api/vton/run for product {args.product_id} ...")
        st, res = http_json(
            "POST",
            f"{base}/api/vton/run",
            {
                "mode": "self",
                "productId": args.product_id,
                "photoDataUrl": to_data_uri(person_path),
                "consentAccepted": True,
            },
        )
        print("   Run status:", st, "jobId:", res.get("jobId"), "status:", res.get("status"))
        out_uri = res.get("outputDataUrl")
        if st not in (200, 202) or not out_uri:
            print("   FAILED:", res, file=sys.stderr)
            return 1
        save_data_uri(out_uri, Path(args.out))
        print(f"3. Saved generated image to {args.out}")
        return 0

    print("Specify either --gpu-url or --site-url", file=sys.stderr)
    return 1


if __name__ == "__main__":
    raise SystemExit(main())
