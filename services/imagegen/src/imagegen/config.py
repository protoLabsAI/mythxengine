"""Configuration management for the imagegen bridge service."""

import logging
import os
from dataclasses import dataclass, field
from functools import lru_cache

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

    # Pixelgen microservice (direct custom API)
    pixelgen_url: str = field(
        default_factory=lambda: os.environ.get("PIXELGEN_URL", "http://localhost:7863")
    )

    # OpenAI-compatible image API (gateway or any /v1/images/generations endpoint).
    # When set, overrides pixelgen_url and uses the standard OpenAI image format.
    image_api_url: str | None = field(
        default_factory=lambda: os.environ.get("IMAGE_API_URL")
    )
    image_model: str = field(
        default_factory=lambda: os.environ.get("IMAGE_MODEL", "pixel-art")
    )
    image_api_key: str = field(
        default_factory=lambda: os.environ.get("IMAGE_API_KEY", "none")
    )

    # Queue settings
    max_queue_size: int = field(
        default_factory=lambda: _parse_int("MAX_QUEUE_SIZE", 5)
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
                "PAYLOAD_API_KEY is not set. Image uploads to PayloadCMS will fail."
            )
        if not self.service_auth_token:
            logger.warning(
                "SERVICE_AUTH_TOKEN is not set. Service auth may be required in production."
            )


@lru_cache(maxsize=1)
def get_config() -> Config:
    """Get the global configuration instance (singleton)."""
    return Config()
