"""Tests for WebSocket message schemas."""

import pytest
from pydantic import ValidationError

from imagegen.ws.messages import (
    ErrorCode,
    GenerationMode,
    GenerationPhase,
    ImageGenCancel,
    ImageGenCancelPayload,
    ImageGenComplete,
    ImageGenCompletePayload,
    ImageGenError,
    ImageGenErrorPayload,
    ImageGenProgress,
    ImageGenProgressPayload,
    ImageGenRequest,
    ImageGenRequestPayload,
    LoraConfig,
    QualityTier,
)


class TestImageGenRequest:
    """Tests for ImageGenRequest schema."""

    def test_minimal_request(self):
        """Test minimal valid request."""
        payload = ImageGenRequestPayload(
            requestId="test-123",
            prompt="A fantasy warrior",
        )
        request = ImageGenRequest(payload=payload)

        assert request.type == "IMAGEGEN_REQUEST"
        assert request.channel == "imagegen:requests"
        assert request.payload.requestId == "test-123"
        assert request.payload.prompt == "A fantasy warrior"
        assert request.payload.mode == GenerationMode.TXT2IMG
        assert request.payload.width == 1024
        assert request.payload.height == 1024
        assert request.payload.quality == QualityTier.STANDARD

    def test_full_request(self):
        """Test request with all options."""
        payload = ImageGenRequestPayload(
            requestId="test-456",
            mode=GenerationMode.IMG2IMG,
            prompt="A fantasy warrior in armor",
            negativePrompt="blurry, low quality",
            width=768,
            height=1024,
            steps=40,
            cfgScale=10.0,
            seed=12345,
            quality=QualityTier.HIGHEST,
            loras=[LoraConfig(name="fantasy_style", weight=0.8)],
            initImageUrl="http://example.com/image.png",
            strength=0.7,
            sessionId="session-abc",
            characterId="char-xyz",
        )
        request = ImageGenRequest(payload=payload)

        assert request.payload.mode == GenerationMode.IMG2IMG
        assert request.payload.steps == 40
        assert len(request.payload.loras) == 1
        assert request.payload.loras[0].name == "fantasy_style"

    def test_invalid_width(self):
        """Test that invalid width is rejected."""
        with pytest.raises(ValidationError):
            ImageGenRequestPayload(
                requestId="test",
                prompt="test",
                width=800,  # Invalid - must be 512, 768, or 1024
            )

    def test_invalid_steps_high(self):
        """Test that steps above max is rejected."""
        with pytest.raises(ValidationError):
            ImageGenRequestPayload(
                requestId="test",
                prompt="test",
                steps=100,  # Max is 50
            )

    def test_invalid_steps_low(self):
        """Test that steps below min is rejected."""
        with pytest.raises(ValidationError):
            ImageGenRequestPayload(
                requestId="test",
                prompt="test",
                steps=5,  # Min is 10
            )

    def test_valid_low_steps(self):
        """Test that steps at minimum is accepted."""
        payload = ImageGenRequestPayload(
            requestId="test",
            prompt="test",
            steps=10,  # Minimum allowed
        )
        assert payload.steps == 10

    def test_empty_prompt(self):
        """Test that empty prompt is rejected."""
        with pytest.raises(ValidationError):
            ImageGenRequestPayload(
                requestId="test",
                prompt="",
            )


class TestImageGenProgress:
    """Tests for ImageGenProgress schema."""

    def test_create_progress(self):
        """Test creating progress message."""
        payload = ImageGenProgressPayload(
            requestId="test-123",
            phase=GenerationPhase.GENERATING,
            step=15,
            totalSteps=30,
            progress=50,
            message="Step 15/30",
        )
        progress = ImageGenProgress.create("test-123", payload)

        assert progress.type == "IMAGEGEN_PROGRESS"
        assert progress.channel == "imagegen:test-123:progress"
        assert progress.payload.phase == GenerationPhase.GENERATING
        assert progress.payload.progress == 50

    def test_progress_with_eta(self):
        """Test progress with ETA."""
        payload = ImageGenProgressPayload(
            requestId="test-123",
            phase=GenerationPhase.GENERATING,
            step=10,
            totalSteps=30,
            progress=33,
            eta=4.5,
        )
        progress = ImageGenProgress.create("test-123", payload)

        assert progress.payload.eta == 4.5


class TestImageGenComplete:
    """Tests for ImageGenComplete schema."""

    def test_create_complete(self):
        """Test creating completion message."""
        payload = ImageGenCompletePayload(
            requestId="test-123",
            imageUrl="/media/generated_abc123.png",
            mediaId="media-xyz",
            width=1024,
            height=1024,
            seed=12345,
            generationTimeMs=5200,
        )
        complete = ImageGenComplete.create("test-123", payload)

        assert complete.type == "IMAGEGEN_COMPLETE"
        assert complete.channel == "imagegen:test-123:progress"
        assert complete.payload.imageUrl == "/media/generated_abc123.png"
        assert complete.payload.generationTimeMs == 5200


class TestImageGenError:
    """Tests for ImageGenError schema."""

    def test_create_error(self):
        """Test creating error message."""
        payload = ImageGenErrorPayload(
            requestId="test-123",
            error="GPU out of memory",
            code=ErrorCode.GPU_ERROR,
        )
        error = ImageGenError.create("test-123", payload)

        assert error.type == "IMAGEGEN_ERROR"
        assert error.channel == "imagegen:test-123:progress"
        assert error.payload.code == ErrorCode.GPU_ERROR

    def test_all_error_codes(self):
        """Test all error codes are valid."""
        for code in ErrorCode:
            payload = ImageGenErrorPayload(
                requestId="test",
                error="Test error",
                code=code,
            )
            assert payload.code == code


class TestImageGenCancel:
    """Tests for ImageGenCancel schema."""

    def test_cancel_request(self):
        """Test creating cancel message."""
        cancel = ImageGenCancel(
            payload=ImageGenCancelPayload(requestId="test-123")
        )

        assert cancel.type == "IMAGEGEN_CANCEL"
        assert cancel.channel == "imagegen:requests"
        assert cancel.payload.requestId == "test-123"
