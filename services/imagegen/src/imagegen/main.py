"""Main entry point for the image generation service.

This service connects as a WebSocket client to the Node.js server
and processes image generation requests.
"""

import asyncio
import logging
import signal
import sys
from io import BytesIO

import httpx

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
from .ws.messages import ErrorCode, GenerationMode, GenerationPhase

# Configure logging
logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s [%(levelname)s] %(name)s: %(message)s",
    handlers=[logging.StreamHandler(sys.stdout)],
)
logger = logging.getLogger(__name__)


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

        self._shutdown_event = asyncio.Event()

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
        connect_task = asyncio.create_task(self.ws_client.connect())

        # Wait for connection
        if not await self.ws_client.wait_connected(timeout=30):
            logger.error("Failed to connect to WebSocket server")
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
        await self.queue.stop()
        await self.ws_client.shutdown()
        await self.uploader.close()
        connect_task.cancel()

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

        # Progress callback
        async def on_progress(step: int, total: int, progress: int) -> None:
            phase = GenerationPhase.GENERATING
            if progress > 70 and payload.quality == "highest":
                phase = GenerationPhase.REFINING

            await self._send_progress(
                request_id,
                phase=phase,
                step=step,
                total_steps=total,
                progress=progress,
                message=f"Step {step}/{total}",
            )

        # Wrap sync callback for progress
        def sync_progress(step: int, total: int, progress: int) -> None:
            asyncio.create_task(on_progress(step, total, progress))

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

                result = self.pipeline.generate_img2img(
                    init_image=init_image,
                    prompt=payload.prompt,
                    negative_prompt=payload.negativePrompt,
                    strength=payload.strength or 0.7,
                    seed=payload.seed,
                    quality=payload.quality.value,
                    loras=loras,
                    on_progress=sync_progress,
                    cancel_check=cancel_token,
                )
            else:
                # txt2img
                result = self.pipeline.generate_txt2img(
                    prompt=payload.prompt,
                    negative_prompt=payload.negativePrompt,
                    width=payload.width,
                    height=payload.height,
                    seed=payload.seed,
                    quality=payload.quality.value,
                    loras=loras,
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
        """Download an image from a URL."""
        async with httpx.AsyncClient() as client:
            response = await client.get(url)
            response.raise_for_status()
            return response.content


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
