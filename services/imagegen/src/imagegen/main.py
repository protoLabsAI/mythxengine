"""Main entry point for the image generation service.

This service connects as a WebSocket client to the Node.js server
and processes image generation requests.
"""

import asyncio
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
from .pipeline import SDXLPipeline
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
from .ws.messages import ErrorCode, GenerationMode, GenerationPhase, QualityTier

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
            or ip.is_reserved
            or ip.is_link_local
            or ip.is_multicast
        )
    except ValueError:
        return True  # Invalid IP, treat as private


def _validate_url(url: str) -> None:
    """Validate a URL before downloading.

    Raises ValueError if the URL is invalid or points to internal resources.
    """
    parsed = urlparse(url)

    # Check scheme
    if parsed.scheme not in ("http", "https"):
        raise ValueError(f"Invalid URL scheme: {parsed.scheme}. Only http/https allowed.")

    if not parsed.hostname:
        raise ValueError("Invalid URL: missing hostname")

    # Resolve hostname to IP and check for private ranges
    try:
        addrs = socket.getaddrinfo(parsed.hostname, None, socket.AF_UNSPEC, socket.SOCK_STREAM)
        for addr in addrs:
            ip_str = addr[4][0]
            if _is_private_ip(ip_str):
                raise ValueError(f"URL resolves to private/internal IP: {ip_str}")
    except socket.gaierror as e:
        raise ValueError(f"Cannot resolve hostname: {parsed.hostname}") from e


