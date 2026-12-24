# Self-Hosted AI Virtual Try-On (`fashn-vton-1.5`) — GPU Deployment Guide

The Brand Town Virtual Fitting Room uses the open-source **`fashn-AI/fashn-vton-1.5`** model (**Apache 2.0 license**, commercial e-commerce use permitted) running on your own GPU worker — **zero third-party AI API keys or per-seat AI SaaS subscriptions required**.

---

## 1. Hardware & VRAM Requirements

| Tier | GPU Examples | VRAM | Expected Latency | Notes |
| --- | --- | --- | --- | --- |
| **Minimum** | NVIDIA RTX 3060 / 4060 / T4 | 8–16 GB | ~15–30 s / image | `bfloat16` recommended on Ampere+ GPUs |
| **Recommended** | NVIDIA L4 / RTX 4060 Ti 16GB / RTX 3090 / A10G | 16–24 GB | ~8–15 s / image | Comfortable headroom for concurrent requests |

- **Disk**: ~6–8 GB free for PyTorch + `fashn-vton-1.5` weights (~2 GB) + DWPose ONNX files.
- **Privacy**: Customer photos are processed **strictly in memory** on the GPU worker (no persistent disk writes on the GPU node), and temporary input/output files on the web backend are stored outside the public web root with a 15-minute TTL auto-purge and instant **Delete My Photo** support.

---

## 2. Environment Variables (Web Backend / Vercel)

Set these in `.env` (local `server.py`) or **Vercel Project Settings → Environment Variables**:

| Variable | Required | Default | Description |
| --- | --- | --- | --- |
| `VTON_PROVIDER` | Yes | `self_hosted` | Selects the self-hosted GPU pipeline |
| `VTON_GPU_ENDPOINT` | Yes (HTTP mode) | — | Full URL to your GPU worker `/tryon` endpoint (e.g. `https://vton-gpu.yourdomain.com/tryon` or `http://127.0.0.1:8000/tryon`) |
| `VTON_WORKER_TOKEN` | Recommended | `""` | Shared secret bearer token sent as `Authorization: Bearer <token>` between your web backend and GPU worker |
| `VTON_INFERENCE_STEPS` | No | `30` | Diffusion steps (`20` = faster, `30` = balanced, `50` = highest quality) |
| `VTON_GUIDANCE_SCALE` | No | `1.5` | Classifier-free guidance scale |
| `VTON_GPU_TIMEOUT` | No | `120` | Request timeout in seconds |
| `VTON_RETENTION_SECONDS` | No | `900` | Ephemeral photo TTL (default 15 minutes) |
| `VTON_DAILY_LIMIT_PER_USER` | No | `5` | Per-session / IP 24h try-on limit |
| `VTON_DAILY_GLOBAL_CAP` | No | `100` | Store-wide 24h try-on cap |

*(Optional RunPod Serverless mode: instead of `VTON_GPU_ENDPOINT`, you may set `VTON_RUNPOD_ENDPOINT_ID` and `VTON_RUNPOD_API_KEY`.)*

---

## 3. Deployment Options

### Option A: Local RTX GPU + Free Cloudflare Tunnel (\$0/month cloud GPU cost)

1. On your Windows/Linux machine with an NVIDIA GPU (CUDA 12.1+):
   ```bash
   cd gpu_worker
   python3 -m venv .venv && source .venv/bin/activate
   pip install torch torchvision --index-url https://download.pytorch.org/whl/cu121
   git clone --depth 1 https://github.com/fashn-AI/fashn-vton-1.5.git /tmp/fashn-vton-1.5
   pip install -e /tmp/fashn-vton-1.5
   python /tmp/fashn-vton-1.5/scripts/download_weights.py --weights-dir ./weights
   pip install -r requirements.txt
   ```
2. Start the worker:
   ```bash
   export VTON_WORKER_TOKEN="replace-with-random-secret"
   export VTON_WEIGHTS_DIR="./weights"
   uvicorn server:app --host 0.0.0.0 --port 8000 --workers 1
   ```
3. Verify health:
   ```bash
   curl http://127.0.0.1:8000/health
   ```
4. Expose securely to Vercel using Cloudflare Tunnel:
   ```bash
   cloudflared tunnel --url http://127.0.0.1:8000
   ```
   Set `VTON_GPU_ENDPOINT=https://<your-tunnel-url>/tryon` and `VTON_WORKER_TOKEN=<your-secret>` in Vercel.

---

### Option B: Cloud GPU VM (Docker)

1. Build and run `gpu_worker/Dockerfile` on any NVIDIA GPU VM (AWS `g4dn.xlarge`, GCP `g2-standard-4`, RunPod Pod, Vast.ai):
   ```bash
   docker build -t tbt-vton-worker ./gpu_worker
   docker run --gpus all -p 8000:8000 \
     -e VTON_WORKER_TOKEN="replace-with-random-secret" \
     tbt-vton-worker
   ```
2. Put HTTPS (Caddy / Nginx / Cloudflare) in front of port `8000`, and set `VTON_GPU_ENDPOINT=https://vton-gpu.yourdomain.com/tryon`.

---

### Option C: RunPod Serverless (Scale-to-Zero)

1. Build and push `gpu_worker/Dockerfile` overriding CMD to `python runpod_handler.py` (or use `CMD ["python", "runpod_handler.py"]`).
2. Create a RunPod Serverless endpoint with an **L4 (24 GB)** or **RTX 4090 / A10G** GPU template and minimum workers `0`.
3. Set `VTON_RUNPOD_ENDPOINT_ID` and `VTON_RUNPOD_API_KEY` in Vercel Environment Variables.

---

## 4. Expected Hosting Costs

| Deployment | Idle Cost | Active Cost | Best For |
| --- | --- | --- | --- |
| **Local RTX GPU + Cloudflare Tunnel** | **\$0/mo** | Electricity only | Store-owned hardware, zero cloud bills |
| **RunPod Serverless (L4 / A10G)** | **\$0/mo** | ~\$0.005–\$0.015 per try-on | Low-to-medium traffic, pay only per generation |
| **Dedicated Cloud VM (AWS T4 / GCP L4)** | ~\$380–\$500/mo | Included | High-volume production with zero cold starts |
