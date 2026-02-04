"""System LoRA management for SDXL pipeline.

Handles system LoRAs like SDXL Lightning that provide performance optimizations.
These are downloaded automatically on first use.
"""

import logging
from pathlib import Path

from huggingface_hub import hf_hub_download

logger = logging.getLogger(__name__)

# SDXL Lightning configuration
LIGHTNING_REPO = "ByteDance/SDXL-Lightning"
LIGHTNING_FILENAME = "sdxl_lightning_4step_lora.safetensors"
LIGHTNING_ADAPTER_NAME = "sdxl_lightning"


class SystemLoraManager:
    """Manages system LoRAs with automatic downloading.

    System LoRAs differ from content LoRAs:
    - They are downloaded automatically if not present
    - They are loaded alongside content LoRAs when needed
    """

    def __init__(self, system_lora_dir: Path):
        self.system_lora_dir = system_lora_dir
        self._lightning_path: Path | None = None

    def get_lightning_path(self) -> Path | None:
        """Get the path to the SDXL Lightning LoRA, downloading if necessary."""
        # Return cached path if we've already found/downloaded it
        if self._lightning_path and self._lightning_path.exists():
            return self._lightning_path

        # Check if already exists locally
        local_path = self.system_lora_dir / LIGHTNING_FILENAME
        if local_path.exists():
            self._lightning_path = local_path
            logger.debug(f"Lightning LoRA exists at {local_path}")
            return local_path

        # Create directory if needed
        self.system_lora_dir.mkdir(parents=True, exist_ok=True)

        # Download from HuggingFace
        try:
            logger.info(f"Downloading SDXL Lightning from {LIGHTNING_REPO}...")
            downloaded_path = hf_hub_download(
                repo_id=LIGHTNING_REPO,
                filename=LIGHTNING_FILENAME,
                local_dir=str(self.system_lora_dir),
                local_dir_use_symlinks=False,
            )
            self._lightning_path = Path(downloaded_path)
            logger.info(f"Downloaded Lightning LoRA to {self._lightning_path}")
            return self._lightning_path

        except Exception as e:
            logger.error(f"Failed to download Lightning LoRA: {e}")
            return None

    def get_lightning_adapter_name(self) -> str:
        """Get the adapter name for SDXL Lightning."""
        return LIGHTNING_ADAPTER_NAME

    def reset_state(self) -> None:
        """Reset cached state (e.g., after pipeline reload)."""
        # Clear cached path to force re-check on next use
        self._lightning_path = None
