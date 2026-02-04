"""Pydantic message schemas for WebSocket communication.

These schemas match the TypeScript interfaces defined in the PRD:
- ImageGenRequest
- ImageGenProgress
- ImageGenComplete
- ImageGenError
- ImageGenCancel
"""

from enum import Enum
from typing import Literal

from pydantic import BaseModel, Field


class GenerationMode(str, Enum):
    """Image generation mode."""

    TXT2IMG = "txt2img"
    IMG2IMG = "img2img"


class QualityTier(str, Enum):
    """Quality tier presets."""

    FAST = "fast"
    STANDARD = "standard"
    HIGHEST = "highest"


class GenerationPhase(str, Enum):
    """Generation progress phases."""

    QUEUED = "queued"
    LOADING = "loading"
    GENERATING = "generating"
    REFINING = "refining"
    UPLOADING = "uploading"
    COMPLETE = "complete"
    ERROR = "error"


class ErrorCode(str, Enum):
    """Error codes for generation failures."""

    QUEUE_FULL = "QUEUE_FULL"
    INVALID_PARAMS = "INVALID_PARAMS"
    GPU_ERROR = "GPU_ERROR"
    TIMEOUT = "TIMEOUT"
    CANCELLED = "CANCELLED"


class LoraConfig(BaseModel):
    """LoRA configuration for a generation request."""

    name: str = Field(..., description="LoRA name or path")
    weight: float = Field(default=1.0, ge=0.0, le=2.0, description="LoRA weight")


class ImageGenRequestPayload(BaseModel):
    """Payload for image generation request."""

    requestId: str = Field(..., description="UUID for tracking")
    mode: GenerationMode = Field(default=GenerationMode.TXT2IMG)
    prompt: str = Field(..., min_length=1, max_length=2000)
    negativePrompt: str | None = Field(default=None, max_length=2000)
    width: Literal[512, 768, 1024] = Field(default=1024)
    height: Literal[512, 768, 1024] = Field(default=1024)
    steps: int = Field(default=30, ge=20, le=50)
    cfgScale: float = Field(default=7.5, ge=1.0, le=20.0)
    seed: int | None = Field(default=None)
    quality: QualityTier = Field(default=QualityTier.STANDARD)
    loras: list[LoraConfig] | None = Field(default=None)
    initImageUrl: str | None = Field(default=None, description="For img2img mode")
    strength: float | None = Field(
        default=None, ge=0.0, le=1.0, description="Denoising strength for img2img"
    )
    sessionId: str | None = Field(default=None)
    characterId: str | None = Field(default=None)


class ImageGenRequest(BaseModel):
    """Image generation request message."""

    type: Literal["IMAGEGEN_REQUEST"] = "IMAGEGEN_REQUEST"
    channel: Literal["imagegen:requests"] = "imagegen:requests"
    payload: ImageGenRequestPayload


class ImageGenProgressPayload(BaseModel):
    """Payload for progress update."""

    requestId: str
    phase: GenerationPhase
    step: int = Field(ge=0)
    totalSteps: int = Field(ge=1)
    progress: int = Field(ge=0, le=100)
    message: str = ""
    eta: float | None = Field(default=None, description="Estimated seconds remaining")


class ImageGenProgress(BaseModel):
    """Progress update message."""

    type: Literal["IMAGEGEN_PROGRESS"] = "IMAGEGEN_PROGRESS"
    channel: str = Field(..., pattern=r"^imagegen:[^:]+:progress$")
    payload: ImageGenProgressPayload

    @classmethod
    def create(cls, request_id: str, payload: ImageGenProgressPayload) -> "ImageGenProgress":
        """Create a progress message for a specific request."""
        return cls(channel=f"imagegen:{request_id}:progress", payload=payload)


class ImageGenCompletePayload(BaseModel):
    """Payload for completion message."""

    requestId: str
    imageUrl: str
    mediaId: str
    width: int
    height: int
    seed: int
    generationTimeMs: int


class ImageGenComplete(BaseModel):
    """Completion message."""

    type: Literal["IMAGEGEN_COMPLETE"] = "IMAGEGEN_COMPLETE"
    channel: str = Field(..., pattern=r"^imagegen:[^:]+:progress$")
    payload: ImageGenCompletePayload

    @classmethod
    def create(cls, request_id: str, payload: ImageGenCompletePayload) -> "ImageGenComplete":
        """Create a completion message for a specific request."""
        return cls(channel=f"imagegen:{request_id}:progress", payload=payload)


class ImageGenErrorPayload(BaseModel):
    """Payload for error message."""

    requestId: str
    error: str
    code: ErrorCode


class ImageGenError(BaseModel):
    """Error message."""

    type: Literal["IMAGEGEN_ERROR"] = "IMAGEGEN_ERROR"
    channel: str = Field(..., pattern=r"^imagegen:[^:]+:progress$")
    payload: ImageGenErrorPayload

    @classmethod
    def create(cls, request_id: str, payload: ImageGenErrorPayload) -> "ImageGenError":
        """Create an error message for a specific request."""
        return cls(channel=f"imagegen:{request_id}:progress", payload=payload)


class ImageGenCancelPayload(BaseModel):
    """Payload for cancellation request."""

    requestId: str


class ImageGenCancel(BaseModel):
    """Cancellation request message."""

    type: Literal["IMAGEGEN_CANCEL"] = "IMAGEGEN_CANCEL"
    channel: Literal["imagegen:requests"] = "imagegen:requests"
    payload: ImageGenCancelPayload


# Type alias for all outbound messages
OutboundMessage = ImageGenProgress | ImageGenComplete | ImageGenError

# Type alias for all inbound messages
InboundMessage = ImageGenRequest | ImageGenCancel
