"""PayloadCMS upload client for generated images."""

import logging
from io import BytesIO

import httpx
from PIL import Image

from ..config import Config

logger = logging.getLogger(__name__)


class PayloadUploader:
    """Client for uploading images to PayloadCMS Media collection."""

    def __init__(self, config: Config):
        self.config = config
        self._client: httpx.AsyncClient | None = None

    async def __aenter__(self) -> "PayloadUploader":
        """Async context manager entry."""
        self._client = httpx.AsyncClient(
            base_url=self.config.payload_url,
            timeout=30.0,
        )
        return self

    async def __aexit__(self, *args) -> None:
        """Async context manager exit."""
        if self._client:
            await self._client.aclose()
            self._client = None

    @property
    def client(self) -> httpx.AsyncClient:
        """Get the HTTP client, creating if needed."""
        if self._client is None:
            self._client = httpx.AsyncClient(
                base_url=self.config.payload_url,
                timeout=30.0,
            )
        return self._client

    async def upload(
        self,
        image: Image.Image,
        filename: str,
        alt_text: str | None = None,
        session_id: str | None = None,
        character_id: str | None = None,
        world_pack_id: str | None = None,
        entity_type: str | None = None,
        entity_id: str | None = None,
        image_role: str | None = None,
        generation_prompt: str | None = None,
        generation_seed: int | None = None,
    ) -> tuple[str, str]:
        """Upload an image to PayloadCMS.

        Args:
            image: PIL Image to upload
            filename: Filename for the upload (e.g., "portrait_abc123.png")
            alt_text: Alt text for the image
            session_id: Associated session ID (metadata)
            character_id: Associated character ID (metadata)
            world_pack_id: Associated world pack ID (for entity images)
            entity_type: Type of entity (archetype, npc, monster, etc.)
            entity_id: ID of the entity within the world pack
            image_role: Role/purpose of the image (portrait, scene, etc.)
            generation_prompt: Prompt used to generate the image (for regeneration)
            generation_seed: Seed used for generation (for reproducibility)

        Returns:
            Tuple of (image_url, media_id)
        """
        # Convert image to bytes
        buffer = BytesIO()
        image.save(buffer, format="PNG", optimize=True)
        buffer.seek(0)

        # Build form data
        files = {
            "file": (filename, buffer, "image/png"),
        }

        data: dict[str, str] = {}
        if alt_text:
            data["alt"] = alt_text
        # Include session and character IDs as metadata
        if session_id:
            data["sessionId"] = session_id
        if character_id:
            data["characterId"] = character_id
        # Include world pack entity context
        if world_pack_id:
            data["worldPackId"] = world_pack_id
        if entity_type:
            data["entityType"] = entity_type
        if entity_id:
            data["entityId"] = entity_id
        if image_role:
            data["imageRole"] = image_role
        # Include generation metadata for reproducibility
        if generation_prompt:
            data["generationPrompt"] = generation_prompt
        if generation_seed is not None:
            data["generationSeed"] = str(generation_seed)

        # Add headers
        headers = {}
        if self.config.payload_api_key:
            headers["Authorization"] = f"Bearer {self.config.payload_api_key}"

        try:
            response = await self.client.post(
                "/api/media",
                files=files,
                data=data,
                headers=headers,
            )
            response.raise_for_status()

            result = response.json()
            doc = result.get("doc", result)

            media_id = doc.get("id", "")
            # Build URL from the response
            url = doc.get("url", "")
            if not url and "filename" in doc:
                url = f"/media/{doc['filename']}"

            logger.info(f"Uploaded image: {url} (id={media_id})")
            return url, str(media_id)

        except httpx.HTTPStatusError as e:
            logger.error(f"Upload failed: {e.response.status_code} {e.response.text}")
            raise
        except Exception as e:
            logger.exception(f"Upload error: {e}")
            raise

    async def close(self) -> None:
        """Close the HTTP client."""
        if self._client:
            await self._client.aclose()
            self._client = None
