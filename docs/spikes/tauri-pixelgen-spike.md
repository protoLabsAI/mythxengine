# SPIKE: PixelGen in Tauri v2 Desktop App

## Overview

Investigate how to ship pixel art generation (pixelgen) with the mythxengine Tauri v2 desktop app. The goal is seamless image generation for players — zero config for hosted mode, optional self-hosting for users with GPUs.

## Context

PixelGen is a FastAPI microservice that generates pixel art via SDXL + Lightning LoRA in ~0.5s. It currently runs as a Docker container on a GPU node. The mythxengine imagegen WebSocket service already supports routing to it via `PIXELGEN_URL`.

**Key constraint:** The pixelgen dependency chain (PyTorch + CUDA + SDXL weights) totals ~10GB. This rules out bundling it as a traditional Tauri sidecar binary.

## Recommended Approach: Remote-First + Optional Local

### Architecture

```
┌─────────────────────────────────────────────┐
│  Tauri v2 Desktop App                       │
│                                             │
│  ┌───────────┐    ┌──────────────────────┐  │
│  │  WebView   │───│  Image Gen UI        │  │
│  │  (Next.js) │   │  (ImageGenTest.tsx)  │  │
│  └───────────┘    └──────────────────────┘  │
│        │                                    │
│  ┌─────┴──────────────────────────────┐     │
│  │  Tauri Rust Core                   │     │
│  │  - Settings (endpoint URL)         │     │
│  │  - GPU detection (nvidia-smi)      │     │
│  │  - Docker lifecycle management     │     │
│  │  - Health check polling            │     │
│  └────────────┬───────────────────────┘     │
└───────────────┼─────────────────────────────┘
                │
        ┌───────┴───────┐
        ▼               ▼
  ┌───────────┐   ┌───────────────┐
  │  Hosted   │   │  Local Docker │
  │  PixelGen │   │  PixelGen     │
  │  (cloud)  │   │  (user GPU)   │
  └───────────┘   └───────────────┘
```

### Mode 1: Hosted (Default)

The app ships pointing at a hosted pixelgen endpoint. Zero setup for the user.

**Infrastructure options:**
- Self-hosted on `ava-ai` behind Tailscale (internal/beta)
- Cloud GPU (RunPod serverless, Modal, Replicate) for public release
- Cloudflare Workers AI if they add SDXL Lightning support

**Tauri side:**
- `PIXELGEN_URL` baked into app config, overridable in settings
- Frontend calls pixelgen directly via HTTP (no WebSocket needed for standalone)
- Or routes through the imagegen WebSocket service if running the full engine

**Tradeoffs:**
- (+) Zero setup, works on any machine (even without GPU)
- (+) Ships immediately, no packaging work
- (-) Requires internet connection
- (-) Latency depends on user location vs GPU server
- (-) Ongoing hosting cost

### Mode 2: Local Docker (Opt-in)

Users with NVIDIA GPUs can run pixelgen locally via Docker. The Tauri app manages the container lifecycle.

**Tauri Rust commands needed:**

```rust
// Check if Docker + NVIDIA runtime are available
#[tauri::command]
async fn check_gpu_available() -> Result<GpuStatus, String> {
    // 1. Check Docker: `docker info --format '{{.Runtimes}}'`
    // 2. Check NVIDIA runtime: look for "nvidia" in runtimes
    // 3. Check GPU: `docker run --rm --gpus all nvidia/cuda:12.8.0-base nvidia-smi`
    // Return: { docker: bool, nvidia_runtime: bool, gpu_name: String, vram_mb: u64 }
}

// Pull and start the pixelgen container
#[tauri::command]
async fn start_local_pixelgen(gpu_id: u32) -> Result<String, String> {
    // docker run -d --name pixelgen --gpus '"device={gpu_id}"' \
    //   -p 7863:7863 \
    //   -v {hf_cache}:/models/huggingface \
    //   -v {lora_dir}:/models/system_loras \
    //   ghcr.io/protolabsai/pixelgen:latest
    // Return container ID
}

// Stop and remove the container
#[tauri::command]
async fn stop_local_pixelgen() -> Result<(), String> {
    // docker stop pixelgen && docker rm pixelgen
}

// Check container health
#[tauri::command]
async fn pixelgen_health(url: String) -> Result<HealthStatus, String> {
    // GET {url}/health
    // Return: { status, model_loaded, device }
}
```

**UX flow:**

1. Settings page shows "Image Generation" section
2. Default: "Hosted" radio selected, endpoint pre-filled
3. "Local" radio shows GPU detection status
4. If GPU detected: "Start Local Service" button
   - Pulls `ghcr.io/protolabsai/pixelgen:latest` (first time only)
   - Starts container, polls `/health` until model loaded
   - Switches endpoint to `http://localhost:7863`
5. Status indicator: "Starting..." → "Loading model..." → "Ready"
6. "Stop" button to tear down container

**Tradeoffs:**
- (+) Offline capable, no latency
- (+) User data stays local
- (-) Requires Docker Desktop + NVIDIA Container Toolkit
- (-) First pull is ~4GB (container image), first run downloads ~7GB models
- (-) Only works on NVIDIA GPUs (no macOS Metal, no AMD)

## Settings UI Design

