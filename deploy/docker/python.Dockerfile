FROM python:3.12-slim
WORKDIR /app
COPY apps/backends/python/ apps/backends/python/
COPY apps/hosts/ apps/hosts/
ENV PYTHONUNBUFFERED=1 PORT=3100 DZONE_HOST=0.0.0.0 DZONE_STORAGE_MODE=shared DZONE_SHARED_SQLITE_PATH=/data/platform.sqlite DZONE_FILE_STORAGE_PATH=/data/python-files
USER 1000:1000
EXPOSE 3100
HEALTHCHECK --interval=15s --timeout=5s CMD python -c "import urllib.request,json; assert json.load(urllib.request.urlopen('http://127.0.0.1:3100/health',timeout=3))['runtime']=='python'"
CMD ["python","apps/backends/python/app.py"]
