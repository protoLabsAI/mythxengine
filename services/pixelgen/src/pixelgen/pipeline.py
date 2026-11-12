"""SDXL pipeline singleton for pixel art generation.

Loads SDXL + Tiny VAE + fused Lightning LoRA with channels_last memory format.
No torch.compile (causes recompilation per resolution).
No attention_slicing (slow on modern GPUs with SDPA).
"""

import logging
import os
import random
import threading
import time
from pathlib import Path

import numpy as np
import torch
from diffusers import AutoencoderTiny, EulerDiscreteScheduler, StableDiffusionXLImg2ImgPipeline, StableDiffusionXLPipeline
from huggingface_hub import hf_hub_download
from PIL import Image

logger = logging.getLogger(__name__)

# ---------------------------------------------------------------------------
# Config — overridable via environment variables
# ---------------------------------------------------------------------------
MODEL_ID = os.environ.get("MODEL_ID", "stabilityai/stable-diffusion-xl-base-1.0")
TINY_VAE_ID = "madebyollin/taesdxl"
LIGHTNING_REPO = "ByteDance/SDXL-Lightning"
LIGHTNING_FILE = "sdxl_lightning_4step_lora.safetensors"
SYSTEM_LORA_DIR = Path(os.environ.get("SYSTEM_LORA_DIR", "/mnt/data/models-cold/system_loras"))
DEVICE = os.environ.get("DEVICE", "cuda")
DTYPE = torch.float16

# ---------------------------------------------------------------------------
# Pipeline singleton
# ---------------------------------------------------------------------------
_pipe: StableDiffusionXLPipeline | None = None
_img2img_pipe: StableDiffusionXLImg2ImgPipeline | None = None
# Startup preload runs in a thread; a request arriving mid-load waits here
# instead of loading a second copy onto the GPU.
_load_lock = threading.Lock()


def _ensure_lightning_lora() -> Path | None:
    """Download Lightning LoRA if needed, return path."""
    local = SYSTEM_LORA_DIR / LIGHTNING_FILE
    if local.exists():
        return local
    SYSTEM_LORA_DIR.mkdir(parents=True, exist_ok=True)
    try:
        path = hf_hub_download(
            repo_id=LIGHTNING_REPO,
            filename=LIGHTNING_FILE,
            local_dir=str(SYSTEM_LORA_DIR),
            local_dir_use_symlinks=False,
        )
        return Path(path)
    except Exception as e:
        logger.error(f"Failed to download Lightning LoRA: {e}")
        return None


def load_pipeline() -> StableDiffusionXLPipeline:
    """Load or return cached SDXL pipeline with all optimizations."""
    if _pipe is not None:
        return _pipe
    with _load_lock:
        return _load_pipeline_locked()


def _load_pipeline_locked() -> StableDiffusionXLPipeline:
    global _pipe
    if _pipe is not None:
        return _pipe

    logger.info(f"Loading SDXL: {MODEL_ID}")
    t0 = time.time()

    # Built in a local and published only when fully configured: a failure
    # part-way used to leave a cached pipeline without the Lightning LoRA,
    # which then served degraded 4-step plain-SDXL output for the life of the process.
    pipe = StableDiffusionXLPipeline.from_pretrained(
        MODEL_ID,
        torch_dtype=DTYPE,
        use_safetensors=True,
        variant="fp16",
    ).to(DEVICE)

    # --- Tiny VAE: ~10x faster decode, quality loss invisible for pixel art ---
    try:
        tiny_vae = AutoencoderTiny.from_pretrained(TINY_VAE_ID, torch_dtype=DTYPE)
        pipe.vae = tiny_vae.to(DEVICE)
        logger.info(f"Tiny VAE loaded: {TINY_VAE_ID}")
    except Exception as e:
        logger.warning(f"Tiny VAE failed, using full VAE: {e}")

    # --- VAE slicing for batch decode efficiency ---
    # (on the VAE itself — diffusers 0.41 removed the pipeline-level shim)
    pipe.vae.enable_slicing()

    # --- channels_last memory format: faster convolutions on NVIDIA ---
    pipe.unet = pipe.unet.to(memory_format=torch.channels_last)
    pipe.vae = pipe.vae.to(memory_format=torch.channels_last)

    pipe.scheduler = EulerDiscreteScheduler.from_config(
        pipe.scheduler.config, timestep_spacing="trailing"
    )

    # --- Load + fuse Lightning LoRA ---
    lightning_path = _ensure_lightning_lora()
    if not lightning_path:
        raise RuntimeError("Lightning LoRA unavailable; refusing to serve 4-step plain SDXL")
    pipe.load_lora_weights(
        str(lightning_path.parent),
        weight_name=lightning_path.name,
        adapter_name="lightning",
    )
    pipe.set_adapters(["lightning"], [1.0])
    pipe.fuse_lora()
    pipe.unload_lora_weights()  # Free adapter memory, weights are fused
    logger.info("Lightning LoRA loaded, fused, and freed")

    _pipe = pipe
    logger.info(f"SDXL loaded in {time.time() - t0:.1f}s")
    return _pipe


def is_loaded() -> bool:
    """Check if the pipeline is loaded."""
    return _pipe is not None


def _get_img2img_pipe() -> StableDiffusionXLImg2ImgPipeline:
    """Create img2img pipeline sharing all weights with the base pipeline."""
    global _img2img_pipe
    if _img2img_pipe is not None:
        return _img2img_pipe

    pipe = load_pipeline()
    _img2img_pipe = StableDiffusionXLImg2ImgPipeline(
        vae=pipe.vae,
        text_encoder=pipe.text_encoder,
        text_encoder_2=pipe.text_encoder_2,
        tokenizer=pipe.tokenizer,
        tokenizer_2=pipe.tokenizer_2,
        unet=pipe.unet,
        scheduler=pipe.scheduler,
    )
    logger.info("img2img pipeline created (shared weights, zero extra VRAM)")
    return _img2img_pipe


def generate(
    prompt: str,
    negative_prompt: str | None = None,
    width: int = 1024,
    height: int = 768,
    steps: int = 4,
    cfg_scale: float = 1.5,
    seed: int | None = None,
    init_image: Image.Image | None = None,
    strength: float = 0.5,
) -> tuple[Image.Image, int, float]:
    """Generate an image from a text prompt, optionally guided by an input image.

    Args:
        init_image: If provided, runs img2img instead of txt2img.
        strength: Denoising strength for img2img (0.25/0.50/0.75 map to 1/2/3 Lightning steps).

    Returns (PIL Image, seed_used, generation_time_ms).
    """
    if seed is None:
        seed = random.randint(0, np.iinfo(np.int32).max)

    generator = torch.Generator(device=DEVICE).manual_seed(seed)

    t0 = time.time()

    if init_image is not None:
        pipe = _get_img2img_pipe()
        init = init_image.convert("RGB").resize((width, height), Image.Resampling.LANCZOS)
        result = pipe(
            prompt=prompt,
            negative_prompt=negative_prompt,
            image=init,
            strength=strength,
            num_inference_steps=steps,
            guidance_scale=cfg_scale,
            generator=generator,
        )
    else:
        pipe = load_pipeline()
        result = pipe(
            prompt=prompt,
            negative_prompt=negative_prompt,
            width=width,
            height=height,
            num_inference_steps=steps,
            guidance_scale=cfg_scale,
            generator=generator,
        )

    gen_time_ms = (time.time() - t0) * 1000.0
    return result.images[0], seed, gen_time_ms
