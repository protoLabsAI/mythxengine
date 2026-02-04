"""Tests for the SDXL pipeline (mocked)."""

import pytest
from unittest.mock import MagicMock, patch
from pathlib import Path

from imagegen.pipeline.scheduler import QualityPreset, get_scheduler_config
from imagegen.pipeline.lora_manager import LoraManager
from imagegen.queue.cancellation import CancellationToken, CancellationTokenSource


class TestQualityPresets:
    """Tests for quality tier presets."""

    def test_fast_preset(self):
        """Test fast quality preset."""
        config = get_scheduler_config(QualityPreset.FAST)
        assert config.steps == 25
        assert config.use_refiner is False

    def test_standard_preset(self):
        """Test standard quality preset."""
        config = get_scheduler_config(QualityPreset.STANDARD)
        assert config.steps == 30
        assert config.use_refiner is False

    def test_highest_preset(self):
        """Test highest quality preset."""
        config = get_scheduler_config(QualityPreset.HIGHEST)
        assert config.steps == 40
        assert config.use_refiner is True
        assert config.refiner_start == 0.7

    def test_string_preset(self):
        """Test getting preset by string name."""
        config = get_scheduler_config("standard")
        assert config.steps == 30


class TestLoraManager:
    """Tests for LoRA manager."""

    def test_init_with_missing_dir(self, tmp_path):
        """Test initialization with non-existent directory."""
        manager = LoraManager(tmp_path / "nonexistent")
        assert manager.available_loras == []

    def test_scan_loras(self, tmp_path):
        """Test scanning for LoRA files."""
        # Create some fake LoRA files
        lora_dir = tmp_path / "loras"
        lora_dir.mkdir()
        (lora_dir / "fantasy.safetensors").touch()
        (lora_dir / "scifi.safetensors").touch()

        # Create subdirectory with LoRA
        subdir = lora_dir / "styles"
        subdir.mkdir()
        (subdir / "anime.safetensors").touch()

        manager = LoraManager(lora_dir)

        assert "fantasy" in manager.available_loras
        assert "scifi" in manager.available_loras
        assert "styles/anime" in manager.available_loras

    def test_get_lora_path(self, tmp_path):
        """Test getting LoRA path by name."""
        lora_dir = tmp_path / "loras"
        lora_dir.mkdir()
        lora_path = lora_dir / "test.safetensors"
        lora_path.touch()

        manager = LoraManager(lora_dir)

        assert manager.get_lora_path("test") == lora_path
        assert manager.get_lora_path("nonexistent") is None


class TestCancellationToken:
    """Tests for cancellation tokens."""

    def test_initial_state(self):
        """Test token starts not cancelled."""
        token = CancellationToken()
        assert token.is_cancelled is False

    def test_cancel(self):
        """Test cancellation."""
        token = CancellationToken()
        token.cancel()
        assert token.is_cancelled is True

    def test_reset(self):
        """Test resetting token."""
        token = CancellationToken()
        token.cancel()
        token.reset()
        assert token.is_cancelled is False

    def test_check_raises(self):
        """Test check() raises when cancelled."""
        token = CancellationToken()
        token.cancel()
        with pytest.raises(InterruptedError):
            token.check()

    def test_callable_interface(self):
        """Test using token as callable."""
        token = CancellationToken()
        assert token() is False
        token.cancel()
        assert token() is True


class TestCancellationTokenSource:
    """Tests for cancellation token source."""

    def test_create_token(self):
        """Test creating tokens."""
        source = CancellationTokenSource()
        token = source.create("request-1")

        assert token.is_cancelled is False

    def test_cancel_by_id(self):
        """Test cancelling by request ID."""
        source = CancellationTokenSource()
        token = source.create("request-1")

        result = source.cancel("request-1")
        assert result is True
        assert token.is_cancelled is True

    def test_cancel_unknown_id(self):
        """Test cancelling unknown ID."""
        source = CancellationTokenSource()
        result = source.cancel("unknown")
        assert result is False

    def test_remove_token(self):
        """Test removing token."""
        source = CancellationTokenSource()
        source.create("request-1")
        source.remove("request-1")

        # Should return False since token was removed
        result = source.cancel("request-1")
        assert result is False

    def test_cancel_all(self):
        """Test cancelling all tokens."""
        source = CancellationTokenSource()
        token1 = source.create("request-1")
        token2 = source.create("request-2")

        source.cancel_all()

        assert token1.is_cancelled is True
        assert token2.is_cancelled is True
