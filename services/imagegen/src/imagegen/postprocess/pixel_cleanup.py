"""Pixel art cleanup using pixeldetector.

Detects native pixel scale and downscales to true pixel dimensions,
cleaning up artifacts from SDXL generation.
"""

import logging
import time

from PIL import Image

from .pixeldetector.pixeldetector import pixel_detect, determine_best_k

logger = logging.getLogger(__name__)


def cleanup_pixel_art(
    image: Image.Image,
    reduce_palette: bool = True,
    max_colors: int = 64,
    upscale_factor: int | None = None,
) -> Image.Image:
    """Clean up a generated pixel art image.

    Uses pixeldetector to:
    1. Detect the native pixel scale
    2. Downscale to true pixel dimensions
    3. Optionally reduce to optimal color palette
    4. Optionally upscale back using nearest neighbor

    Args:
        image: Input PIL Image (should be pixel art style)
        reduce_palette: Whether to reduce colors to optimal palette
        max_colors: Maximum colors to consider for palette detection
        upscale_factor: If set, upscale result by this factor using nearest neighbor.
                       If None, returns at detected native resolution.

    Returns:
        Cleaned up pixel art image
    """
    start = time.time()

    # Ensure RGB
    if image.mode != "RGB":
        image = image.convert("RGB")

    original_size = (image.width, image.height)

    # Detect native pixel scale and downscale
    try:
        downscaled, h_factor, v_factor = pixel_detect(image)
        logger.info(
            f"Pixel art cleaned: {original_size[0]}x{original_size[1]} -> "
            f"{downscaled.width}x{downscaled.height} (scale: {h_factor:.1f}x{v_factor:.1f})"
        )
    except Exception as e:
        logger.warning(f"Pixel detection failed, returning original: {e}")
        return image

    output = downscaled

    # Reduce color palette if requested
    if reduce_palette:
        try:
            best_k = determine_best_k(downscaled, max_colors)
            output = downscaled.quantize(
                colors=best_k, method=1, kmeans=best_k, dither=0
            ).convert("RGB")
            logger.info(f"Palette reduced to {best_k} colors")
        except Exception as e:
            logger.warning(f"Palette reduction failed: {e}")

    # Upscale if requested
    if upscale_factor and upscale_factor > 1:
        new_size = (output.width * upscale_factor, output.height * upscale_factor)
        output = output.resize(new_size, Image.Resampling.NEAREST)
        logger.info(f"Upscaled to {new_size[0]}x{new_size[1]} (nearest neighbor)")

    elapsed = (time.time() - start) * 1000
    logger.info(f"Pixel cleanup completed in {elapsed:.0f}ms")

    return output
