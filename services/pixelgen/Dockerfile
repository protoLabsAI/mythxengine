# PixelGen — SDXL pixel art generation microservice
# Requires NVIDIA GPU with CUDA support
#
# Build:  docker build -t pixelgen .
# Run:    docker run --gpus '"device=1"' -p 7863:7863 \
#           -v /mnt/models/huggingface:/models/huggingface \
#           -v /mnt/data/models-cold/system_loras:/models/system_loras \
#           pixelgen

FROM nvidia/cuda:12.8.0-runtime-ubuntu24.04

ENV DEBIAN_FRONTEND=noninteractive

RUN apt-get update && apt-get install -y --no-install-recommends \
    python3 python3-pip python3-venv python3-dev \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /app

RUN python3 -m venv /opt/venv
ENV PATH="/opt/venv/bin:$PATH"

# Install deps (layer cached separately from source)
COPY pyproject.toml ./

# Install PyTorch with CUDA 12.8 from the PyTorch index FIRST,
# then the rest of the deps from pyproject.toml
RUN pip install --no-cache-dir --upgrade pip && \
    pip install --no-cache-dir torch --index-url https://download.pytorch.org/whl/cu128 && \
    pip install --no-cache-dir ".[all]" 2>/dev/null || pip install --no-cache-dir .

# Copy source
COPY src/ src/

ENV PYTHONUNBUFFERED=1
ENV PYTHONPATH=/app/src
ENV HF_HOME=/models/huggingface
ENV SYSTEM_LORA_DIR=/models/system_loras

EXPOSE 7863

HEALTHCHECK --interval=30s --timeout=10s --start-period=120s --retries=3 \
    CMD python3 -c "import urllib.request; urllib.request.urlopen('http://localhost:7863/health')" || exit 1

CMD ["python3", "-m", "pixelgen.main"]
