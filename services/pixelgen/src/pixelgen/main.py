"""FastAPI microservice for pixel art generation.

Wraps the optimized SDXL + Lightning LoRA + Tiny VAE pipeline with
pixel art cleanup post-processing.
"""

import io
import logging
import os
import time

os.environ.setdefault("HF_HOME", "/mnt/models/huggingface")

import uvicorn
from fastapi import FastAPI, File, Form, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import Response
from PIL import Image
from pydantic import BaseModel

from pixelgen import pipeline
from pixelgen.pixeldetector import cleanup_pixel_art

logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(message)s")
logger = logging.getLogger(__name__)

# ---------------------------------------------------------------------------
# App
# ---------------------------------------------------------------------------
app = FastAPI(
    title="PixelGen",
    description="Pixel art generation — SDXL + Lightning LoRA + Tiny VAE + pixel cleanup",
    version="0.1.0",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


# ---------------------------------------------------------------------------
# Schemas
# ---------------------------------------------------------------------------
class GenerateRequest(BaseModel):
    prompt: str
    negative_prompt: str | None = None
    width: int = 1024
    height: int = 768
    steps: int = 4
    cfg_scale: float = 1.5
    seed: int | None = None
    pixel_cleanup: bool = True
    reduce_palette: bool = True
    max_colors: int = 64
    upscale_factor: int = 4


# ---------------------------------------------------------------------------
# Helpers
# ---------------------------------------------------------------------------
def _image_to_png_bytes(image: Image.Image) -> bytes:
    buf = io.BytesIO()
    image.save(buf, format="PNG")
    return buf.getvalue()


# ---------------------------------------------------------------------------
# Endpoints
# ---------------------------------------------------------------------------
@app.get("/health")
async def health():
    return {
        "status": "ok",
        "model_loaded": pipeline.is_loaded(),
        "device": pipeline.DEVICE,
    }


@app.post("/generate")
async def generate(req: GenerateRequest):
    """Generate pixel art from a text prompt."""
    logger.info(f"Generate: prompt={req.prompt!r}, {req.width}x{req.height}, steps={req.steps}")

    image, seed, gen_time_ms = pipeline.generate(
        prompt=req.prompt,
        negative_prompt=req.negative_prompt,
        width=req.width,
        height=req.height,
        steps=req.steps,
        cfg_scale=req.cfg_scale,
        seed=req.seed,
    )

    headers = {
        "X-Seed": str(seed),
        "X-Generation-Time-Ms": f"{gen_time_ms:.1f}",
    }

    cleanup_time_ms = 0.0
    native_size = f"{image.width}x{image.height}"
    palette_colors = 0

    if req.pixel_cleanup:
        t0 = time.time()
        image, info = cleanup_pixel_art(
            image,
            reduce_palette=req.reduce_palette,
            max_colors=req.max_colors,
            upscale_factor=req.upscale_factor,
        )
        cleanup_time_ms = (time.time() - t0) * 1000.0
        native_size = f"{info['native_size'][0]}x{info['native_size'][1]}"
        palette_colors = info["palette_colors"] or 0

    headers["X-Cleanup-Time-Ms"] = f"{cleanup_time_ms:.1f}"
    headers["X-Native-Size"] = native_size
    headers["X-Palette-Colors"] = str(palette_colors)

    return Response(
        content=_image_to_png_bytes(image),
        media_type="image/png",
        headers=headers,
    )


@app.post("/cleanup")
async def cleanup(
    image: UploadFile = File(...),
    reduce_palette: bool = Form(True),
    max_colors: int = Form(64),
    upscale_factor: int = Form(4),
):
    """Run pixel cleanup on an uploaded image (no generation)."""
    img_bytes = await image.read()
    img = Image.open(io.BytesIO(img_bytes)).convert("RGB")

    logger.info(f"Cleanup: {img.width}x{img.height}, palette={reduce_palette}, max_colors={max_colors}")

    t0 = time.time()
    result, info = cleanup_pixel_art(
        img,
        reduce_palette=reduce_palette,
        max_colors=max_colors,
        upscale_factor=upscale_factor,
    )
    cleanup_time_ms = (time.time() - t0) * 1000.0

    headers = {
        "X-Cleanup-Time-Ms": f"{cleanup_time_ms:.1f}",
        "X-Native-Size": f"{info['native_size'][0]}x{info['native_size'][1]}",
        "X-Palette-Colors": str(info["palette_colors"] or 0),
    }

    return Response(
        content=_image_to_png_bytes(result),
        media_type="image/png",
        headers=headers,
    )


# ---------------------------------------------------------------------------
# Entry point
# ---------------------------------------------------------------------------
def main():
    uvicorn.run("pixelgen.main:app", host="0.0.0.0", port=7863, log_level="info")


if __name__ == "__main__":
    uvicorn.run("pixelgen.main:app", host="0.0.0.0", port=7863, log_level="info")
