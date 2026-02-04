"""Cancellation token for async operations."""

import asyncio
import threading


class CancellationToken:
    """Thread-safe cancellation token for async operations.

    Used to signal cancellation to long-running operations like
    image generation.
    """

    def __init__(self):
        self._cancelled = threading.Event()
        self._async_event: asyncio.Event | None = None

    @property
    def is_cancelled(self) -> bool:
        """Check if cancellation has been requested."""
        return self._cancelled.is_set()

    def cancel(self) -> None:
        """Request cancellation."""
        self._cancelled.set()
        if self._async_event:
            # Set the async event from whatever thread we're in
            try:
                self._async_event.set()
            except RuntimeError:
                pass  # Event loop might not be running

    def reset(self) -> None:
        """Reset the token for reuse."""
        self._cancelled.clear()
        if self._async_event:
            self._async_event.clear()

    def check(self) -> None:
        """Raise InterruptedError if cancelled."""
        if self.is_cancelled:
            raise InterruptedError("Operation cancelled")

    def bind_async_event(self, event: asyncio.Event) -> None:
        """Bind an asyncio Event to this token."""
        self._async_event = event

    def __call__(self) -> bool:
        """Callable interface for progress callbacks."""
        return self.is_cancelled


class CancellationTokenSource:
    """Factory for creating and managing cancellation tokens."""

    def __init__(self):
        self._tokens: dict[str, CancellationToken] = {}

    def create(self, request_id: str) -> CancellationToken:
        """Create a new cancellation token for a request."""
        token = CancellationToken()
        self._tokens[request_id] = token
        return token

    def cancel(self, request_id: str) -> bool:
        """Cancel a request by ID.

        Returns True if the request was found and cancelled.
        """
        token = self._tokens.get(request_id)
        if token:
            token.cancel()
            return True
        return False

    def remove(self, request_id: str) -> None:
        """Remove a token after the request is complete."""
        self._tokens.pop(request_id, None)

    def cancel_all(self) -> None:
        """Cancel all pending requests."""
        for token in self._tokens.values():
            token.cancel()
        self._tokens.clear()