class ImageGenService:
    """Main service coordinating WebSocket, queue, and pipeline."""

    def __init__(self):
        self.config = get_config()
        self.ws_client = WebSocketClient(self.config)
        self.queue = RequestQueue(
            max_size=self.config.max_queue_size,
        )
        self.pipeline = SDXLPipeline(self.config)
        self.uploader = PayloadUploader(self.config)

        self._pixelgen_url = os.getenv("PIXELGEN_URL")
        if self._pixelgen_url:
            logger.info(f"Using external pixelgen service: {self._pixelgen_url}")

        # Build trusted hostname set from payload_url (we already upload to it)
        self._trusted_hosts: set[str] = set()
        payload_parsed = urlparse(self.config.payload_url)
        if payload_parsed.hostname:
            self._trusted_hosts.add(payload_parsed.hostname)

        self._shutdown_event = asyncio.Event()
        self._connect_task: asyncio.Task | None = None

    async def start(self) -> None:
        """Start the service."""
        logger.info("Starting image generation service...")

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
            # Cleanup on timeout
            await self._cleanup_on_failure()
            return

        logger.info("Connected to Node.js server, preloading model...")

        # Preload the model
        try:
            self.pipeline.load()
            logger.info("Model loaded successfully")

            # Optional warmup
            # self.pipeline.warmup()
        except Exception as e:
            logger.error(f"Failed to load model: {e}")
            # Continue anyway, will try again on first request

        logger.info("Service ready, waiting for requests...")

        # Wait for shutdown signal
        await self._shutdown_event.wait()

        # Cleanup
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
        await self.uploader.close()

    async def _cleanup(self) -> None:
        """Cleanup all resources on shutdown."""
        await self.queue.stop()
        await self.ws_client.shutdown()
        await self.uploader.close()
        if self._connect_task:
            self._connect_task.cancel()
            try:
                await self._connect_task
            except asyncio.CancelledError:
                pass

    def shutdown(self) -> None:
        """Trigger graceful shutdown."""
        logger.info("Shutdown requested...")
        self._shutdown_event.set()

    async def _handle_message(self, message: ImageGenRequest | ImageGenCancel) -> None:
        """Handle incoming WebSocket messages."""
        if isinstance(message, ImageGenRequest):
            logger.info(f"Received request: {message.payload.requestId}")
            await self.queue.enqueue(message)

        elif isinstance(message, ImageGenCancel):
            request_id = message.payload.requestId
            logger.info(f"Received cancel: {request_id}")
            if self.queue.cancel(request_id):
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
        """Process a single image generation request."""
        payload = request.payload
        request_id = payload.requestId

        logger.info(f"Processing request {request_id}")

        if self._pixelgen_url:
            await self._process_via_pixelgen(request, cancel_token)
            return

        # Send loading status
        await self._send_progress(
            request_id,
            phase=GenerationPhase.LOADING,
            step=0,
            total_steps=payload.steps,
            progress=0,
            message="Loading model...",
        )

        # Convert LoRAs to tuple format
        loras = None
        if payload.loras:
            loras = [(l.name, l.weight) for l in payload.loras]

        # Get the event loop for thread-safe callbacks
        loop = asyncio.get_running_loop()

        # Progress callback (called from worker thread)
        async def on_progress(step: int, total: int, progress: int) -> None:
            phase = GenerationPhase.GENERATING
            # Use enum comparison instead of string
            if progress > 70 and payload.quality == QualityTier.HIGHEST:
                phase = GenerationPhase.REFINING

            await self._send_progress(
                request_id,
                phase=phase,
                step=step,
                total_steps=total,
                progress=progress,
                message=f"Step {step}/{total}",
            )

        # Thread-safe progress callback wrapper
        def sync_progress(step: int, total: int, progress: int) -> None:
            # Use call_soon_threadsafe to safely schedule the async callback
            loop.call_soon_threadsafe(
                lambda: asyncio.create_task(on_progress(step, total, progress))
            )

        try:
            # Generate based on mode
            if payload.mode == GenerationMode.IMG2IMG:
                if not payload.initImageUrl:
                    raise ValueError("initImageUrl required for img2img mode")

                # Download init image
                await self._send_progress(
                    request_id,
                    phase=GenerationPhase.LOADING,
                    step=0,
                    total_steps=payload.steps,
                    progress=5,
                    message="Downloading source image...",
                )

                init_image = await self._download_image(payload.initImageUrl)

                # Run pipeline in thread to avoid blocking the event loop
                result = await asyncio.to_thread(
                    self.pipeline.generate_img2img,
                    init_image=init_image,
                    prompt=payload.prompt,
                    negative_prompt=payload.negativePrompt,
                    strength=payload.strength or 0.7,
                    seed=payload.seed,
                    quality=payload.quality.value,
                    loras=loras,
                    cfg_scale=payload.cfgScale,
                    on_progress=sync_progress,
                    cancel_check=cancel_token,
                )
            else:
                # txt2img - run in thread to avoid blocking
                result = await asyncio.to_thread(
                    self.pipeline.generate_txt2img,
                    prompt=payload.prompt,
                    negative_prompt=payload.negativePrompt,
                    width=payload.width,
                    height=payload.height,
                    seed=payload.seed,
                    quality=payload.quality.value,
                    loras=loras,
                    cfg_scale=payload.cfgScale,
                    on_progress=sync_progress,
                    cancel_check=cancel_token,
                )

            if result is None:
                # Cancelled
                await self.ws_client.send(
                    ImageGenError.create(
                        request_id,
                        ImageGenErrorPayload(
                            requestId=request_id,
                            error="Generation cancelled",
                            code=ErrorCode.CANCELLED,
                        ),
                    )
                )
                return

            # Pixel art cleanup if requested
            if payload.pixelCleanup:
                await self._send_progress(
                    request_id,
                    phase=GenerationPhase.REFINING,
                    step=payload.steps,
                    total_steps=payload.steps,
                    progress=90,
                    message="Cleaning up pixel art...",
                )

                from .postprocess import cleanup_pixel_art

                result.image = await asyncio.to_thread(
                    cleanup_pixel_art,
                    result.image,
                    reduce_palette=True,
                    max_colors=64,
                    upscale_factor=payload.pixelUpscale,
                )
                # Update dimensions after cleanup/upscale
                result.width = result.image.width
                result.height = result.image.height

            # Upload to PayloadCMS
            await self._send_progress(
                request_id,
                phase=GenerationPhase.UPLOADING,
                step=payload.steps,
                total_steps=payload.steps,
                progress=95,
                message="Uploading image...",
            )

            filename = f"gen_{request_id[:8]}_{result.seed}.png"
            alt_text = payload.prompt[:200] if payload.prompt else None

            image_url, media_id = await self.uploader.upload(
                image=result.image,
                filename=filename,
                alt_text=alt_text,
                session_id=payload.sessionId,
                character_id=payload.characterId,
                # World pack entity context
                world_pack_id=payload.worldPackId,
                entity_type=payload.entityType.value if payload.entityType else None,
                entity_id=payload.entityId,
                image_role=payload.imageRole.value if payload.imageRole else None,
                # Generation metadata for reproducibility
                generation_prompt=payload.prompt,
                generation_seed=result.seed,
            )

            # Send completion
            await self.ws_client.send(
                ImageGenComplete.create(
                    request_id,
                    ImageGenCompletePayload(
                        requestId=request_id,
                        imageUrl=image_url,
                        mediaId=media_id,
                        width=result.width,
                        height=result.height,
                        seed=result.seed,
                        generationTimeMs=result.generation_time_ms,
                    ),
                )
            )

            logger.info(
                f"Completed {request_id}: {result.width}x{result.height} "
                f"in {result.generation_time_ms}ms"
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

    async def _process_via_pixelgen(
        self,
        request: ImageGenRequest,
        cancel_token: CancellationToken,
    ) -> None:
        """Process a request via the external pixelgen HTTP microservice."""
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

            # Build request payload
            params = {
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
            }

            # Call pixelgen microservice
            async with httpx.AsyncClient(timeout=120.0) as client:
                response = await client.post(
                    f"{self._pixelgen_url}/generate",
                    json=params,
                )
                response.raise_for_status()

            # Extract metadata from headers
            seed = int(response.headers.get("X-Seed", payload.seed or 0))
            generation_time_ms = int(
                response.headers.get("X-Generation-Time-Ms", 0)
            )

            # Create PIL Image from response bytes
            image = Image.open(BytesIO(response.content))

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
                f"Completed {request_id} via pixelgen: {image.width}x{image.height} "
                f"in {generation_time_ms}ms"
            )

        except Exception as e:
            logger.exception(f"Pixelgen generation failed for {request_id}: {e}")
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
        message: str = "",
    ) -> None:
        """Send a progress update."""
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

    async def _download_image(self, url: str) -> bytes:
        """Download an image from a URL with validation and size limits.

        Args:
            url: The URL to download from

        Returns:
            The image content as bytes

        Raises:
            ValueError: If URL is invalid or points to private IP
            httpx.HTTPError: If download fails
        """
        # Skip SSRF check for trusted hosts (e.g. our own Payload CMS)
        parsed = urlparse(url)
        if parsed.hostname not in self._trusted_hosts:
            _validate_url(url)

        # Stream download with size limit
        downloaded = 0
        chunks: list[bytes] = []

        async with httpx.AsyncClient(timeout=30.0) as client:
            async with client.stream("GET", url) as response:
                response.raise_for_status()

                async for chunk in response.aiter_bytes(chunk_size=8192):
                    downloaded += len(chunk)
                    if downloaded > MAX_IMAGE_DOWNLOAD_SIZE:
                        raise ValueError(
                            f"Image too large: exceeds {MAX_IMAGE_DOWNLOAD_SIZE // (1024 * 1024)} MB limit"
                        )
                    chunks.append(chunk)

        return b"".join(chunks)


async def main() -> None:
    """Main entry point."""
    service = ImageGenService()

    # Handle shutdown signals
    loop = asyncio.get_running_loop()
    for sig in (signal.SIGTERM, signal.SIGINT):
        loop.add_signal_handler(sig, service.shutdown)

    try:
        await service.start()
    except KeyboardInterrupt:
        logger.info("Interrupted")
    finally:
        logger.info("Service stopped")


if __name__ == "__main__":
    asyncio.run(main())