```
┌─────────────────────────────────────────┐
│  IMAGE GENERATION                       │
│                                         │
│  ○ Hosted (recommended)                 │
│    Endpoint: https://pixelgen.proto...  │
│    Status: ● Connected (42ms)           │
│                                         │
│  ○ Local (requires NVIDIA GPU + Docker) │
│    GPU: NVIDIA RTX 4070 (12GB) ✓        │
│    Docker: Installed ✓                  │
│    Status: ● Running (localhost:7863)   │
│    [Stop Service]                       │
│                                         │
│  ○ Custom                               │
│    URL: [________________________]      │
│    [Test Connection]                    │
│                                         │
│  ○ Disabled                             │
│    Image generation features hidden     │
└─────────────────────────────────────────┘
```

## Frontend Changes Required

The `useImageGen` hook currently speaks WebSocket to the Node.js game server. For standalone Tauri mode, we need a simpler HTTP path:

```typescript
// New hook for standalone mode (no WebSocket)
function usePixelGen(endpoint: string) {
  const generate = async (options: GenerateOptions) => {
    const res = await fetch(`${endpoint}/generate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        prompt: options.prompt,
        negative_prompt: options.negativePrompt,
        width: options.width,
        height: options.height,
        steps: options.steps,
        cfg_scale: options.cfgScale,
        seed: options.seed,
        pixel_cleanup: options.pixelCleanup,
        upscale_factor: options.pixelUpscale,
      }),
    })
    const blob = await res.blob()
    const seed = Number(res.headers.get('X-Seed'))
    const genTime = Number(res.headers.get('X-Generation-Time-Ms'))
    return { imageUrl: URL.createObjectURL(blob), seed, genTime }
  }
  return { generate }
}
```

This replaces the WebSocket flow entirely for standalone mode. The existing `useImageGen` hook stays for the full engine (multiplayer, PayloadCMS, etc.).

## Container Image Publishing

Publish to GitHub Container Registry for easy pulling:

```yaml
# .github/workflows/pixelgen-docker.yml
name: Publish PixelGen
on:
  push:
    paths: ['services/pixelgen/**']
    branches: [main]

jobs:
  build:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: docker/login-action@v3
        with:
          registry: ghcr.io
          username: ${{ github.actor }}
          password: ${{ secrets.GITHUB_TOKEN }}
      - uses: docker/build-push-action@v5
        with:
          context: services/pixelgen
          push: true
          tags: ghcr.io/protolabsai/pixelgen:latest
```

## Future: v2 Offline Sidecar (stable-diffusion.cpp)

For a future version where we want true offline support without Docker:

| Approach | Binary Size | Model Size | Platforms | Effort |
|----------|-------------|------------|-----------|--------|
| **stable-diffusion.cpp** | ~5MB | ~4GB (Q5 GGUF) | macOS/Win/Linux | High |
| PyInstaller bundle | ~3GB | ~7GB | Linux/Win only | Medium |
| ONNX Runtime | ~50MB | ~7GB | All (CPU slow) | Medium |

**stable-diffusion.cpp** is the most promising path:
- Ships as a Tauri sidecar binary (~5MB)
- Loads GGUF-quantized SDXL weights (~4GB, downloaded on first use)
- Supports Metal (macOS), Vulkan (cross-platform), CUDA (NVIDIA)
- Lightning LoRA fusion needs investigation (may not be supported yet)
- Pixel cleanup (pixeldetector) would need a Rust port — the algorithm is simple numpy math (gradient peaks + BOX resize + k-means palette), ~200 lines of Rust

This would give us a ~5MB sidecar + ~4GB one-time model download = true offline pixel art generation on any platform.

## Implementation Plan

### Phase 1: Hosted Mode (ship with Tauri v2 launch)
- [ ] Deploy pixelgen to cloud GPU (RunPod serverless or ava-ai behind Cloudflare tunnel)
- [ ] Add `usePixelGen` HTTP hook for standalone mode
- [ ] Settings page with endpoint configuration
- [ ] Health check indicator in UI

### Phase 2: Local Docker Mode
- [ ] Publish container to `ghcr.io/protolabsai/pixelgen`
- [ ] Tauri Rust commands for Docker lifecycle (`check_gpu`, `start`, `stop`, `health`)
- [ ] Settings UI for local mode with GPU detection
- [ ] First-run model download progress indicator
- [ ] Auto-start on app launch (if previously enabled)

### Phase 3: Offline Sidecar (future)
- [ ] Evaluate stable-diffusion.cpp SDXL + Lightning LoRA support
- [ ] Port pixeldetector to Rust
- [ ] Tauri sidecar packaging + model download manager
- [ ] Platform testing (macOS Metal, Windows CUDA, Linux Vulkan)

## Open Questions

1. **Hosted endpoint location** — Run on ava-ai (Tailscale only) for beta, or deploy to cloud GPU for public access?
2. **Model download UX** — First local run needs ~7GB of models. Show a download progress bar? Pre-seed a models volume?
3. **macOS support** — stable-diffusion.cpp supports Metal, but quality/speed vs CUDA is untested for SDXL Lightning. Worth spiking?
4. **Billing** — If hosted, who pays for GPU compute? Per-generation pricing? Included in subscription?
5. **Rate limiting** — Hosted mode needs rate limiting per user. Token-based? IP-based?
