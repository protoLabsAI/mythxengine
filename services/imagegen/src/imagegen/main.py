"""Main entry point for the image generation service.

Thin WebSocket→HTTP bridge to the pixelgen microservice.
No local GPU, no SDXL pipeline — all generation via pixelgen.
"""

import asyncio
import base64
import ipaddress
import logging
import os
import signal
import socket
import sys
from io import BytesIO
from urllib.parse import urlparse

import httpx
from PIL import Image

from .config import get_config
from .queue import CancellationToken, RequestQueue
from .upload import PayloadUploader
from .ws import (
    ImageGenCancel,
    ImageGenComplete,
    ImageGenCompletePayload,
    ImageGenError,
    ImageGenErrorPayload,
    ImageGenProgress,
    ImageGenProgressPayload,
    ImageGenRequest,
    WebSocketClient,
)
from .ws.messages import ErrorCode, GenerationPhase, InboundMessage

# Configure logging
logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s [%(levelname)s] %(name)s: %(message)s",
    handlers=[logging.StreamHandler(sys.stdout)],
)
logger = logging.getLogger(__name__)

# Maximum download size for images (5 MB)
MAX_IMAGE_DOWNLOAD_SIZE = 5 * 1024 * 1024


def _is_private_ip(ip_str: str) -> bool:
    """Check if an IP address is private/internal/reserved."""
    try:
        ip = ipaddress.ip_address(ip_str)
        return (
            ip.is_private
            or ip.is_loopback
            or ip.is_link_local
            or ip.is_multicast
            or ip.is_reserved
            or ip.is_unspecified
        )
    except ValueError:
        return True


def _validate_url(url: str, trusted_hosts: set[str] | None = None) -> None:
    """Validate a URL for safety (SSRF prevention)."""
    parsed = urlparse(url)
    if parsed.scheme not in ("http", "https"):
        raise ValueError(f"Invalid URL scheme: {parsed.scheme}")
    if not parsed.hostname:
        raise ValueError("URL has no hostname")
    if trusted_hosts and parsed.hostname in trusted_hosts:
        return
    try:
        resolved = socket.getaddrinfo(parsed.hostname, None)
        for _, _, _, _, sockaddr in resolved:
            ip_str = sockaddr[0]
            if _is_private_ip(ip_str):
                raise ValueError(f"URL resolves to private IP: {ip_str}")
    except socket.gaierror as e:
        raise ValueError(f"Cannot resolve hostname: {parsed.hostname}") from e


