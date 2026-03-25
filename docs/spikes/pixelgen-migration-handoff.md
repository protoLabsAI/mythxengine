# HANDOFF: Migrate imagegen to pixelgen-only

## What happened

We extracted mythxengine's pixel art generation pipeline into an optimized standalone microservice (`services/pixelgen/`). The imagegen WebSocket service already has an HTTP bridge to it (`PIXELGEN_URL`), but it still carries the full in-process SDXL pipeline as a fallback. That fallback is now dead code.

**pixelgen is the only image generation backend going forward.** The imagegen service should become a thin WebSocket→HTTP bridge.

## Optimized defaults (from pixel-gen experiment)

These are the tested, production settings. Everything in imagegen should align to these:

| Setting | Value | Why |
|---------|-------|-----|
| Steps | 4 | Lightning LoRA 4-step |
| CFG Scale | 1.5 | Lightning optimized (7.5 kills quality at 4 steps) |
| Quality | `lightning` (only tier) | Others are meaningless now |
| Pixel cleanup | `true` | Always on |
| Palette reduction | `true`, max 64 colors | Elbow method with early stopping |
| Upscale factor | 4 | Nearest-neighbor after cleanup |
| Negative prompt | `"blurry, smooth, photorealistic, 3d render, anti-aliased, gradient, noise, grain, watermark, text, signature, low quality"` | Tested for pixel art quality |

## Changes required

### 1. DELETE — In-process pipeline (no longer used)

| Path | What it is |
|------|-----------|
| `services/imagegen/src/imagegen/pipeline/` | Entire directory — SDXL pipeline, LoRA manager, scheduler, system LoRAs |
| `services/imagegen/src/imagegen/postprocess/` | Entire directory — pixel cleanup (now in pixelgen) |
| `services/imagegen/scripts/download_loras.py` | LoRA download script |

### 2. MODIFY — `services/imagegen/src/imagegen/main.py`

**Require `PIXELGEN_URL` instead of optional:**

```python
# OLD (line 101-103):
self._pixelgen_url = os.getenv("PIXELGEN_URL")
if self._pixelgen_url:
    logger.info(f"Using external pixelgen service: {self._pixelgen_url}")

# NEW:
self._pixelgen_url = os.environ["PIXELGEN_URL"]  # Required — no fallback
logger.info(f"Using pixelgen service: {self._pixelgen_url}")
```

**Remove:**
- `self.pipeline = SDXLPipeline(self.config)` (line 98)
- Model preloading block (lines 139-148)
- The entire legacy `_process_request` method (lines 207-410) — the one with inline SDXL calls
- The `if self._pixelgen_url:` guard in the new `_process_request` (lines 219-220)
- Import: `from .pipeline import SDXLPipeline`
- Import: `from .postprocess import cleanup_pixel_art`

**Rename** `_process_via_pixelgen` → `_process_request` (it's the only path now).

### 3. MODIFY — `services/imagegen/src/imagegen/ws/messages.py`

| Field | Current | Change to |
|-------|---------|-----------|
| `quality` (line 99) | `QualityTier.STANDARD` | `QualityTier.LIGHTNING` |
| `pixelCleanup` (line 120) | `False` | `True` |
| `pixelUpscale` (line 123-128) | `None` | `4` |

Optional: remove `FAST`, `STANDARD`, `HIGHEST` from `QualityTier` enum if you don't need backwards compat. Or keep them but log a warning if non-LIGHTNING is requested.

### 4. MODIFY — `services/imagegen/src/imagegen/config.py`

**Delete these fields** (lines 71-105) — pixelgen manages all model config:
- `model_id`, `refiner_id`, `lora_dir`, `system_lora_dir`, `model_cache_dir`
- `use_lightning`, `use_torch_compile`, `use_fp16`

**Add:**
```python
pixelgen_url: str = field(
    default_factory=lambda: os.environ.get("PIXELGEN_URL", "http://localhost:7863")
)
```

### 5. MODIFY — `packages/tools/src/imagegen/generate-*.ts` (3 files)

All three tools (`generate-scene-image.ts`, `generate-portrait.ts`, `generate-item-art.ts`):

**a) Strip quality presets down to Lightning only:**

