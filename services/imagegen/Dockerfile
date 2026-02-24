# SDXL Image Generation Service
# Requires NVIDIA GPU with CUDA support

FROM nvidia/cuda:12.1.1-cudnn8-runtime-ubuntu22.04

# Prevent interactive prompts
ENV DEBIAN_FRONTEND=noninteractive

# Install Python and system dependencies
# gcc/g++ needed for triton/torch.compile JIT compilation
RUN apt-get update && apt-get install -y \
    python3.11 \
    python3.11-venv \
    python3-pip \
    python3.11-dev \
    libgl1-mesa-glx \
    libglib2.0-0 \
    gcc \
    g++ \
    && rm -rf /var/lib/apt/lists/*

# Create app directory
WORKDIR /app

# Create virtual environment
RUN python3.11 -m venv /opt/venv
ENV PATH="/opt/venv/bin:$PATH"

# Install Python dependencies
COPY pyproject.toml README.md ./
RUN pip install --no-cache-dir --upgrade pip && \
    pip install --no-cache-dir .

# Copy source code
COPY src/ src/

# Create models directory
RUN mkdir -p models/sdxl models/loras

# Environment variables
ENV PYTHONUNBUFFERED=1
ENV PYTHONPATH=/app/src
# Disable torch.compile by default in Docker — reduce-overhead mode
# causes subprocess crashes during triton JIT in containers.
# Set USE_TORCH_COMPILE=true to opt in after verifying stability.
ENV USE_TORCH_COMPILE=false

# Health check - exits non-zero when CUDA is unavailable
HEALTHCHECK --interval=30s --timeout=10s --start-period=60s --retries=3 \
    CMD python -c "import sys, torch; sys.exit(0 if torch.cuda.is_available() else 1)" || exit 1

# Run the service
CMD ["python", "-m", "imagegen.main"]
