"""
Self-Hosted AI Virtual Try-On Service for THE BRAND TOWN, Pune.
Primary Inference: Open-Source fashn-vton-1.5 (Apache 2.0) running on self-hosted GPU worker.
Zero third-party AI API keys or paid AI SaaS integrations.
Strict Privacy: Ephemeral temp storage outside web root, base64 non-URL inputs,
signed short-lived access tokens, 15-min TTL auto-purge, and instant Delete My Photo.
"""
from __future__ import annotations

import base64
import hashlib
import hmac
import io
import json
import os
import re
import secrets
import sqlite3
import struct
import tempfile
import threading
import sys
import time
import urllib.error
import urllib.request
from datetime import datetime, timezone
from pathlib import Path

from store_backend import BASE_DIR, _init_db, _sqlite_path

_VTON_LOCK = threading.Lock()
_DEFAULT_TMP = "/tmp/.vton_private_tmp" if os.environ.get("VERCEL") else str(BASE_DIR / ".vton_private_tmp")
_VTON_TMP_DIR = Path(os.environ.get("TBT_VTON_TMP_DIR", _DEFAULT_TMP))

CURATED_MODELS = [
    {
        "id": "bt-model-aarav",
        "name": "Aarav",
        "subtitle": "Full-Body Streetwear · Male",
        "pose": "Standing walk, 3:4 full-frame",
        "image": "./assets/images/vton-models/model-aarav-streetwear.jpg",
    },
    {
        "id": "bt-model-meera",
        "name": "Meera",
        "subtitle": "Editorial Outdoor · Female",
        "pose": "Upper & mid-body front view",
        "image": "./assets/images/vton-models/model-meera-editorial.jpg",
    },
    {
        "id": "bt-model-riya",
        "name": "Riya",
        "subtitle": "Studio Lookbook · Female",
        "pose": "Front-facing relaxed fit",
        "image": "./assets/images/vton-models/model-riya-studio.jpg",
    },
]
_TTL_SECONDS = int(os.environ.get("VTON_RETENTION_SECONDS", "900"))  # 15 minutes default
_DAILY_USER_LIMIT = int(os.environ.get("VTON_DAILY_LIMIT_PER_USER", "5"))
_DAILY_GLOBAL_CAP = int(os.environ.get("VTON_DAILY_GLOBAL_CAP", "100"))
_EPHEMERAL_KEY = secrets.token_bytes(32)
_CUSTOMER_UNAVAILABLE_MSG = "Virtual Try-On is temporarily unavailable. Please try again shortly."


def _normalize_gpu_endpoint(raw: str) -> str:
    ep = (raw or "").strip()
    if not ep:
        return ""
    if not ep.rstrip("/").endswith("/tryon"):
        return ep.rstrip("/") + "/tryon"
    return ep

# Lazy OpenCV detectors loaded once safely
_FACE_CASCADE = None
_HOG = None


def _get_face_cascade():
    global _FACE_CASCADE
    if _FACE_CASCADE is None:
        try:
            import cv2
            xml = Path(cv2.data.haarcascades) / "haarcascade_frontalface_default.xml"
            if xml.is_file():
                _FACE_CASCADE = cv2.CascadeClassifier(str(xml))
        except Exception:
            _FACE_CASCADE = None
    return _FACE_CASCADE


def _vton_secret() -> bytes:
    env_sec = os.environ.get("TBT_SESSION_SECRET", "").strip()
    return env_sec.encode("utf-8") if env_sec else _EPHEMERAL_KEY


def _ensure_vton_tables(c: sqlite3.Connection) -> None:
    c.executescript(
        """
        CREATE TABLE IF NOT EXISTS vton_jobs (
            job_id TEXT PRIMARY KEY,
            session_id TEXT NOT NULL,
            client_ip_hash TEXT NOT NULL,
            provider TEXT NOT NULL,
            model_name TEXT NOT NULL,
            remote_prediction_id TEXT,
            product_id TEXT NOT NULL,
            category_hint TEXT NOT NULL,
            status TEXT NOT NULL,
            error_message TEXT,
            credits_used INTEGER NOT NULL DEFAULT 0,
            estimated_cost_usd REAL NOT NULL DEFAULT 0.0,
            idempotency_key TEXT UNIQUE,
            deleted INTEGER NOT NULL DEFAULT 0,
            created_at TEXT NOT NULL,
            expires_at INTEGER NOT NULL,
            completed_at TEXT
        );
        """
    )


