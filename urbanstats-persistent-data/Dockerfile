# Not the 3.10 that the rest of the repo needs for pandas, since that no longer gets security fixes.
# The unit tests still run on 3.10, so the code has to work on both. The e2e image uses this version.
FROM python:3.13-slim-trixie@sha256:8ecf205d1da0963036b80808e1d91b2a92c6eb305ecf9e663b5b4934e33d0f1f

WORKDIR /app
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt
COPY urbanstats_persistent_data urbanstats_persistent_data

# A new volume mounted at /data takes its owner from here
RUN useradd app && install -d -o app /data
USER app
ENV URBANSTATS_PERSISTENT_DB=/data/db.sqlite3

# Browsers hold connections open, and without the timeout a restart waits for all of them to close
CMD ["uvicorn", "--host", "0.0.0.0", "--port", "8000", "--timeout-graceful-shutdown", "5", "urbanstats_persistent_data.main:app"]
