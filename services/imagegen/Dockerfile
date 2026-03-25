# imagegen bridge — WebSocket→pixelgen HTTP proxy + PayloadCMS upload
# No GPU, no torch, no SDXL — all generation via pixelgen microservice

FROM python:3.12-slim

WORKDIR /app

# Install Python dependencies
COPY pyproject.toml README.md ./
RUN pip install --no-cache-dir --upgrade pip && \
    pip install --no-cache-dir .

# Copy source code
COPY src/ src/

# Environment variables
ENV PYTHONUNBUFFERED=1
ENV PYTHONPATH=/app/src

# PIXELGEN_URL is required at runtime
# ENV PIXELGEN_URL=http://pixelgen:7863

# Health check — verify the service can import and config loads
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
    CMD python -c "from imagegen.config import get_config; get_config()" || exit 1

CMD ["python", "-m", "imagegen.main"]
