# Build from the repo root: docker compose up --build
FROM python:3.11-slim

RUN apt-get update && apt-get install -y --no-install-recommends ffmpeg && rm -rf /var/lib/apt/lists/*

WORKDIR /app
COPY services/voice services/voice
COPY services/rag services/rag
COPY services/lawyers services/lawyers
COPY services/platform services/platform
RUN pip install --no-cache-dir -e services/voice -e services/rag -e services/lawyers -e services/platform

RUN useradd --create-home app
USER app
EXPOSE 8000
HEALTHCHECK --interval=30s --timeout=5s --start-period=30s \
  CMD ["python", "-c", "import urllib.request as u; u.urlopen('http://127.0.0.1:8000/health', timeout=4)"]

# No access log: it would keep her IP address and the time she asked for help.
CMD ["uvicorn", "shelaw_platform.main:app", "--host", "0.0.0.0", "--port", "8000", "--no-access-log"]
