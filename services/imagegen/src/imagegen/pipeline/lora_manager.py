"""LoRA weight management for SDXL pipeline.

Handles loading, caching, and fusing LoRA weights into the pipeline.
"""

import logging
from dataclasses import dataclass
from pathlib import Path

import torch

logger = logging.getLogger(__name__)


@dataclass
class LoraInfo:
    """Information about a loaded LoRA."""

    name: str
    path: Path
    loaded: bool = False


def _normalize_lora_set(loras: list[tuple[str, float]] | None) -> frozenset[tuple[str, float]]:
    """Normalize LoRA list to a frozenset for order-insensitive comparison."""
    if not loras:
        return frozenset()
    return frozenset(loras)


class LoraManager:
    """Manages LoRA weights for the SDXL pipeline."""

    def __init__(self, lora_dir: Path):
        self.lora_dir = lora_dir
        self._available_loras: dict[str, LoraInfo] = {}
        self._current_loras: frozenset[tuple[str, float]] = frozenset()
        self._scan_loras()

    def _scan_loras(self) -> None:
        """Scan the LoRA directory for available weights."""
        if not self.lora_dir.exists():
            logger.warning(f"LoRA directory does not exist: {self.lora_dir}")
            return

        for path in self.lora_dir.glob("*.safetensors"):
            name = path.stem
            self._available_loras[name] = LoraInfo(name=name, path=path)
            logger.info(f"Found LoRA: {name}")

        # Also check for subdirectories with LoRAs
        for subdir in self.lora_dir.iterdir():
            if subdir.is_dir():
                for path in subdir.glob("*.safetensors"):
                    name = f"{subdir.name}/{path.stem}"
                    self._available_loras[name] = LoraInfo(name=name, path=path)
                    logger.info(f"Found LoRA: {name}")

    @property
    def available_loras(self) -> list[str]:
        """Get list of available LoRA names."""
        return list(self._available_loras.keys())

    def get_lora_path(self, name: str) -> Path | None:
        """Get the path to a LoRA by name."""
        info = self._available_loras.get(name)
        return info.path if info else None

    def apply_loras(
        self,
        pipe: "StableDiffusionXLPipeline",  # noqa: F821
        loras: list[tuple[str, float]],
    ) -> None:
        """Apply LoRA weights to the pipeline.

        Args:
            pipe: The SDXL pipeline
            loras: List of (lora_name, weight) tuples
        """
        # Normalize for order-insensitive comparison
        new_loras_set = _normalize_lora_set(loras)

        # Skip if no change needed (order-insensitive)
        if new_loras_set == self._current_loras:
            return

        # Unload current LoRAs if any
        if self._current_loras:
            try:
                pipe.unload_lora_weights()
                logger.info("Unloaded previous LoRA weights")
            except Exception as e:
                logger.warning(f"Failed to unload LoRAs: {e}")
            self._current_loras = frozenset()

        if not loras:
            return

        # Load new LoRAs
        adapter_names = []
        adapter_weights = []

        for lora_name, weight in loras:
            path = self.get_lora_path(lora_name)
            if path is None:
                logger.warning(f"LoRA not found: {lora_name}")
                continue

            try:
                # Generate unique adapter name
                adapter_name = lora_name.replace("/", "_").replace("-", "_")
                adapter_names.append(adapter_name)
                adapter_weights.append(weight)

                pipe.load_lora_weights(
                    str(path.parent),
                    weight_name=path.name,
                    adapter_name=adapter_name,
                )
                logger.info(f"Loaded LoRA: {lora_name} (weight={weight})")

            except Exception as e:
                logger.error(f"Failed to load LoRA {lora_name}: {e}")
                continue

        # Set adapter weights if multiple LoRAs
        if len(adapter_names) > 1:
            try:
                pipe.set_adapters(adapter_names, adapter_weights)
            except Exception as e:
                logger.error(f"Failed to set adapter weights: {e}")

        # Store as frozenset for order-insensitive comparison
        self._current_loras = new_loras_set

    def fuse_loras(self, pipe: "StableDiffusionXLPipeline") -> None:  # noqa: F821
        """Fuse currently loaded LoRA weights into the model.

        This provides a speedup when using the same LoRAs repeatedly,
        but the weights cannot be changed without unfusing first.
        """
        if not self._current_loras:
            return

        try:
            pipe.fuse_lora()
            logger.info("Fused LoRA weights into model")
        except Exception as e:
            logger.error(f"Failed to fuse LoRAs: {e}")

    def unfuse_loras(self, pipe: "StableDiffusionXLPipeline") -> None:  # noqa: F821
        """Unfuse LoRA weights from the model."""
        try:
            pipe.unfuse_lora()
            logger.info("Unfused LoRA weights from model")
        except Exception as e:
            logger.warning(f"Failed to unfuse LoRAs: {e}")

    def clear_memory(self) -> None:
        """Clear LoRA-related GPU memory."""
        if torch.cuda.is_available():
            torch.cuda.empty_cache()
