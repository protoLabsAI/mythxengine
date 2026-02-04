"""Quality tier presets and scheduler configuration."""

from dataclasses import dataclass
from enum import Enum


class QualityPreset(str, Enum):
    """Quality tier presets."""

    FAST = "fast"
    STANDARD = "standard"
    HIGHEST = "highest"
    LIGHTNING = "lightning"  # SDXL Lightning 4-step mode


@dataclass
class SchedulerConfig:
    """Configuration for a quality tier."""

    steps: int
    use_refiner: bool
    refiner_start: float  # Fraction of steps where refiner takes over
    scheduler_type: str = "euler_discrete"
    use_lightning: bool = False  # Whether to use SDXL Lightning LoRA
    timestep_spacing: str = "leading"  # "trailing" required for Lightning
    default_cfg: float = 7.5  # Lightning requires 1.0-2.0


QUALITY_PRESETS: dict[QualityPreset, SchedulerConfig] = {
    QualityPreset.FAST: SchedulerConfig(
        steps=25,
        use_refiner=False,
        refiner_start=1.0,
    ),
    QualityPreset.STANDARD: SchedulerConfig(
        steps=30,
        use_refiner=False,
        refiner_start=1.0,
    ),
    QualityPreset.HIGHEST: SchedulerConfig(
        steps=40,
        use_refiner=True,
        refiner_start=0.7,  # Refiner handles last 30% of denoising
    ),
    QualityPreset.LIGHTNING: SchedulerConfig(
        steps=4,
        use_refiner=False,
        refiner_start=1.0,
        use_lightning=True,
        timestep_spacing="trailing",
        default_cfg=1.5,
    ),
}


def get_scheduler_config(quality: QualityPreset | str) -> SchedulerConfig:
    """Get scheduler configuration for a quality tier."""
    if isinstance(quality, str):
        quality = QualityPreset(quality)
    return QUALITY_PRESETS[quality]
