"""FastAPI microservice for pixel art generation.

Wraps the optimized SDXL + Lightning LoRA + Tiny VAE pipeline with
pixel art cleanup post-processing.
"""

import base64
import io
import logging
import os
import threading
import time
from contextlib import asynccontextmanager

os.environ.setdefault("HF_HOME", "/mnt/models/huggingface")

import uvicorn
from fastapi import FastAPI, File, Form, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import Response
from PIL import Image
from pydantic import BaseModel, Field

from pixelgen import pipeline
from pixelgen.pixeldetector import cleanup_pixel_art

logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(message)s")
logger = logging.getLogger(__name__)

# ---------------------------------------------------------------------------
# App
# ---------------------------------------------------------------------------
@asynccontextmanager
async def lifespan(_app: FastAPI):
    # Load the model at boot so the first scene of a session doesn't pay for
    # it. Set PIXELGEN_PRELOAD=0 to load lazily on the first request instead.
    if os.environ.get("PIXELGEN_PRELOAD", "1") != "0":
        def preload():
            try:
                pipeline.load_pipeline()
            except Exception:
                logger.exception("Preload failed; will retry on first request")

        threading.Thread(target=preload, name="pixelgen-preload", daemon=True).start()
    yield


app = FastAPI(
    lifespan=lifespan,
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
    # Fixed pixel-art cell size; None auto-detects. Equal to upscale_factor
    # returns exactly the requested size.
    pixel_scale: int | None = Field(default=None, ge=1, le=16)


# ---------------------------------------------------------------------------
# Helpers
# ---------------------------------------------------------------------------
def _image_to_png_bytes(image: Image.Image) -> bytes:
    buf = io.BytesIO()
    image.save(buf, format="PNG")
    return buf.getvalue()


def _build_image_response(
    image: Image.Image, seed: int, gen_time_ms: float, req: GenerateRequest,
) -> Response:
    """Apply optional pixel cleanup and return PNG response with metadata headers."""
    headers = {
        "X-Seed": str(seed),
        "X-Generation-Time-Ms": f"{gen_time_ms:.1f}",
        "X-Width": str(image.width),
        "X-Height": str(image.height),
        "X-Model": pipeline.MODEL_ID,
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
            pixel_scale=req.pixel_scale,
        )
        cleanup_time_ms = (time.time() - t0) * 1000.0
        native_size = f"{info['native_size'][0]}x{info['native_size'][1]}"
        palette_colors = info["palette_colors"] or 0

    headers["X-Cleanup-Time-Ms"] = f"{cleanup_time_ms:.1f}"
    headers["X-Native-Size"] = native_size
    headers["X-Palette-Colors"] = str(palette_colors)
    # Cleanup may change the result size; report the final encoded image.
    headers["X-Width"] = str(image.width)
    headers["X-Height"] = str(image.height)

    return Response(
        content=_image_to_png_bytes(image),
        media_type="image/png",
        headers=headers,
    )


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
    """Generate pixel art from a text prompt (txt2img only, no image input)."""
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
    return _build_image_response(image, seed, gen_time_ms, req)


@app.post("/generate/img2img")
async def generate_img2img(
    image: UploadFile = File(...),
    prompt: str = Form(...),
    negative_prompt: str = Form(""),
    width: int = Form(1024),
    height: int = Form(768),
    steps: int = Form(4),
    cfg_scale: float = Form(1.5),
    seed: int | None = Form(None),
    strength: float = Form(0.5),
    pixel_cleanup: bool = Form(True),
    reduce_palette: bool = Form(True),
    max_colors: int = Form(64),
    upscale_factor: int = Form(4),
    pixel_scale: int | None = Form(None, ge=1, le=16),
):
    """Generate pixel art guided by an input image (img2img)."""
    img_bytes = await image.read()
    init_image = Image.open(io.BytesIO(img_bytes)).convert("RGB")

    logger.info(
        f"img2img: prompt={prompt!r}, {width}x{height}, "
        f"strength={strength}, init={init_image.width}x{init_image.height}"
    )

    result_image, result_seed, gen_time_ms = pipeline.generate(
        prompt=prompt,
        negative_prompt=negative_prompt or None,
        width=width,
        height=height,
        steps=steps,
        cfg_scale=cfg_scale,
        seed=seed,
        init_image=init_image,
        strength=strength,
    )

    # Reuse the same cleanup + response logic
    req_proxy = GenerateRequest(
        prompt=prompt, negative_prompt=negative_prompt or None,
        width=width, height=height, steps=steps, cfg_scale=cfg_scale, seed=seed,
        pixel_cleanup=pixel_cleanup, reduce_palette=reduce_palette,
        max_colors=max_colors, upscale_factor=upscale_factor, pixel_scale=pixel_scale,
    )
    return _build_image_response(result_image, result_seed, gen_time_ms, req_proxy)


class OpenAIImageRequest(BaseModel):
    model: str = "pixel-art"
    prompt: str
    n: int = 1
    size: str = "1024x768"
    quality: str = "standard"
    style: str = "vivid"
    response_format: str = "b64_json"


@app.post("/images/generations")
@app.post("/v1/images/generations")
async def openai_images_generations(req: OpenAIImageRequest):
    """OpenAI-compatible image generation — drop-in for any client targeting /v1/images/generations."""
    try:
        w_str, h_str = req.size.split("x")
        width, height = int(w_str), int(h_str)
    except (ValueError, AttributeError):
        width, height = 1024, 768

    logger.info(f"OpenAI generate: prompt={req.prompt!r}, size={req.size}")

    image, seed, gen_time_ms = pipeline.generate(
        prompt=req.prompt,
        negative_prompt=None,
        width=width,
        height=height,
        steps=4,
        cfg_scale=1.5,
        seed=None,
    )

    # Pixel cleanup always on in OpenAI compat mode
    image, _ = cleanup_pixel_art(image, reduce_palette=True, max_colors=64, upscale_factor=4)

    b64 = base64.b64encode(_image_to_png_bytes(image)).decode()
    return {
        "created": int(time.time()),
        "data": [{"b64_json": b64}],
    }


@app.post("/cleanup")
async def cleanup(
    image: UploadFile = File(...),
    reduce_palette: bool = Form(True),
    max_colors: int = Form(64),
    upscale_factor: int = Form(4),
    pixel_scale: int | None = Form(None, ge=1, le=16),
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
        pixel_scale=pixel_scale,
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
