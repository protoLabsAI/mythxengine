# PixelGen

Pixel art generation microservice — SDXL + Lightning LoRA + Tiny VAE + pixel cleanup.

Generates pixel art from text prompts in ~0.5s end-to-end (0.25s generation + 0.3s cleanup) on an NVIDIA GPU with 8GB+ VRAM.

## Quick Start

```bash
# Docker (recommended)
docker compose up -d

# Or native
pip install -e .
CUDA_VISIBLE_DEVICES=1 pixelgen
```

Service runs on port **7863**. First request takes ~4s to load the model, subsequent requests are fast.

## Docker

```bash
# Default: GPU 1, mounts host model cache
docker compose up -d

# Custom GPU
NVIDIA_VISIBLE_DEVICES=0 docker compose up -d

# Custom model cache location
HF_HOME=/path/to/huggingface docker compose up -d

# Build only
docker build -t pixelgen .
```

Models are mounted from the host to avoid re-downloading (~7GB SDXL base). On first run, Tiny VAE (~10MB) and Lightning LoRA (~400MB) download automatically.

## API

### `POST /generate`

Generate pixel art from a text prompt. Returns PNG image bytes.

```bash
curl -X POST http://localhost:7863/generate \
  -H "Content-Type: application/json" \
  -d '{
    "prompt": "a medieval castle on a cliff at sunset, 16-bit pixel art",
    "width": 1024,
    "height": 768
  }' \
  --output castle.png
```

**Request body:**

| Field | Type | Default | Description |
|-------|------|---------|-------------|
| `prompt` | string | required | Text prompt |
| `negative_prompt` | string | `null` | What to avoid |
| `width` | int | `1024` | Output width |
| `height` | int | `768` | Output height |
| `steps` | int | `4` | Inference steps (4 for Lightning) |
| `cfg_scale` | float | `1.5` | Guidance scale (1.5 for Lightning) |
| `seed` | int | `null` | Random seed (null = random) |
| `pixel_cleanup` | bool | `true` | Run pixel art cleanup pipeline |
| `reduce_palette` | bool | `true` | Reduce to optimal color palette |
| `max_colors` | int | `64` | Max colors for palette detection |
| `upscale_factor` | int | `4` | Nearest-neighbor upscale after cleanup |

**Response:** PNG image with metadata headers:

| Header | Description |
|--------|-------------|
| `X-Seed` | Seed used for generation |
| `X-Generation-Time-Ms` | SDXL inference time |
| `X-Cleanup-Time-Ms` | Pixel cleanup time |
| `X-Native-Size` | Detected native pixel dimensions (e.g. `341x256`) |
| `X-Palette-Colors` | Number of colors after palette reduction |

### `POST /cleanup`

Run pixel cleanup on an uploaded image (no generation).

```bash
curl -X POST http://localhost:7863/cleanup \
  -F "image=@input.png" \
  -F "upscale_factor=4" \
  --output cleaned.png
```

### `GET /health`

```bash
curl http://localhost:7863/health
# {"status": "ok", "model_loaded": true, "device": "cuda"}
```

## Integration with mythxengine

Set `PIXELGEN_URL` for the imagegen WebSocket service to route generation through this microservice:

```bash
# In the imagegen service environment
PIXELGEN_URL=http://pixelgen:7863

# Or if running on the same host outside Docker
PIXELGEN_URL=http://localhost:7863
```

When `PIXELGEN_URL` is set, the imagegen service becomes a thin WebSocket→HTTP bridge. When unset, it falls back to its in-process SDXL pipeline.

## Pipeline Optimizations

| Optimization | Impact |
|-------------|--------|
| **Tiny VAE** (`madebyollin/taesdxl`) | ~10x faster decode, invisible quality loss for pixel art |
| **Fused Lightning LoRA** | 4-step generation (~0.25s), weights baked into UNet |
| **No attention slicing** | Native SDPA on modern GPUs (slicing is a slow fallback) |
| **channels_last memory format** | Faster convolutions on NVIDIA |
| **BOX downscale** | PIL C implementation replaces per-tile Python loop (~2ms vs ~2s) |
| **Early-stopping palette detection** | 30% downsample + stop at 3% ROC (~0.3s vs ~5s) |

## Environment Variables

| Variable | Default | Description |
|----------|---------|-------------|
| `HF_HOME` | `/mnt/models/huggingface` | HuggingFace cache directory |
| `SYSTEM_LORA_DIR` | `/mnt/data/models-cold/system_loras` | Lightning LoRA storage |
| `MODEL_ID` | `stabilityai/stable-diffusion-xl-base-1.0` | SDXL base model |
| `DEVICE` | `cuda` | PyTorch device |
| `NVIDIA_VISIBLE_DEVICES` | `1` | GPU to use (Docker) |
