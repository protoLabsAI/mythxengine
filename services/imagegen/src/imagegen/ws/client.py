"""WebSocket client for connecting to the Node.js server.

This client connects as a service to the Node.js WebSocket server,
receives image generation requests, and sends back progress/completion events.
"""

import asyncio
import json
import logging
from collections.abc import Callable
from typing import Any

import websockets
from websockets.asyncio.client import ClientConnection

from ..config import Config
from .messages import (
    ImageGenCancel,
    ImageGenRequest,
    InboundMessage,
    OutboundMessage,
)

logger = logging.getLogger(__name__)


class WebSocketClient:
    """WebSocket client that connects to the Node.js server as a service."""

    def __init__(self, config: Config):
        self.config = config
        self._ws: ClientConnection | None = None
        self._connected = asyncio.Event()
        self._shutdown = asyncio.Event()
        self._reconnect_delay = config.reconnect_delay
        self._message_handlers: list[Callable[[InboundMessage], Any]] = []

    @property
    def is_connected(self) -> bool:
        """Check if the WebSocket is connected."""
        return self._ws is not None and self._ws.state.name == "OPEN"

    def on_message(self, handler: Callable[[InboundMessage], Any]) -> Callable[[], None]:
        """Register a message handler. Returns an unsubscribe function.

        The unsubscribe function is idempotent - calling it multiple times is safe.
        """
        self._message_handlers.append(handler)

        def unsubscribe() -> None:
            # Safe removal - check if handler is in list before removing
            try:
                if handler in self._message_handlers:
                    self._message_handlers.remove(handler)
            except ValueError:
                # Handler was already removed, ignore
                pass

        return unsubscribe

    async def connect(self) -> None:
        """Connect to the WebSocket server with automatic reconnection."""
        while not self._shutdown.is_set():
            try:
                # Build connection URL with auth token if configured
                url = self.config.ws_url
                extra_headers = {}
                if self.config.service_auth_token:
                    extra_headers["Authorization"] = f"Bearer {self.config.service_auth_token}"

                logger.info(f"Connecting to {url}")
                async with websockets.connect(
                    url,
                    ping_interval=20,
                    ping_timeout=10,
                    additional_headers=extra_headers,
                ) as ws:
                    self._ws = ws
                    self._connected.set()
                    self._reconnect_delay = self.config.reconnect_delay
                    logger.info("Connected to Node.js WebSocket server")

                    try:
                        await self._receive_loop(ws)
                    except websockets.ConnectionClosed as e:
                        logger.warning(f"Connection closed: {e.code} {e.reason}")
                    finally:
                        self._ws = None
                        self._connected.clear()

            except (OSError, websockets.WebSocketException) as e:
                logger.error(f"Connection failed: {e}")

            if not self._shutdown.is_set():
                logger.info(f"Reconnecting in {self._reconnect_delay}s...")
                await asyncio.sleep(self._reconnect_delay)
                # Exponential backoff
                self._reconnect_delay = min(
                    self._reconnect_delay * 2, self.config.max_reconnect_delay
                )

    async def _receive_loop(self, ws: ClientConnection) -> None:
        """Process incoming messages."""
        async for message in ws:
            try:
                data = json.loads(message)
                parsed = self._parse_message(data)
                if parsed:
                    for handler in self._message_handlers:
                        try:
                            result = handler(parsed)
                            if asyncio.iscoroutine(result):
                                await result
                        except Exception as e:
                            logger.exception(f"Handler error: {e}")
            except json.JSONDecodeError as e:
                logger.warning(f"Invalid JSON: {e}")
            except Exception as e:
                logger.exception(f"Message processing error: {e}")

    def _parse_message(self, data: dict[str, Any]) -> InboundMessage | None:
        """Parse a raw message into a typed message object."""
        msg_type = data.get("type")

        # The message from Node.js has the payload nested inside
        # Extract the actual payload from the BusEvent structure
        payload_data = data.get("payload")
        if payload_data is None:
            # Maybe it's a direct message without BusEvent wrapper
            payload_data = data

        try:
            if msg_type == "IMAGEGEN_REQUEST":
                return ImageGenRequest(
                    type="IMAGEGEN_REQUEST",
                    channel="imagegen:requests",
                    payload=payload_data,
                )
            elif msg_type == "IMAGEGEN_CANCEL":
                return ImageGenCancel(
                    type="IMAGEGEN_CANCEL",
                    channel="imagegen:requests",
                    payload=payload_data,
                )
            else:
                logger.debug(f"Unknown message type: {msg_type}")
                return None
        except Exception as e:
            logger.warning(f"Failed to parse message: {e}")
            return None

    async def send(self, message: OutboundMessage) -> None:
        """Send a message to the Node.js server.

        Thread-safe: grabs a local reference to avoid TOCTOU race conditions.
        """
        # Grab local reference to avoid TOCTOU race
        ws = self._ws

        if ws is None or not self.is_connected:
            logger.warning("Cannot send - not connected")
            return

        try:
            await ws.send(message.model_dump_json())
        except websockets.ConnectionClosed:
            logger.warning("Connection closed while sending")
        except AttributeError:
            # ws became None between check and send
            logger.warning("Connection lost while sending")
        except Exception as e:
            logger.exception(f"Send error: {e}")

    async def wait_connected(self, timeout: float = 30.0) -> bool:
        """Wait for the WebSocket to connect."""
        try:
            await asyncio.wait_for(self._connected.wait(), timeout)
            return True
        except asyncio.TimeoutError:
            return False

    async def shutdown(self) -> None:
        """Gracefully shutdown the client."""
        self._shutdown.set()
        if self._ws:
            await self._ws.close()
