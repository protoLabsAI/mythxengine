"""SDXL Pipeline wrapper with progress callbacks and LoRA support."""

import logging
import time
from collections.abc import Callable
from dataclasses import dataclass
from io import BytesIO

import torch
from diffusers import (
    DiffusionPipeline,
    EulerDiscreteScheduler,
    StableDiffusionXLImg2ImgPipeline,
    StableDiffusionXLPipeline,
)
from PIL import Image

from ..config import Config
from .lora_manager import LoraManager
from .scheduler import QualityPreset, SchedulerConfig, get_scheduler_config
from .system_loras import SystemLoraManager

logger = logging.getLogger(__name__)


@dataclass
class GenerationResult:
    """Result of an image generation."""

    image: Image.Image
    seed: int
    width: int
    height: int
    generation_time_ms: int


# Type for progress callback: (step, total_steps, progress_pct)
ProgressCallback = Callable[[int, int, int], None]


class SDXLPipeline:
    """SDXL pipeline wrapper with progress streaming and LoRA support."""

    def __init__(self, config: Config):
        self.config = config
        self.lora_manager = LoraManager(config.lora_dir)
        self.system_lora_manager = SystemLoraManager(config.system_lora_dir)

        self._pipe: StableDiffusionXLPipeline | None = None
        self._img2img_pipe: StableDiffusionXLImg2ImgPipeline | None = None
        self._refiner: DiffusionPipeline | None = None
        self._compiled = False

    @property
    def is_loaded(self) -> bool:
        """Check if the pipeline is loaded."""
        return self._pipe is not None

    def load(self) -> None:
        """Load the SDXL model into memory."""
        if self._pipe is not None:
            return

        logger.info(f"Loading SDXL model: {self.config.model_id}")
        start = time.time()

        # Determine dtype
        dtype = torch.float16 if self.config.use_fp16 else torch.float32

        # Load base model
        self._pipe = StableDiffusionXLPipeline.from_pretrained(
            self.config.model_id,
            torch_dtype=dtype,
            use_safetensors=True,
            variant="fp16" if self.config.use_fp16 else None,
            cache_dir=str(self.config.model_cache_dir),
        )

        # Move to GPU
        if torch.cuda.is_available():
            self._pipe = self._pipe.to("cuda")
            logger.info(f"Using CUDA device: {torch.cuda.get_device_name()}")
        elif torch.backends.mps.is_available():
            self._pipe = self._pipe.to("mps")
            logger.info("Using MPS (Apple Silicon)")
        else:
            logger.warning("No GPU available, using CPU (very slow)")

        # Enable memory optimizations
        self._pipe.enable_attention_slicing()

        # Use Euler scheduler for speed
        self._pipe.scheduler = EulerDiscreteScheduler.from_config(
            self._pipe.scheduler.config
        )

        # Create img2img pipeline sharing components
        self._img2img_pipe = StableDiffusionXLImg2ImgPipeline(
            vae=self._pipe.vae,
            text_encoder=self._pipe.text_encoder,
            text_encoder_2=self._pipe.text_encoder_2,
            tokenizer=self._pipe.tokenizer,
            tokenizer_2=self._pipe.tokenizer_2,
            unet=self._pipe.unet,
            scheduler=self._pipe.scheduler,
        )

        # Compile for speed (PyTorch 2.0+)
        # Use "default" mode instead of "reduce-overhead" — CUDA graphs in
        # reduce-overhead mode cause subprocess crashes in Docker containers.
        if self.config.use_torch_compile and not self._compiled:
            try:
                logger.info("Compiling model with torch.compile (default mode)...")
                self._pipe.unet = torch.compile(
                    self._pipe.unet, mode="default", fullgraph=False
                )
                self._compiled = True
                logger.info("Model compiled successfully")
            except Exception as e:
                logger.warning(f"torch.compile failed, continuing without: {e}")

        elapsed = time.time() - start
        logger.info(f"Model loaded in {elapsed:.1f}s")

        # Pre-download Lightning LoRA if enabled (doesn't load into pipeline yet)
        if self.config.use_lightning:
            logger.info("Ensuring SDXL Lightning LoRA is available...")
            if self.system_lora_manager.get_lightning_path():
                logger.info("Lightning LoRA ready for use")
            else:
                logger.warning("Failed to get Lightning LoRA - fast mode unavailable")

    def _configure_scheduler_for_lightning(self, scheduler_config: SchedulerConfig) -> None:
        """Configure the scheduler for Lightning mode.

        Lightning requires EulerDiscreteScheduler with timestep_spacing="trailing".
        """
        if self._pipe is None:
            return

        if scheduler_config.use_lightning and scheduler_config.timestep_spacing == "trailing":
            # Reconfigure scheduler with trailing timesteps
            self._pipe.scheduler = EulerDiscreteScheduler.from_config(
                self._pipe.scheduler.config,
                timestep_spacing="trailing",
            )
            logger.debug("Configured scheduler for Lightning mode (trailing timesteps)")
        else:
            # Reset to default scheduler config
            self._pipe.scheduler = EulerDiscreteScheduler.from_config(
                self._pipe.scheduler.config,
                timestep_spacing="leading",
            )

    def _load_refiner(self) -> None:
        """Load the refiner model (lazy loading)."""
        if self._refiner is not None:
            return

        logger.info(f"Loading SDXL refiner: {self.config.refiner_id}")
        dtype = torch.float16 if self.config.use_fp16 else torch.float32

        self._refiner = DiffusionPipeline.from_pretrained(
            self.config.refiner_id,
            torch_dtype=dtype,
            use_safetensors=True,
            variant="fp16" if self.config.use_fp16 else None,
            cache_dir=str(self.config.model_cache_dir),
        )

        if torch.cuda.is_available():
            self._refiner = self._refiner.to("cuda")
        elif torch.backends.mps.is_available():
            self._refiner = self._refiner.to("mps")

        self._refiner.enable_attention_slicing()

    def unload(self) -> None:
        """Unload models from memory."""
        if self._pipe is not None:
            del self._pipe
            self._pipe = None

        if self._img2img_pipe is not None:
            del self._img2img_pipe
            self._img2img_pipe = None

        if self._refiner is not None:
            del self._refiner
            self._refiner = None

        self.lora_manager.clear_memory()
        self.system_lora_manager.reset_state()

        if torch.cuda.is_available():
            torch.cuda.empty_cache()

        logger.info("Models unloaded")

    def generate_txt2img(
        self,
        prompt: str,
        negative_prompt: str | None = None,
        width: int = 1024,
        height: int = 1024,
        seed: int | None = None,
        quality: QualityPreset | str = QualityPreset.STANDARD,
        loras: list[tuple[str, float]] | None = None,
        cfg_scale: float | None = None,
        on_progress: ProgressCallback | None = None,
        cancel_check: Callable[[], bool] | None = None,
    ) -> GenerationResult | None:
        """Generate an image from a text prompt.

        Args:
            prompt: The text prompt
            negative_prompt: Negative prompt (what to avoid)
            width: Output width (512, 768, or 1024)
            height: Output height (512, 768, or 1024)
            seed: Random seed for reproducibility
            quality: Quality preset
            loras: List of (lora_name, weight) tuples
            cfg_scale: Classifier-free guidance scale (None = use preset default)
            on_progress: Callback for progress updates
            cancel_check: Function returning True if cancelled

        Returns:
            GenerationResult or None if cancelled
        """
        if not self.is_loaded:
            self.load()

        scheduler_config = get_scheduler_config(quality)
        steps = scheduler_config.steps

        # Determine CFG scale - use provided value, preset default, or clamp for Lightning
        guidance_scale = cfg_scale if cfg_scale is not None else scheduler_config.default_cfg
        if scheduler_config.use_lightning and guidance_scale > 2.0:
            logger.warning(
                f"CFG scale {guidance_scale} too high for Lightning mode, clamping to 2.0"
            )
            guidance_scale = 2.0

        # Configure scheduler for Lightning mode if needed
        self._configure_scheduler_for_lightning(scheduler_config)

        # Set up seed
        if seed is None:
            seed = torch.randint(0, 2**32, (1,)).item()
        generator = torch.Generator(device=self._pipe.device).manual_seed(seed)

        # Prepare system LoRAs for Lightning mode
        system_lora_paths = None
        if scheduler_config.use_lightning:
            lightning_path = self.system_lora_manager.get_lightning_path()
            if lightning_path:
                system_lora_paths = [(
                    self.system_lora_manager.get_lightning_adapter_name(),
                    str(lightning_path),
                    1.0,
                )]

        # Apply LoRAs (system + content)
        self.lora_manager.apply_loras(self._pipe, loras or [], system_lora_paths)

        # Progress tracking
        start_time = time.time()
        last_progress = [0]

        def step_callback(pipe, step: int, timestep, callback_kwargs):
            if cancel_check and cancel_check():
                raise InterruptedError("Generation cancelled")

            progress = int((step / steps) * 100)
            if progress >= last_progress[0] + 5:  # Report every 5%
                last_progress[0] = progress
                if on_progress:
                    on_progress(step, steps, progress)

            return callback_kwargs

        # Generate
        try:
            if scheduler_config.use_refiner:
                # Two-stage generation with refiner (not compatible with Lightning)
                self._load_refiner()

                # Base model generates up to refiner_start
                base_steps = int(steps * scheduler_config.refiner_start)
                refiner_steps = steps - base_steps

                # Generate base latents
                base_output = self._pipe(
                    prompt=prompt,
                    negative_prompt=negative_prompt,
                    width=width,
                    height=height,
                    num_inference_steps=steps,
                    denoising_end=scheduler_config.refiner_start,
                    guidance_scale=guidance_scale,
                    generator=generator,
                    output_type="latent",
                    callback_on_step_end=step_callback,
                )

                # Refine
                result = self._refiner(
                    prompt=prompt,
                    negative_prompt=negative_prompt,
                    image=base_output.images,
                    num_inference_steps=steps,
                    denoising_start=scheduler_config.refiner_start,
                    guidance_scale=guidance_scale,
                    generator=generator,
                )
            else:
                # Single-stage generation (includes Lightning mode)
                result = self._pipe(
                    prompt=prompt,
                    negative_prompt=negative_prompt,
                    width=width,
                    height=height,
                    num_inference_steps=steps,
                    guidance_scale=guidance_scale,
                    generator=generator,
                    callback_on_step_end=step_callback,
                )

        except InterruptedError:
            logger.info("Generation cancelled")
            return None

        generation_time = int((time.time() - start_time) * 1000)

        return GenerationResult(
            image=result.images[0],
            seed=seed,
            width=width,
            height=height,
            generation_time_ms=generation_time,
        )

    def generate_img2img(
        self,
        init_image: Image.Image | bytes,
        prompt: str,
        negative_prompt: str | None = None,
        strength: float = 0.7,
        seed: int | None = None,
        quality: QualityPreset | str = QualityPreset.STANDARD,
        loras: list[tuple[str, float]] | None = None,
        cfg_scale: float | None = None,
        on_progress: ProgressCallback | None = None,
        cancel_check: Callable[[], bool] | None = None,
    ) -> GenerationResult | None:
        """Generate an image variation from an existing image.

        Args:
            init_image: Starting image (PIL Image or bytes)
            prompt: The text prompt
            negative_prompt: Negative prompt
            strength: Denoising strength (0.0-1.0)
            seed: Random seed
            quality: Quality preset
            loras: List of (lora_name, weight) tuples
            cfg_scale: Classifier-free guidance scale (None = use preset default)
            on_progress: Progress callback
            cancel_check: Cancellation check

        Returns:
            GenerationResult or None if cancelled
        """
        if not self.is_loaded:
            self.load()

        # Convert bytes to PIL if needed
        if isinstance(init_image, bytes):
            init_image = Image.open(BytesIO(init_image))

        # Ensure RGB
        if init_image.mode != "RGB":
            init_image = init_image.convert("RGB")

        scheduler_config = get_scheduler_config(quality)
        # Effective steps based on strength (ensure at least 1 to avoid division by zero)
        effective_steps = max(1, int(scheduler_config.steps * strength))
        steps = scheduler_config.steps

        # Determine CFG scale - use provided value, preset default, or clamp for Lightning
        guidance_scale = cfg_scale if cfg_scale is not None else scheduler_config.default_cfg
        if scheduler_config.use_lightning and guidance_scale > 2.0:
            logger.warning(
                f"CFG scale {guidance_scale} too high for Lightning mode, clamping to 2.0"
            )
            guidance_scale = 2.0

        # Configure scheduler for Lightning mode if needed
        self._configure_scheduler_for_lightning(scheduler_config)

        # Set up seed
        if seed is None:
            seed = torch.randint(0, 2**32, (1,)).item()
        generator = torch.Generator(device=self._pipe.device).manual_seed(seed)

        # Prepare system LoRAs for Lightning mode
        system_lora_paths = None
        if scheduler_config.use_lightning:
            lightning_path = self.system_lora_manager.get_lightning_path()
            if lightning_path:
                system_lora_paths = [(
                    self.system_lora_manager.get_lightning_adapter_name(),
                    str(lightning_path),
                    1.0,
                )]

        # Apply LoRAs (system + content)
        self.lora_manager.apply_loras(self._pipe, loras or [], system_lora_paths)

        # Progress tracking
        start_time = time.time()
        last_progress = [0]

        def step_callback(pipe, step: int, timestep, callback_kwargs):
            if cancel_check and cancel_check():
                raise InterruptedError("Generation cancelled")

            progress = int((step / effective_steps) * 100)
            if progress >= last_progress[0] + 5:
                last_progress[0] = progress
                if on_progress:
                    on_progress(step, effective_steps, progress)

            return callback_kwargs

        try:
            result = self._img2img_pipe(
                prompt=prompt,
                negative_prompt=negative_prompt,
                image=init_image,
                strength=strength,
                num_inference_steps=steps,
                guidance_scale=guidance_scale,
                generator=generator,
                callback_on_step_end=step_callback,
            )
        except InterruptedError:
            logger.info("Generation cancelled")
            return None

        generation_time = int((time.time() - start_time) * 1000)
        output_image = result.images[0]

        return GenerationResult(
            image=output_image,
            seed=seed,
            width=output_image.width,
            height=output_image.height,
            generation_time_ms=generation_time,
        )

    def warmup(self) -> None:
        """Warm up the pipeline with a small generation."""
        if not self.is_loaded:
            self.load()

        logger.info("Warming up pipeline...")
        start = time.time()

        # Small test generation
        self.generate_txt2img(
            prompt="test",
            width=512,
            height=512,
            quality=QualityPreset.FAST,
        )

        elapsed = time.time() - start
        logger.info(f"Warmup complete in {elapsed:.1f}s")
