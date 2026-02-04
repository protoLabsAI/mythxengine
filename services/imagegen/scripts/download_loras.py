#!/usr/bin/env python3
"""Download required LoRAs for the imagegen service.

This script downloads:
- SDXL Lightning 4-step LoRA (required for lightning mode)
- Optional pixel art LoRAs for RPG art styles

Usage:
    python scripts/download_loras.py [--all]

Options:
    --all    Download all LoRAs including pixel art styles
"""

import argparse
import os
import sys
from pathlib import Path

try:
    from huggingface_hub import hf_hub_download
except ImportError:
    print("Error: huggingface_hub not installed. Run: pip install huggingface-hub")
    sys.exit(1)


# LoRA definitions
SYSTEM_LORAS = {
    "sdxl_lightning_4step": {
        "repo_id": "ByteDance/SDXL-Lightning",
        "filename": "sdxl_lightning_4step_lora.safetensors",
        "description": "SDXL Lightning 4-step LoRA for ~10x faster inference",
    },
}

CONTENT_LORAS = {
    "pixel_art_xl": {
        "repo_id": "nerijs/pixel-art-xl",
        "filename": "pixel-art-xl.safetensors",
        "description": "Pixel Art XL v1.1 - SDXL compatible pixel art style",
    },
    # Note: 16-bit Pixel Backgrounds is on CivitAI, would need different download method
    # "16bit_pixel_backgrounds": {
    #     "civitai_id": 267667,
    #     "filename": "16-bit-pixel-backgrounds-v2.safetensors",
    #     "description": "16-bit Pixel Backgrounds v2 (trigger: apxlz)",
    # },
}


def download_lora(
    repo_id: str,
    filename: str,
    target_dir: Path,
    description: str = "",
) -> bool:
    """Download a LoRA from HuggingFace Hub.

    Args:
        repo_id: HuggingFace repository ID
        filename: File to download
        target_dir: Directory to save the file
        description: Human-readable description

    Returns:
        True if successful, False otherwise
    """
    target_path = target_dir / filename

    if target_path.exists():
        print(f"  [SKIP] {filename} already exists")
        return True

    print(f"  [DOWNLOAD] {filename}")
    if description:
        print(f"             {description}")

    try:
        target_dir.mkdir(parents=True, exist_ok=True)

        hf_hub_download(
            repo_id=repo_id,
            filename=filename,
            local_dir=str(target_dir),
            local_dir_use_symlinks=False,
        )

        print(f"  [OK] Downloaded to {target_path}")
        return True

    except Exception as e:
        print(f"  [ERROR] Failed to download {filename}: {e}")
        return False


def main():
    parser = argparse.ArgumentParser(
        description="Download LoRAs for the imagegen service"
    )
    parser.add_argument(
        "--all",
        action="store_true",
        help="Download all LoRAs including pixel art styles",
    )
    parser.add_argument(
        "--system-dir",
        type=Path,
        default=Path("./models/system_loras"),
        help="Directory for system LoRAs (default: ./models/system_loras)",
    )
    parser.add_argument(
        "--content-dir",
        type=Path,
        default=Path("./models/loras"),
        help="Directory for content LoRAs (default: ./models/loras)",
    )
    args = parser.parse_args()

    # Use environment variables if set
    system_dir = Path(os.getenv("SYSTEM_LORA_DIR", args.system_dir))
    content_dir = Path(os.getenv("LORA_DIR", args.content_dir))

    print("=" * 60)
    print("SDXL LoRA Downloader")
    print("=" * 60)

    # Always download system LoRAs
    print("\n[System LoRAs]")
    print(f"  Target directory: {system_dir}")

    success = True
    for name, info in SYSTEM_LORAS.items():
        if not download_lora(
            repo_id=info["repo_id"],
            filename=info["filename"],
            target_dir=system_dir,
            description=info.get("description", ""),
        ):
            success = False

    # Download content LoRAs if --all specified
    if args.all:
        print("\n[Content LoRAs]")
        print(f"  Target directory: {content_dir}")

        for name, info in CONTENT_LORAS.items():
            if not download_lora(
                repo_id=info["repo_id"],
                filename=info["filename"],
                target_dir=content_dir,
                description=info.get("description", ""),
            ):
                success = False

    print("\n" + "=" * 60)
    if success:
        print("All downloads completed successfully!")
    else:
        print("Some downloads failed. Check errors above.")
        sys.exit(1)


if __name__ == "__main__":
    main()