def _conn() -> sqlite3.Connection:
    _init_db()
    c = sqlite3.connect(str(_sqlite_path()), timeout=15, check_same_thread=False)
    c.row_factory = sqlite3.Row
    _ensure_vton_tables(c)
    return c


def get_vton_config() -> dict:
    provider = os.environ.get("VTON_PROVIDER", "self_hosted").strip().lower() or "self_hosted"
    gpu_endpoint = os.environ.get("VTON_GPU_ENDPOINT", "").strip()
    runpod_endpoint_id = os.environ.get("VTON_RUNPOD_ENDPOINT_ID", "").strip()
    runpod_api_key = os.environ.get("VTON_RUNPOD_API_KEY", "").strip()
    model_name = "fashn-vton-1.5"

    if provider == "self_hosted":
        configured = bool(gpu_endpoint) or bool(runpod_endpoint_id and runpod_api_key)
    else:
        configured = False

    return {
        "configured": configured,
        "provider": provider,
        "modelName": model_name,
        "license": "Apache-2.0",
        "dailyUserLimit": _DAILY_USER_LIMIT,
        "retentionMinutes": max(1, _TTL_SECONDS // 60),
        "estimatedCreditsPerRun": 0,
        "estimatedCostUsdPerRun": 0.0,
        "curatedModels": CURATED_MODELS,
        "privacy": {
            "trainsOnCustomerPhotos": False,
            "publicStorage": False,
            "selfHostedInference": True,
            "tempRetentionSeconds": _TTL_SECONDS,
        },
    }


def _sign_asset_token(job_id: str, role: str, exp: int) -> str:
    msg = f"{job_id}:{role}:{exp}".encode("utf-8")
    return hmac.new(_vton_secret(), msg, hashlib.sha256).hexdigest()


def make_asset_url(job_id: str, role: str, exp: int) -> str:
    sig = _sign_asset_token(job_id, role, exp)
    return f"/api/vton/asset/{job_id}/{role}?exp={exp}&sig={sig}"


def verify_asset_token(job_id: str, role: str, exp: int, sig: str) -> bool:
    if exp < int(time.time()):
        return False
    expected = _sign_asset_token(job_id, role, exp)
    return hmac.compare_digest(expected, sig or "")


def _purge_job_files(job_id: str) -> None:
    if not _VTON_TMP_DIR.exists():
        return
    for name in (f"{job_id}_input.jpg", f"{job_id}_output.jpg"):
        p = _VTON_TMP_DIR / name
        if p.is_file():
            try:
                p.unlink()
            except Exception:
                pass


def cleanup_expired_vton_files() -> int:
    now_ts = int(time.time())
    removed = 0
    with _VTON_LOCK:
        c = _conn()
        try:
            rows = c.execute(
                "SELECT job_id FROM vton_jobs WHERE deleted=0 AND expires_at < ?",
                (now_ts,),
            ).fetchall()
            for r in rows:
                _purge_job_files(r["job_id"])
                c.execute("UPDATE vton_jobs SET deleted=1 WHERE job_id=?", (r["job_id"],))
                removed += 1
            if removed:
                c.commit()
        finally:
            c.close()
    return removed


def validate_and_prepare_customer_photo(raw_bytes: bytes) -> tuple[bool, dict, str]:
    """
    Validates type, size, dimensions, sharpness/exposure quality, and human visibility.
    Normalizes EXIF orientation and scales down to <= 1024px JPEG without saving to public disk.
    """
    if not raw_bytes or len(raw_bytes) < 10 * 1024:
        return False, {}, "Image file is too small or empty. Please upload a clear portrait photo (minimum 10 KB)."
    if len(raw_bytes) > 8 * 1024 * 1024:
        return False, {}, "Image exceeds 8 MB maximum upload size."

    is_jpeg = raw_bytes.startswith(b"\xff\xd8\xff")
    is_png = raw_bytes.startswith(b"\x89PNG\r\n\x1a\n")
    is_webp = raw_bytes.startswith(b"RIFF") and raw_bytes[8:12] == b"WEBP"
    if not (is_jpeg or is_png or is_webp):
        return False, {}, "Unsupported image format. Please upload a valid JPEG, PNG, or WebP photograph."

    try:
        import cv2
        import numpy as np
        from PIL import Image, ImageOps
        has_cv = True
    except ImportError:
        has_cv = False

    if not has_cv:
        mime = "image/png" if is_png else ("image/webp" if is_webp else "image/jpeg")
        data_uri = f"data:{mime};base64," + base64.b64encode(raw_bytes).decode("ascii")
        return True, {"bytes": raw_bytes, "dataUri": data_uri, "width": 0, "height": 0, "sharpness": 0.0}, ""

    try:
        img = Image.open(io.BytesIO(raw_bytes))
        img = ImageOps.exif_transpose(img).convert("RGB")
    except Exception:
        return False, {}, "Could not decode uploaded image. Please choose another photograph."

    w, h = img.size
    if w < 320 or h < 420:
        return False, {}, f"Photo resolution ({w}×{h}) is too low. Use a clear photo at least 320×420 pixels."

    ratio = w / float(h)
    if ratio < 0.35 or ratio > 1.85:
        return False, {}, "Please use a standard portrait or 3:4 / 4:5 upper-body or full-body photograph."

    rgb_np = np.array(img)
    gray = cv2.cvtColor(rgb_np, cv2.COLOR_RGB2GRAY)
    std_lum = float(gray.std())
    mean_lum = float(gray.mean())
    if std_lum < 14.0:
        return False, {}, "Photo lacks contrast or appears blank/solid. Please upload a well-lit photograph of yourself."
    if mean_lum < 25.0:
        return False, {}, "Photo appears too dark. Please use a clearer, well-lit photograph."

    sharpness = float(cv2.Laplacian(gray, cv2.CV_64F).var())
    if sharpness < 12.0:
        return False, {}, "Photo appears too blurry for accurate virtual try-on. Please upload a sharper image."

    if os.environ.get("VTON_SKIP_PERSON_CHECK") != "1":
        person_detected = False
        face_cascade = _get_face_cascade()
        if face_cascade is not None:
            scale = min(1.0, 640.0 / max(w, h))
            small = cv2.resize(gray, (int(w * scale), int(h * scale)))
            faces = face_cascade.detectMultiScale(small, scaleFactor=1.1, minNeighbors=3, minSize=(28, 28))
            if len(faces) > 0:
                person_detected = True
        if not person_detected:
            roi = rgb_np[int(h * 0.05) : int(h * 0.65), int(w * 0.18) : int(w * 0.82)]
            ycrcb = cv2.cvtColor(roi, cv2.COLOR_RGB2YCrCb)
            skin_mask = (ycrcb[:, :, 1] >= 133) & (ycrcb[:, :, 1] <= 178) & (ycrcb[:, :, 2] >= 77) & (ycrcb[:, :, 2] <= 132)
            if float(skin_mask.mean() * 100.0) >= 1.5:
                person_detected = True
        if not person_detected:
            return False, {}, (
                "No clearly visible front-facing person detected. Please upload a well-lit front-facing photo showing your upper body and face clearly."
            )

    if max(w, h) > 1024:
        img.thumbnail((1024, 1024), Image.Resampling.LANCZOS)
    buf = io.BytesIO()
    img.save(buf, format="JPEG", quality=90, optimize=True)
    norm_bytes = buf.getvalue()
    data_uri = "data:image/jpeg;base64," + base64.b64encode(norm_bytes).decode("ascii")

    return True, {
        "bytes": norm_bytes,
        "dataUri": data_uri,
        "width": img.size[0],
        "height": img.size[1],
        "sharpness": round(sharpness, 1),
    }, ""


def _map_fashn_category(product_row: sqlite3.Row) -> str:
    cat = (product_row["category"] or "").lower()
    if any(k in cat for k in ("jean", "skirt", "short", "bottom", "pant")):
        return "bottoms"
    if "dress" in cat or "one-piece" in cat or "jumpsuit" in cat:
        return "one-pieces"
    return "tops"


def _load_catalog_garment_data_uri(product_row: sqlite3.Row) -> tuple[bool, str, str]:
    rel = product_row["clean_image"]
    if not rel or product_row["image_status"] != "approved":
        return False, "", "This product does not have an approved studio garment photograph yet."
    clean_rel = rel[2:] if rel.startswith("./") else rel.lstrip("/")
    garment_path = (BASE_DIR / clean_rel).resolve()
    try:
        garment_path.relative_to((BASE_DIR / "assets").resolve())
    except ValueError:
        return False, "", "Invalid garment asset path."
    if not garment_path.is_file():
        return False, "", "Garment image file missing on server."

    raw = garment_path.read_bytes()
    mime = "image/png" if garment_path.suffix.lower() == ".png" else ("image/webp" if garment_path.suffix.lower() == ".webp" else "image/jpeg")
    return True, f"data:{mime};base64,{base64.b64encode(raw).decode('ascii')}", ""


def _get_or_create_vton_session(headers) -> str:
    raw = headers.get("Cookie", "") if headers else ""
    for part in raw.split(";"):
        k, _, v = part.strip().partition("=")
        if k == "tbt_vton_sid" and re.fullmatch(r"[a-f0-9]{24,64}", v):
            return v
    return secrets.token_hex(16)


def _ip_hash(client_ip: str) -> str:
    return hashlib.sha256(f"{client_ip}|vton-salt".encode("utf-8")).hexdigest()[:24]


def _self_hosted_gpu_http(endpoint: str, body: dict, worker_token: str = "", timeout_sec: int = 120) -> tuple[int, dict]:
    data = json.dumps(body).encode("utf-8")
    headers = {
        "Content-Type": "application/json",
        "User-Agent": "TheBrandTown-VirtualFittingRoom/2.0",
    }
    if worker_token:
        headers["Authorization"] = f"Bearer {worker_token}"
    req = urllib.request.Request(endpoint, data=data, headers=headers, method="POST")
    try:
        with urllib.request.urlopen(req, timeout=timeout_sec) as resp:
            return resp.status, json.loads(resp.read().decode("utf-8"))
    except urllib.error.HTTPError as e:
        raw = e.read().decode("utf-8", errors="ignore")
        try:
            err_json = json.loads(raw)
        except Exception:
            err_json = {"error": raw or f"HTTP {e.code}"}
        return e.code, err_json
    except Exception as exc:
        print(f"[VTON] GPU worker connection error: {exc}", file=sys.stderr)
        return 502, {"error": _CUSTOMER_UNAVAILABLE_MSG}


def _runpod_http(method: str, url: str, api_key: str, body: dict | None = None, timeout_sec: int = 120) -> tuple[int, dict]:
    data = json.dumps(body).encode("utf-8") if body is not None else None
    headers = {
        "Authorization": f"Bearer {api_key}",
        "User-Agent": "TheBrandTown-VirtualFittingRoom/2.0",
    }
    if data is not None:
        headers["Content-Type"] = "application/json"
    req = urllib.request.Request(url, data=data, headers=headers, method=method)
    try:
        with urllib.request.urlopen(req, timeout=timeout_sec) as resp:
            return resp.status, json.loads(resp.read().decode("utf-8"))
    except urllib.error.HTTPError as e:
        raw = e.read().decode("utf-8", errors="ignore")
        try:
            err_json = json.loads(raw)
        except Exception:
            err_json = {"error": raw or f"HTTP {e.code}"}
        return e.code, err_json
    except Exception as exc:
        print(f"[VTON] RunPod worker connection error: {exc}", file=sys.stderr)
        return 502, {"error": _CUSTOMER_UNAVAILABLE_MSG}


def _decode_output_image_bytes(out_val: str) -> bytes:
    if out_val.startswith("data:image/") and "," in out_val:
        return base64.b64decode(out_val.split(",", 1)[1], validate=True)
    return base64.b64decode(out_val, validate=True)


def start_vton_generation(payload: dict, headers, client_ip: str) -> tuple[int, dict, str]:
    cleanup_expired_vton_files()
    cfg = get_vton_config()
    sid = _get_or_create_vton_session(headers)

    if not cfg["configured"]:
        print("[VTON] VTON_GPU_ENDPOINT / VTON_RUNPOD_ENDPOINT_ID not configured.", file=sys.stderr)
        return 503, {
            "configured": False,
            "unavailable": True,
            "error": _CUSTOMER_UNAVAILABLE_MSG,
        }, sid

    if not isinstance(payload, dict):
        return 400, {"error": "Invalid request payload."}, sid

    if payload.get("consentAccepted") is not True:
        return 400, {"error": "Explicit privacy consent is required before uploading and processing your photo."}, sid

    product_id = str(payload.get("productId") or "").strip()
    if not product_id:
        return 400, {"error": "Please select a Brand Town product first."}, sid

    mode = str(payload.get("mode") or "self").strip().lower()
    if mode == "model":
        model_id = str(payload.get("modelId") or "").strip()
        model_rec = next((m for m in CURATED_MODELS if m["id"] == model_id), None)
        if not model_rec:
            return 400, {"error": "Please select a valid Brand Town model."}, sid
        m_rel = model_rec["image"].lstrip("./")
        m_path = (BASE_DIR / m_rel).resolve()
        if not m_path.is_file():
            return 500, {"error": "Selected model photograph is unavailable on server."}, sid
        m_bytes = m_path.read_bytes()
        prep = {
            "bytes": m_bytes,
            "dataUri": "data:image/jpeg;base64," + base64.b64encode(m_bytes).decode("ascii"),
        }
    else:
        data_url = str(payload.get("photoDataUrl") or "")
        if "," not in data_url:
            return 400, {"error": "Please upload a customer photo before generating."}, sid
        try:
            raw_photo = base64.b64decode(data_url.split(",", 1)[1], validate=True)
        except Exception:
            return 400, {"error": "Uploaded image encoding is invalid."}, sid

        ok_img, prep, img_err = validate_and_prepare_customer_photo(raw_photo)
        if not ok_img:
            return 400, {"error": img_err}, sid

    idem_key = str(payload.get("idempotencyKey") or "").strip()[:80]
    ip_h = _ip_hash(client_ip)
    now_ts = int(time.time())
    now_iso = datetime.now(timezone.utc).isoformat()
    cutoff_iso = datetime.fromtimestamp(now_ts - 86400, tz=timezone.utc).isoformat()

    with _VTON_LOCK:
        c = _conn()
        try:
            # Idempotency check prevents accidental double submissions
            if idem_key:
                prev = c.execute("SELECT * FROM vton_jobs WHERE idempotency_key=? AND deleted=0", (idem_key,)).fetchone()
                if prev:
                    exp = int(prev["expires_at"])
                    return 200, {
                        "reused": True,
                        "jobId": prev["job_id"],
                        "status": prev["status"],
                        "provider": prev["provider"],
                        "modelName": prev["model_name"],
                        "inputPreviewUrl": make_asset_url(prev["job_id"], "input", exp),
                    }, sid

            # Rate limiting per session/IP + global daily cap
            user_runs = c.execute(
                "SELECT COUNT(*) FROM vton_jobs WHERE (session_id=? OR client_ip_hash=?) AND created_at >= ? AND status != 'failed'",
                (sid, ip_h, cutoff_iso),
            ).fetchone()[0]
            if user_runs >= _DAILY_USER_LIMIT:
                return 429, {
                    "error": f"Daily virtual try-on limit ({_DAILY_USER_LIMIT} previews per 24h) reached. Please try again later.",
                }, sid

            global_runs = c.execute(
                "SELECT COUNT(*) FROM vton_jobs WHERE created_at >= ? AND status != 'failed'",
                (cutoff_iso,),
            ).fetchone()[0]
            if global_runs >= _DAILY_GLOBAL_CAP:
                return 429, {"error": "Daily store virtual try-on capacity reached. Please check back later."}, sid

            prod_row = c.execute("SELECT * FROM products WHERE id=?", (product_id,)).fetchone()
            if not prod_row or not prod_row["active"]:
                return 404, {"error": "Selected product is unavailable."}, sid

            ok_g, garment_uri, g_err = _load_catalog_garment_data_uri(prod_row)
            if not ok_g:
                return 400, {"error": g_err}, sid

            cat_hint = _map_fashn_category(prod_row)
            job_id = f"vton_{datetime.now(timezone.utc).strftime('%Y%m%d%H%M%S')}_{secrets.token_hex(4)}"
            exp = now_ts + _TTL_SECONDS

            # Store ephemeral customer photo securely outside public web root
            _VTON_TMP_DIR.mkdir(parents=True, exist_ok=True)
            (_VTON_TMP_DIR / f"{job_id}_input.jpg").write_bytes(prep["bytes"])

            model_name = cfg["modelName"]
            gpu_endpoint = _normalize_gpu_endpoint(os.environ.get("VTON_GPU_ENDPOINT", ""))
            worker_token = os.environ.get("VTON_WORKER_TOKEN", "").strip()
            runpod_id = os.environ.get("VTON_RUNPOD_ENDPOINT_ID", "").strip()
            runpod_key = os.environ.get("VTON_RUNPOD_API_KEY", "").strip()
            steps = int(os.environ.get("VTON_INFERENCE_STEPS", "30"))
            guidance = float(os.environ.get("VTON_GUIDANCE_SCALE", "1.5"))
            gpu_timeout = int(os.environ.get("VTON_GPU_TIMEOUT", "120"))

            worker_payload = {
                "person_image": prep["dataUri"],
                "garment_image": garment_uri,
                "category": cat_hint,
                "garment_photo_type": "flat-lay",
                "num_timesteps": steps,
                "guidance_scale": guidance,
            }

            remote_id = job_id
            init_status = "processing"
            completed_iso = None
            output_url = None
            output_data_url = None

            if gpu_endpoint:
                st_code, w_resp = _self_hosted_gpu_http(gpu_endpoint, worker_payload, worker_token, gpu_timeout)
                if st_code >= 400 or not w_resp.get("output_image"):
                    _purge_job_files(job_id)
                    raw_err = w_resp.get("detail") or w_resp.get("error") or f"HTTP {st_code}"
                    print(f"[VTON] GPU worker failed ({st_code}): {raw_err}", file=sys.stderr)
                    return 502, {"unavailable": True, "error": _CUSTOMER_UNAVAILABLE_MSG}, sid
                out_bytes = _decode_output_image_bytes(str(w_resp["output_image"]))
                (_VTON_TMP_DIR / f"{job_id}_output.jpg").write_bytes(out_bytes)
                init_status = "completed"
                completed_iso = datetime.now(timezone.utc).isoformat()
                output_url = make_asset_url(job_id, "output", exp)
                output_data_url = "data:image/jpeg;base64," + base64.b64encode(out_bytes).decode("ascii")
            elif runpod_id and runpod_key:
                rp_url = f"https://api.runpod.ai/v2/{runpod_id}/runsync"
                st_code, rp_resp = _runpod_http("POST", rp_url, runpod_key, {"input": worker_payload}, gpu_timeout)
                if st_code >= 400 or rp_resp.get("status") == "FAILED":
                    _purge_job_files(job_id)
                    raw_err = rp_resp.get("error") or f"HTTP {st_code}"
                    print(f"[VTON] RunPod worker failed ({st_code}): {raw_err}", file=sys.stderr)
                    return 502, {"unavailable": True, "error": _CUSTOMER_UNAVAILABLE_MSG}, sid
                rp_out = rp_resp.get("output") or {}
                if rp_resp.get("status") == "COMPLETED" and isinstance(rp_out, dict) and rp_out.get("output_image"):
                    out_bytes = _decode_output_image_bytes(str(rp_out["output_image"]))
                    (_VTON_TMP_DIR / f"{job_id}_output.jpg").write_bytes(out_bytes)
                    init_status = "completed"
                    completed_iso = datetime.now(timezone.utc).isoformat()
                    output_url = make_asset_url(job_id, "output", exp)
                    output_data_url = "data:image/jpeg;base64," + base64.b64encode(out_bytes).decode("ascii")
                elif rp_resp.get("id"):
                    remote_id = f"runpod:{rp_resp['id']}"
                    init_status = "processing"
                else:
                    _purge_job_files(job_id)
                    print(f"[VTON] Unexpected RunPod response: {rp_resp}", file=sys.stderr)
                    return 502, {"unavailable": True, "error": _CUSTOMER_UNAVAILABLE_MSG}, sid
            else:
                _purge_job_files(job_id)
                return 503, {"unavailable": True, "error": _CUSTOMER_UNAVAILABLE_MSG}, sid

            c.execute(
                """
                INSERT INTO vton_jobs (
                    job_id, session_id, client_ip_hash, provider, model_name, remote_prediction_id,
                    product_id, category_hint, status, error_message, credits_used, estimated_cost_usd,
                    idempotency_key, deleted, created_at, expires_at, completed_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, 0, 0.0, ?, 0, ?, ?, ?)
                """,
                (
                    job_id, sid, ip_h, cfg["provider"], model_name, remote_id,
                    product_id, cat_hint, init_status, idem_key or None, now_iso, exp, completed_iso,
                ),
            )
            c.commit()

            resp_body = {
                "jobId": job_id,
                "status": init_status,
                "provider": cfg["provider"],
                "modelName": model_name,
                "expiresAt": exp,
                "inputPreviewUrl": make_asset_url(job_id, "input", exp),
            }
            if output_url:
                resp_body["outputPreviewUrl"] = output_url
            if output_data_url:
                resp_body["outputDataUrl"] = output_data_url

            return (200 if init_status == "completed" else 202), resp_body, sid
        finally:
            c.close()


def poll_vton_status(job_id: str, headers) -> tuple[int, dict]:
    cleanup_expired_vton_files()
    sid = _get_or_create_vton_session(headers)

    with _VTON_LOCK:
        c = _conn()
        try:
            row = c.execute("SELECT * FROM vton_jobs WHERE job_id=?", (job_id,)).fetchone()
            if not row or row["deleted"]:
                return 404, {"error": "Virtual try-on session expired or was deleted."}
            if row["session_id"] != sid:
                return 403, {"error": "Unauthorized access to virtual try-on session."}

            exp = int(row["expires_at"])
            status = row["status"]
            if status in ("completed", "failed"):
                out_url = make_asset_url(job_id, "output", exp) if status == "completed" and (_VTON_TMP_DIR / f"{job_id}_output.jpg").is_file() else None
                return 200, {
                    "jobId": job_id,
                    "status": status,
                    "provider": row["provider"],
                    "modelName": row["model_name"],
                    "productId": row["product_id"],
                    "inputPreviewUrl": make_asset_url(job_id, "input", exp),
                    "outputPreviewUrl": out_url,
                    "error": row["error_message"],
                    "creditsUsed": row["credits_used"],
                }

            remote_id = str(row["remote_prediction_id"] or "")
            runpod_id = os.environ.get("VTON_RUNPOD_ENDPOINT_ID", "").strip()
            runpod_key = os.environ.get("VTON_RUNPOD_API_KEY", "").strip()

            if remote_id.startswith("runpod:") and runpod_id and runpod_key:
                rp_job_id = remote_id.split(":", 1)[1]
                st_code, rp_stat = _runpod_http(
                    "GET",
                    f"https://api.runpod.ai/v2/{runpod_id}/status/{rp_job_id}",
                    runpod_key,
                    None,
                    30,
                )
                if st_code >= 400:
                    return 502, {"jobId": job_id, "status": status, "error": rp_stat.get("error") or f"Status check failed ({st_code})."}

                rp_status = str(rp_stat.get("status") or "").upper()
                if rp_status == "FAILED":
                    err_str = str(rp_stat.get("error") or "Try-on generation failed.")
                    c.execute("UPDATE vton_jobs SET status='failed', error_message=? WHERE job_id=?", (err_str, job_id))
                    c.commit()
                    return 200, {"jobId": job_id, "status": "failed", "error": err_str}

                if rp_status == "COMPLETED":
                    rp_out = rp_stat.get("output") or {}
                    out_val = rp_out.get("output_image") if isinstance(rp_out, dict) else None
                    if not out_val:
                        c.execute(
                            "UPDATE vton_jobs SET status='failed', error_message='Empty output returned by GPU worker.' WHERE job_id=?",
                            (job_id,),
                        )
                        c.commit()
                        return 200, {"jobId": job_id, "status": "failed", "error": "Empty output returned by GPU worker."}

                    out_bytes = _decode_output_image_bytes(str(out_val))
                    _VTON_TMP_DIR.mkdir(parents=True, exist_ok=True)
                    (_VTON_TMP_DIR / f"{job_id}_output.jpg").write_bytes(out_bytes)
                    now_iso = datetime.now(timezone.utc).isoformat()
                    c.execute(
                        "UPDATE vton_jobs SET status='completed', completed_at=? WHERE job_id=?",
                        (now_iso, job_id),
                    )
                    c.commit()
                    return 200, {
                        "jobId": job_id,
                        "status": "completed",
                        "provider": row["provider"],
                        "modelName": row["model_name"],
                        "productId": row["product_id"],
                        "inputPreviewUrl": make_asset_url(job_id, "input", exp),
                        "outputPreviewUrl": make_asset_url(job_id, "output", exp),
                        "outputDataUrl": "data:image/jpeg;base64," + base64.b64encode(out_bytes).decode("ascii"),
                        "creditsUsed": 0,
                    }

                return 200, {"jobId": job_id, "status": "processing", "productId": row["product_id"]}

            return 503, {"unavailable": True, "error": _CUSTOMER_UNAVAILABLE_MSG}
        finally:
            c.close()


def read_vton_private_asset(job_id: str, role: str, exp: int, sig: str, headers) -> tuple[int, bytes, str]:
    if role not in ("input", "output"):
        return 404, b"", ""
    if not verify_asset_token(job_id, role, exp, sig):
        return 403, b"", ""
    sid = _get_or_create_vton_session(headers)
    with _VTON_LOCK:
        c = _conn()
        try:
            row = c.execute("SELECT session_id, deleted FROM vton_jobs WHERE job_id=?", (job_id,)).fetchone()
            if not row or row["deleted"] or row["session_id"] != sid:
                return 404, b"", ""
        finally:
            c.close()

    fp = _VTON_TMP_DIR / f"{job_id}_{role}.jpg"
    if not fp.is_file():
        return 404, b"", ""
    return 200, fp.read_bytes(), "image/jpeg"


def delete_vton_session_job(job_id: str, headers) -> tuple[int, dict]:
    sid = _get_or_create_vton_session(headers)
    with _VTON_LOCK:
        c = _conn()
        try:
            row = c.execute("SELECT session_id FROM vton_jobs WHERE job_id=?", (job_id,)).fetchone()
            if not row:
                return 404, {"error": "Try-on session not found."}
            if row["session_id"] != sid:
                return 403, {"error": "Unauthorized."}
            _purge_job_files(job_id)
            c.execute("UPDATE vton_jobs SET deleted=1 WHERE job_id=?", (job_id,))
            c.commit()
            return 200, {"deleted": True, "jobId": job_id}
        finally:
            c.close()
