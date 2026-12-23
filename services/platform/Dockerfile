FROM python:3.12-slim

WORKDIR /app

COPY services/platform/requirements.txt ./requirements.txt
RUN pip install --no-cache-dir -r requirements.txt

COPY services/platform/ ./platform/
COPY services/rag/cached/ ./rag/cached/

EXPOSE 8000

CMD ["uvicorn", "platform.main:app", "--host", "0.0.0.0", "--port", "8000"]