class ImageGenService:
    """WebSocket→pixelgen HTTP bridge + PayloadCMS upload."""

    def __init__(self):
        self.config = get_config()
        self.ws_client = WebSocketClient(self.config)
        self.queue = RequestQueue(max_size=self.config.max_queue_size)
        self.uploader = PayloadUploader(self.config)

        # Image backend — OpenAI-compat gateway takes priority over direct pixelgen.
        if self.config.image_api_url:
            self._image_api_url = self.config.image_api_url
            self._image_model = self.config.image_model
            self._image_api_key = self.config.image_api_key
            self._pixelgen_url = None
            logger.info(
                f"Using OpenAI-compat image API: {self._image_api_url} "
                f"(model={self._image_model})"
            )
        else:
            pixelgen_url = os.environ.get("PIXELGEN_URL", "http://localhost:7863")
            self._pixelgen_url = pixelgen_url
            self._image_api_url = None
            self._image_model = None
            self._image_api_key = None
            logger.info(f"Using pixelgen direct: {self._pixelgen_url}")

        # Build trusted hostname set from payload_url
        self._trusted_hosts: set[str] = set()
        payload_parsed = urlparse(self.config.payload_url)
        if payload_parsed.hostname:
            self._trusted_hosts.add(payload_parsed.hostname)

        self._shutdown_event = asyncio.Event()
        self._connect_task: asyncio.Task | None = None

    async def start(self) -> None:
        """Start the service."""
        logger.info("Starting image generation bridge...")

        # Set up message handlers
        self.ws_client.on_message(self._handle_message)
        self.queue.set_send(self.ws_client.send)
        self.queue.set_handler(self._process_request)

        # Start queue processor
        await self.queue.start()

        # Connect to WebSocket (runs until shutdown)
        self._connect_task = asyncio.create_task(self.ws_client.connect())

        # Wait for connection
        if not await self.ws_client.wait_connected(timeout=30):
            logger.error("Failed to connect to WebSocket server")
            await self._cleanup_on_failure()
            return

        logger.info("Connected to Node.js server — ready for requests")

        # Wait for shutdown signal
        await self._shutdown_event.wait()
        await self._cleanup()

    async def _cleanup_on_failure(self) -> None:
        """Cleanup resources after connection failure."""
        if self._connect_task:
            self._connect_task.cancel()
            try:
                await self._connect_task
            except asyncio.CancelledError:
                pass
        await self.queue.stop()

    async def _cleanup(self) -> None:
        """Cleanup resources on shutdown."""
        logger.info("Shutting down...")
        await self.queue.stop()
        await self.ws_client.close()

    def shutdown(self) -> None:
        """Signal the service to stop."""
        self._shutdown_event.set()

    async def _handle_message(self, message: InboundMessage) -> None:
        """Handle incoming WebSocket messages."""
        msg_type = message.type

        if msg_type == "IMAGEGEN_REQUEST":
            assert isinstance(message, ImageGenRequest)
            await self.queue.enqueue(message)

        elif msg_type == "IMAGEGEN_CANCEL":
            assert isinstance(message, ImageGenCancel)
            request_id = message.payload.requestId
            if request_id and self.queue.cancel(request_id):
                await self.ws_client.send(
                    ImageGenError.create(
                        request_id,
                        ImageGenErrorPayload(
                            requestId=request_id,
                            error="Cancelled by user",
                            code=ErrorCode.CANCELLED,
                        ),
                    )
                )

    async def _process_request(
        self,
        request: ImageGenRequest,
        cancel_token: CancellationToken,
    ) -> None:
        """Process a request via the pixelgen HTTP microservice."""
        payload = request.payload
        request_id = payload.requestId

        try:
            # Send generating progress
            await self._send_progress(
                request_id,
                phase=GenerationPhase.GENERATING,
                step=0,
                total_steps=payload.steps,
                progress=10,
                message="Generating via pixelgen...",
            )

            async with httpx.AsyncClient(timeout=120.0) as client:
                if self._image_api_url:
                    # OpenAI-compatible path (gateway or pixelgen /v1/images/generations)
                    resp = await client.post(
                        f"{self._image_api_url}/v1/images/generations",
                        json={
                            "model": self._image_model,
                            "prompt": payload.prompt,
                            "n": 1,
                            "size": f"{payload.width}x{payload.height}",
                            "response_format": "b64_json",
                        },
                        headers={"Authorization": f"Bearer {self._image_api_key}"},
                    )
                    resp.raise_for_status()
                    data = resp.json()
                    png_bytes = base64.b64decode(data["data"][0]["b64_json"])
                    image = Image.open(BytesIO(png_bytes))
                    seed = int(payload.seed or 0)
                    generation_time_ms = 0
                else:
                    # Direct pixelgen path
                    resp = await client.post(
                        f"{self._pixelgen_url}/generate",
                        json={
                            "prompt": payload.prompt,
                            "negative_prompt": payload.negativePrompt,
                            "width": payload.width,
                            "height": payload.height,
                            "steps": payload.steps,
                            "cfg_scale": payload.cfgScale,
                            "seed": payload.seed,
                            "quality": payload.quality.value,
                            "pixel_cleanup": payload.pixelCleanup,
                            "upscale_factor": payload.pixelUpscale,
                        },
                    )
                    resp.raise_for_status()
                    seed = int(float(resp.headers.get("X-Seed", payload.seed or 0)))
                    generation_time_ms = int(float(resp.headers.get("X-Generation-Time-Ms", 0)))
                    image = Image.open(BytesIO(resp.content))

            # Upload to PayloadCMS
            await self._send_progress(
                request_id,
                phase=GenerationPhase.UPLOADING,
                step=payload.steps,
                total_steps=payload.steps,
                progress=90,
                message="Uploading image...",
            )

            filename = f"gen_{request_id[:8]}_{seed}.png"
            alt_text = payload.prompt[:200] if payload.prompt else None

            image_url, media_id = "", ""
            try:
                image_url, media_id = await self.uploader.upload(
                    image=image,
                    filename=filename,
                    alt_text=alt_text,
                    session_id=payload.sessionId,
                    character_id=payload.characterId,
                    world_pack_id=payload.worldPackId,
                    entity_type=payload.entityType.value if payload.entityType else None,
                    entity_id=payload.entityId,
                    image_role=payload.imageRole.value if payload.imageRole else None,
                    generation_prompt=payload.prompt,
                    generation_seed=seed,
                )
            except Exception as upload_err:
                # Upload unavailable (e.g. no Payload CMS) — fall back to
                # inline base64 so the completion event still fires.
                logger.warning(f"Upload failed, falling back to data URL: {upload_err}")
                buf = BytesIO()
                image.save(buf, format="PNG")
                b64 = base64.b64encode(buf.getvalue()).decode()
                image_url = f"data:image/png;base64,{b64}"

            # Send completion
            await self.ws_client.send(
                ImageGenComplete.create(
                    request_id,
                    ImageGenCompletePayload(
                        requestId=request_id,
                        imageUrl=image_url,
                        mediaId=media_id,
                        width=image.width,
                        height=image.height,
                        seed=seed,
                        generationTimeMs=generation_time_ms,
                    ),
                )
            )

            logger.info(
                f"Completed {request_id}: {image.width}x{image.height} "
                f"in {generation_time_ms}ms"
            )

        except Exception as e:
            logger.exception(f"Generation failed for {request_id}: {e}")
            await self.ws_client.send(
                ImageGenError.create(
                    request_id,
                    ImageGenErrorPayload(
                        requestId=request_id,
                        error=str(e),
                        code=ErrorCode.GPU_ERROR,
                    ),
                )
            )

    async def _send_progress(
        self,
        request_id: str,
        phase: GenerationPhase,
        step: int,
        total_steps: int,
        progress: int,
        message: str,
    ) -> None:
        """Send progress update via WebSocket."""
        await self.ws_client.send(
            ImageGenProgress.create(
                request_id,
                ImageGenProgressPayload(
                    requestId=request_id,
                    phase=phase,
                    step=step,
                    totalSteps=total_steps,
                    progress=progress,
                    message=message,
                ),
            )
        )


def main():
    """Entry point."""
    service = ImageGenService()

    loop = asyncio.new_event_loop()
    asyncio.set_event_loop(loop)

    # Handle shutdown signals
    for sig in (signal.SIGINT, signal.SIGTERM):
        loop.add_signal_handler(sig, service.shutdown)

    try:
        loop.run_until_complete(service.start())
    except KeyboardInterrupt:
        service.shutdown()
    finally:
        loop.close()


if __name__ == "__main__":
    main()
