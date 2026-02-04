# Image Generation Service

SDXL + LoRA image generation WebSocket service for mythxengine.

## Overview

This service connects as a WebSocket client to the Node.js server and processes image generation requests. It supports:

- **txt2img**: Generate images from text prompts
- **img2img**: Generate variations from existing images
- **LoRA support**: Fine-tuned styles (fantasy, sci-fi, horror)
- **Progress streaming**: Real-time progress updates via WebSocket
- **Cancellation**: Cancel requests mid-generation

## Requirements

- Python 3.10+
- NVIDIA GPU with 12GB+ VRAM (RTX 3060 minimum)
- CUDA 12.1+

## Development Setup

```bash
# Create virtual environment
python -m venv .venv
source .venv/bin/activate  # or .venv\Scripts\activate on Windows

# Install dependencies
pip install -e ".[dev]"

# Run tests
pytest

# Run service
python -m imagegen.main
```

## Docker Setup

```bash
# Build image
docker build -t mythxengine-imagegen .

# Run with GPU support
docker run --gpus all -e WS_URL=ws://host.docker.internal:3000/ws/service/imagegen mythxengine-imagegen
```

## Environment Variables

| Variable | Default | Description |
|----------|---------|-------------|
| `WS_URL` | `ws://localhost:3000/ws/service/imagegen` | Node.js WebSocket server URL |
| `PAYLOAD_URL` | `http://localhost:3000` | PayloadCMS base URL |
| `PAYLOAD_API_KEY` | - | PayloadCMS API key for uploads (required) |
| `SERVICE_AUTH_TOKEN` | - | Token for authenticating with the WebSocket server |
| `MODEL_ID` | `stabilityai/stable-diffusion-xl-base-1.0` | HuggingFace model identifier |
| `REFINER_ID` | `stabilityai/stable-diffusion-xl-refiner-1.0` | HuggingFace refiner model identifier |
| `MODEL_CACHE_DIR` | `./models/sdxl` | Local directory for caching downloaded model files |
| `LORA_DIR` | `./models/loras` | Directory for LoRA weights |
| `MAX_QUEUE_SIZE` | `5` | Maximum pending requests |
| `USE_TORCH_COMPILE` | `true` | Enable torch.compile optimization |
| `USE_FP16` | `true` | Enable FP16 (half precision) model weights for reduced VRAM |

**Note on model paths:**
- `MODEL_ID` is the HuggingFace model identifier used to download the model
- `MODEL_CACHE_DIR` is the local filesystem path where model files are cached; this is useful for pre-populating models in Docker builds or reusing cached weights across container restarts

## Message Protocol

### Request
```json
{
  "type": "IMAGEGEN_REQUEST",
  "channel": "imagegen:requests",
  "payload": {
    "requestId": "uuid",
    "mode": "txt2img",
    "prompt": "A fantasy warrior...",
    "width": 1024,
    "height": 1024,
    "quality": "standard"
  }
}
```

### Progress
```json
{
  "type": "IMAGEGEN_PROGRESS",
  "channel": "imagegen:{requestId}:progress",
  "payload": {
    "requestId": "uuid",
    "phase": "generating",
    "step": 15,
    "totalSteps": 30,
    "progress": 50
  }
}
```

### Completion
```json
{
  "type": "IMAGEGEN_COMPLETE",
  "channel": "imagegen:{requestId}:progress",
  "payload": {
    "requestId": "uuid",
    "imageUrl": "/media/...",
    "mediaId": "...",
    "seed": 12345,
    "generationTimeMs": 5200
  }
}
```

## Quality Tiers

| Tier | Steps | Refiner | Est. Time | Use Case |
|------|-------|---------|-----------|----------|
| fast | 25 | No | ~4s | Preview, thumbnails |
| standard | 30 | No | ~6s | Character portraits |
| highest | 40 | Yes (30%) | ~10s | Hero images |