```typescript
// OLD:
const QUALITY_PRESETS = {
  lightning: { steps: 4, cfgScale: 1.5 },
  fast: { steps: 25, cfgScale: 7.0 },
  standard: { steps: 30, cfgScale: 7.5 },
  highest: { steps: 40, cfgScale: 8.0 },
};

// NEW:
const QUALITY_PRESETS = {
  lightning: { steps: 4, cfgScale: 1.5 },
};
```

**b) Update `pixelUpscale` from 2 to 4:**

```typescript
// In the emitImageGenRequest payload:
pixelUpscale: 4,  // was 2
```

**c) Update quality input schema** — restrict to `["lightning"]` only (remove other options from zod enum / input schema).

### 6. MODIFY — `services/imagegen/pyproject.toml`

Strip GPU deps that were only for in-process pipeline:

```toml
# OLD:
dependencies = [
    "torch>=2.1",
    "diffusers>=0.25",
    "transformers>=4.36",
    "accelerate>=0.25",
    "safetensors>=0.4",
    "websockets>=12.0",
    "pydantic>=2.5",
    "httpx>=0.26",
    "pillow>=10.0",
    "python-dotenv>=1.0",
    "huggingface-hub>=0.20",
    "scipy>=1.11",
    "numpy>=1.24",
    "peft>=0.7",
]

# NEW:
dependencies = [
    "websockets>=12.0",
    "pydantic>=2.5",
    "httpx>=0.26",
    "pillow>=10.0",
    "python-dotenv>=1.0",
]
```

This drops the imagegen Docker image from ~8GB to ~200MB.

### 7. MODIFY — `services/imagegen/Dockerfile`

No longer needs NVIDIA CUDA base image or GPU:

```dockerfile
# OLD:
FROM nvidia/cuda:12.1.1-cudnn8-runtime-ubuntu22.04

# NEW:
FROM python:3.12-slim
```

Remove GPU healthcheck, model directories, torch-compile env vars. Add `PIXELGEN_URL` as a required env var.

### 8. UPDATE — Tests

**`tests/test_pipeline.py`:**
- Delete `TestQualityPresets` and `TestLoraManager` classes
- Keep `TestCancellationToken` and `TestCancellationTokenSource` (queue infra)

**`tests/test_messages.py`:**
- Update quality default assertion: `QualityTier.STANDARD` → `QualityTier.LIGHTNING`
- Update any step validation tests for the new defaults

## Architecture after migration

```
┌───────────────────┐     HTTP      ┌──────────────┐
│  imagegen service │──────────────→│   pixelgen    │
│  (WebSocket bridge│  POST /gen    │  (SDXL+GPU)  │
│   + PayloadCMS    │  PNG + hdrs   │  port 7863   │
│   upload)         │←──────────────│              │
│  port: WS client  │               └──────────────┘
└───────────────────┘
        ↕ WebSocket
┌───────────────────┐
│  Node.js server   │
│  (game sessions)  │
└───────────────────┘
```

imagegen = **no GPU, no torch, ~200MB image**, handles WebSocket protocol + PayloadCMS uploads
pixelgen = **GPU, SDXL, ~4GB image**, handles generation + pixel cleanup

## Verification checklist

After making changes:

- [ ] `PIXELGEN_URL=http://localhost:7863` is required (service fails clearly without it)
- [ ] imagegen starts without torch/diffusers installed
- [ ] Generate request via WebSocket → pixelgen HTTP → image → PayloadCMS upload → completion
- [ ] Pixel cleanup is on by default (check response image has clean pixel art look)
- [ ] Upscale factor is 4x (output should be ~4x the native pixel resolution)
- [ ] Cancel still works (may need to add cancellation support to pixelgen HTTP call)
- [ ] img2img mode still works (pixelgen doesn't support this yet — see note below)

## Known gaps

1. **img2img not in pixelgen yet** — The `/generate` endpoint is txt2img only. If img2img is needed, either add a `/img2img` endpoint to pixelgen or keep a minimal img2img path in imagegen. Currently the tools only use txt2img so this is low priority.

2. **Cancellation** — pixelgen's HTTP endpoint runs synchronously. There's no way to cancel mid-generation via HTTP. For 4-step Lightning (~0.25s), this is effectively a non-issue. If longer generations are needed later, add a cancellation token system.

3. **Content LoRAs** — pixelgen has no content LoRA support (only fused Lightning). The tools already hardcode `pixel-art-xl` and `16bit-pixel-backgrounds-v2` LoRAs in their requests, but these go unused. Remove the LoRA fields from the tool payloads, or add LoRA support to pixelgen later.
