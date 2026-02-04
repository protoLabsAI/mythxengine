"""Configuration management for the image generation service."""

import logging
import os
from dataclasses import dataclass, field
from functools import lru_cache
from pathlib import Path

from dotenv import load_dotenv

load_dotenv()

logger = logging.getLogger(__name__)


def _parse_int(env_var: str, default: int) -> int:
    """Safely parse an integer from environment variable."""
    value = os.getenv(env_var)
    if value is None:
        return default
    try:
        return int(value)
    except ValueError:
        logger.warning(f"Invalid integer value for {env_var}: '{value}', using default: {default}")
        return default


def _parse_float(env_var: str, default: float) -> float:
    """Safely parse a float from environment variable."""
    value = os.getenv(env_var)
    if value is None:
        return default
    try:
        return float(value)
    except ValueError:
        logger.warning(f"Invalid float value for {env_var}: '{value}', using default: {default}")
        return default


def _parse_bool(env_var: str, default: bool) -> bool:
    """Safely parse a boolean from environment variable."""
    value = os.getenv(env_var)
    if value is None:
        return default
    return value.lower() in ("true", "1", "yes")


@dataclass
class Config:
    """Service configuration loaded from environment variables."""

    # WebSocket connection
    ws_url: str = field(
        default_factory=lambda: os.getenv(
            "WS_URL", "ws://localhost:3000/ws/service/imagegen"
        )
    )
    service_auth_token: str = field(
        default_factory=lambda: os.getenv("SERVICE_AUTH_TOKEN", "")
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
    system_lora_dir: Path = field(
        default_factory=lambda: Path(os.getenv("SYSTEM_LORA_DIR", "./models/system_loras"))
    )
    model_cache_dir: Path = field(
        default_factory=lambda: Path(os.getenv("MODEL_CACHE_DIR", "./models/sdxl"))
    )
    use_lightning: bool = field(
        default_factory=lambda: _parse_bool("USE_LIGHTNING", True)
    )

    # Queue settings
    max_queue_size: int = field(
        default_factory=lambda: _parse_int("MAX_QUEUE_SIZE", 5)
    )

    # Optimization settings
    use_torch_compile: bool = field(
        default_factory=lambda: _parse_bool("USE_TORCH_COMPILE", True)
    )
    use_fp16: bool = field(
        default_factory=lambda: _parse_bool("USE_FP16", True)
    )

    # WebSocket reconnection
    reconnect_delay: float = field(
        default_factory=lambda: _parse_float("RECONNECT_DELAY", 1.0)
    )
    max_reconnect_delay: float = field(
        default_factory=lambda: _parse_float("MAX_RECONNECT_DELAY", 30.0)
    )

    def __post_init__(self) -> None:
        """Validate configuration after initialization."""
        if not self.payload_api_key:
            logger.warning(
                "PAYLOAD_API_KEY is not set. Image uploads to PayloadCMS will fail. "
                "Set PAYLOAD_API_KEY environment variable to enable uploads."
            )

        if not self.service_auth_token:
            logger.warning(
                "SERVICE_AUTH_TOKEN is not set. In production, service authentication "
                "may be required for WebSocket connections."
            )


@lru_cache(maxsize=1)
def get_config() -> Config:
    """Get the global configuration instance (singleton)."""
    return Config()
