FROM python:3.12-slim-bookworm
RUN apt-get update && apt-get install -y --no-install-recommends ffmpeg ca-certificates && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY cloud_backend.py cloud_worker.py social.py downloads.py media.py effects.py ./
RUN useradd --create-home --uid 10001 videoedit
USER videoedit
ENV PYTHONUNBUFFERED=1
EXPOSE 10000
CMD ["python","cloud_backend.py"]
