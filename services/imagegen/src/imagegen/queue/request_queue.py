"""Async request queue for image generation."""

import asyncio
import logging
import time
from collections.abc import Awaitable, Callable
from dataclasses import dataclass, field
from typing import Any

from ..ws.messages import (
    ErrorCode,
    GenerationPhase,
    ImageGenError,
    ImageGenErrorPayload,
    ImageGenProgress,
    ImageGenProgressPayload,
    ImageGenRequest,
)
from .cancellation import CancellationToken, CancellationTokenSource

logger = logging.getLogger(__name__)


@dataclass
class QueuedRequest:
    """A request waiting in the queue."""

    request: ImageGenRequest
    cancel_token: CancellationToken
    # Use time.monotonic() for loop-agnostic timestamps
    created_at: float = field(default_factory=time.monotonic)


# Type for the generation handler
GenerationHandler = Callable[[ImageGenRequest, CancellationToken], Awaitable[None]]


class RequestQueue:
    """Async queue for image generation requests.

    Manages request queueing, cancellation, and progress reporting.
    """

    def __init__(
        self,
        max_size: int = 5,
        send_message: Callable[[Any], Awaitable[None]] | None = None,
    ):
        self.max_size = max_size
        self._queue: asyncio.Queue[QueuedRequest] = asyncio.Queue(maxsize=max_size)
        self._cancel_source = CancellationTokenSource()
        self._current_request: QueuedRequest | None = None
        self._handler: GenerationHandler | None = None
        self._send = send_message
        self._running = False
        self._task: asyncio.Task | None = None

    def set_handler(self, handler: GenerationHandler) -> None:
        """Set the generation handler."""
        self._handler = handler

    def set_send(self, send: Callable[[Any], Awaitable[None]]) -> None:
        """Set the message send function."""
        self._send = send

    async def start(self) -> None:
        """Start processing the queue."""
        if self._running:
            return

        self._running = True
        self._task = asyncio.create_task(self._process_loop())
        logger.info("Request queue started")

    async def stop(self) -> None:
        """Stop processing and cancel all pending requests."""
        self._running = False
        self._cancel_source.cancel_all()

        if self._task:
            self._task.cancel()
            try:
                await self._task
            except asyncio.CancelledError:
                pass

        logger.info("Request queue stopped")

    @property
    def queue_size(self) -> int:
        """Current number of queued requests."""
        return self._queue.qsize()

    @property
    def is_processing(self) -> bool:
        """Check if currently processing a request."""
        return self._current_request is not None

    async def enqueue(self, request: ImageGenRequest) -> bool:
        """Add a request to the queue.

        Returns False if the queue is full.
        Uses put_nowait() to avoid race conditions.
        """
        request_id = request.payload.requestId

        # Create cancellation token first
        cancel_token = self._cancel_source.create(request_id)
        queued = QueuedRequest(request=request, cancel_token=cancel_token)

        try:
            # Use put_nowait to avoid race between full() check and put()
            self._queue.put_nowait(queued)
        except asyncio.QueueFull:
            # Clean up the token we created
            self._cancel_source.remove(request_id)
            logger.warning(f"Queue full, rejecting request {request_id}")
            await self._send_error(
                request_id,
                "Queue full, try again later",
                ErrorCode.QUEUE_FULL,
            )
            return False

        logger.info(f"Request {request_id} queued (queue size: {self.queue_size})")

        # Send queued status
        await self._send_progress(
            request_id,
            phase=GenerationPhase.QUEUED,
            step=0,
            total_steps=request.payload.steps,
            progress=0,
            message=f"Queued (position {self.queue_size})",
        )

        return True

    def cancel(self, request_id: str) -> bool:
        """Cancel a request by ID."""
        cancelled = self._cancel_source.cancel(request_id)
        if cancelled:
            logger.info(f"Cancelled request {request_id}")
        return cancelled

    async def _process_loop(self) -> None:
        """Main processing loop."""
        while self._running:
            try:
                # Wait for next request
                queued = await asyncio.wait_for(self._queue.get(), timeout=1.0)
            except asyncio.TimeoutError:
                continue
            except asyncio.CancelledError:
                break

            request_id = queued.request.payload.requestId

            # Skip if already cancelled
            if queued.cancel_token.is_cancelled:
                logger.info(f"Skipping cancelled request {request_id}")
                self._cancel_source.remove(request_id)
                self._queue.task_done()
                continue

            self._current_request = queued

            try:
                if self._handler:
                    await self._handler(queued.request, queued.cancel_token)
            except asyncio.CancelledError:
                # Re-raise CancelledError to allow proper task cancellation
                raise
            except Exception as e:
                logger.exception(f"Handler error for {request_id}: {e}")
                await self._send_error(
                    request_id,
                    str(e),
                    ErrorCode.GPU_ERROR,
                )
            finally:
                self._current_request = None
                self._cancel_source.remove(request_id)
                self._queue.task_done()

    async def _send_progress(
        self,
        request_id: str,
        phase: GenerationPhase,
        step: int,
        total_steps: int,
        progress: int,
        message: str = "",
        eta: float | None = None,
    ) -> None:
        """Send a progress update."""
        if not self._send:
            return

        msg = ImageGenProgress.create(
            request_id,
            ImageGenProgressPayload(
                requestId=request_id,
                phase=phase,
                step=step,
                totalSteps=total_steps,
                progress=progress,
                message=message,
                eta=eta,
            ),
        )
        try:
            await self._send(msg)
        except Exception as e:
            logger.exception(
                f"Failed to send progress for request {request_id} "
                f"(phase={phase}, step={step}): {e}"
            )

    async def _send_error(
        self,
        request_id: str,
        error: str,
        code: ErrorCode,
    ) -> None:
        """Send an error message."""
        if not self._send:
            return

        msg = ImageGenError.create(
            request_id,
            ImageGenErrorPayload(
                requestId=request_id,
                error=error,
                code=code,
            ),
        )
        try:
            await self._send(msg)
        except Exception as e:
            logger.exception(
                f"Failed to send error for request {request_id} "
                f"(code={code}, error={error}): {e}"
            )
