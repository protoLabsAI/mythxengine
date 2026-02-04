"""Configuration management for the image generation service."""

import os
from dataclasses import dataclass, field
from pathlib import Path

from dotenv import load_dotenv

load_dotenv()


@dataclass
class Config:
    """Service configuration loaded from environment variables."""

    # WebSocket connection
    ws_url: str = field(
        default_factory=lambda: os.getenv(
            "WS_URL", "ws://localhost:3000/ws/service/imagegen"
        )
    )

    # PayloadCMS
    payload_url: str = field(
        default_factory=lambda: os.getenv("PAYLOAD_URL", "http://localhost:3000")
    )
    payload_api_key: str = field(
        default_factory=lambda: os.getenv("PAYLOAD_API_KEY", "")
    )

    # Model configuration
    model_id: str = field(
        default_factory=lambda: os.getenv(
            "MODEL_ID", "stabilityai/stable-diffusion-xl-base-1.0"
        )
    )
    refiner_id: str = field(
        default_factory=lambda: os.getenv(
            "REFINER_ID", "stabilityai/stable-diffusion-xl-refiner-1.0"
        )
    )
    lora_dir: Path = field(
        default_factory=lambda: Path(os.getenv("LORA_DIR", "./models/loras"))
    )
    model_cache_dir: Path = field(
        default_factory=lambda: Path(os.getenv("MODEL_CACHE_DIR", "./models/sdxl"))
    )

    # Queue settings
    max_queue_size: int = field(
        default_factory=lambda: int(os.getenv("MAX_QUEUE_SIZE", "5"))
    )

    # Optimization settings
    use_torch_compile: bool = field(
        default_factory=lambda: os.getenv("USE_TORCH_COMPILE", "true").lower() == "true"
    )
    use_fp16: bool = field(
        default_factory=lambda: os.getenv("USE_FP16", "true").lower() == "true"
    )

    # WebSocket reconnection
    reconnect_delay: float = field(
        default_factory=lambda: float(os.getenv("RECONNECT_DELAY", "1.0"))
    )
    max_reconnect_delay: float = field(
        default_factory=lambda: float(os.getenv("MAX_RECONNECT_DELAY", "30.0"))
    )


def get_config() -> Config:
    """Get the global configuration instance."""
    return Config()
