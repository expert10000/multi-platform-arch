from __future__ import annotations

import argparse
import json
import os
import re
import threading
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import parse_qs, unquote, urlparse

from document_service import ApiError, DocumentService, JOB_TYPES, require_text
from repository import InMemoryPlatformRepository, PlatformRepository
from sqlite_repository import SqlitePlatformRepository


REPO_ROOT = Path(__file__).resolve().parents[3]
ADMIN_ROOT = REPO_ROOT / "apps" / "hosts" / "admin" / "public"
WEB_ROOT = REPO_ROOT / "apps" / "hosts" / "web" / "public"
SHARED_ROOT = REPO_ROOT / "apps" / "hosts" / "shared" / "public"


class JobWorker:
    def __init__(self, repository: PlatformRepository, poll_interval: float = 0.25):
        self.repository = repository
        self.poll_interval = poll_interval
        self.stop_event = threading.Event()
        self.thread = threading.Thread(target=self.run, name="dzone-python-worker", daemon=True)

    def start(self) -> None:
        self.thread.start()

    def stop(self) -> None:
        self.stop_event.set()
        self.thread.join(timeout=2)

    def run(self) -> None:
        while not self.stop_event.is_set():
            job = self.repository.next_queued_job()
            if not job:
                self.stop_event.wait(self.poll_interval)
                continue
            self.process(job)

    def process(self, job: dict) -> None:
        self.repository.update_job_status(job["id"], "running")
        try:
            self.run_handler(job)
            self.repository.update_job_status(job["id"], "completed")
        except Exception:
            self.repository.update_job_status(job["id"], "failed")

    def run_handler(self, job: dict) -> None:
        if job["type"] not in JOB_TYPES:
            raise ValueError(f"Unsupported job type {job['type']}")
        time.sleep(0.02)


class RequestHandler(BaseHTTPRequestHandler):
    service: DocumentService

    def do_GET(self) -> None:
        self.handle_request("GET")

    def do_POST(self) -> None:
        self.handle_request("POST")

    def do_PUT(self) -> None:
        self.handle_request("PUT")

    def do_DELETE(self) -> None:
        self.handle_request("DELETE")

    def do_OPTIONS(self) -> None:
        self.send_response(204)
        self.send_cors_headers()
        self.end_headers()

    def handle_request(self, method: str) -> None:
        try:
            parsed = urlparse(self.path)
            path = parsed.path
            query = parse_qs(parsed.query)

            if method == "GET" and self.try_send_static(path):
                return

            if method == "GET" and path == "/health":
                return self.send_json(200, {"ok": True, "runtime": "python"})

            if method == "GET" and path == "/workspaces":
                return self.send_json(200, self.service.list_workspaces())

            if method == "POST" and path == "/workspaces":
                return self.send_json(201, self.service.create_workspace(self.read_json()))

            workspace_match = re.fullmatch(r"/workspaces/([^/]+)", path)
            if method == "GET" and workspace_match:
                return self.send_json(200, self.service.get_workspace(unquote(workspace_match.group(1))))

            if method == "GET" and path == "/documents":
                workspace_id = first_query_value(query, "workspaceId")
                return self.send_json(200, self.service.list_documents(workspace_id))

            if method == "POST" and path == "/documents":
                return self.send_json(201, self.service.create_document(self.read_json()))

            file_match = re.fullmatch(r"/documents/([^/]+)/file", path)
            if method == "POST" and file_match:
                document_id = unquote(file_match.group(1))
                file_name = unquote(require_text(self.headers.get("x-file-name"), "x-file-name header"))
                mime_type = self.headers.get("content-type", "application/octet-stream")
                document = self.service.attach_file(document_id, file_name, mime_type, self.read_body())
                job = self.service.enqueue_job(document_id, "extract-text")
                return self.send_json(202, {"document": document, "job": job})

            process_match = re.fullmatch(r"/documents/([^/]+)/process", path)
            if method == "POST" and process_match:
                payload = self.read_json(default={})
                job = self.service.enqueue_job(
                    unquote(process_match.group(1)),
                    payload.get("type", "extract-text"),
                )
                return self.send_json(202, job)

            document_match = re.fullmatch(r"/documents/([^/]+)", path)
            if document_match:
                document_id = unquote(document_match.group(1))
                if method == "GET":
                    return self.send_json(200, self.service.get_document(document_id))
                if method == "PUT":
                    return self.send_json(200, self.service.update_document(document_id, self.read_json()))
                if method == "DELETE":
                    self.service.delete_document(document_id)
                    self.send_response(204)
                    self.send_cors_headers()
                    self.end_headers()
                    return

            if method == "GET" and path == "/jobs":
                return self.send_json(200, self.service.list_jobs(first_query_value(query, "documentId", required=False)))

            job_match = re.fullmatch(r"/jobs/([^/]+)", path)
            if method == "GET" and job_match:
                return self.send_json(200, self.service.get_job(unquote(job_match.group(1))))

            raise ApiError(404, f"Route '{method} {path}' was not found.")
        except ApiError as error:
            self.send_json(error.status_code, {"error": error.message})
        except json.JSONDecodeError:
            self.send_json(400, {"error": "Invalid JSON body."})
        except Exception:
            self.send_json(500, {"error": "Internal server error."})

    def read_body(self) -> bytes:
        content_length = int(self.headers.get("content-length", "0"))
        return self.rfile.read(content_length)

    def read_json(self, default: dict | None = None) -> dict:
        body = self.read_body()
        if not body and default is not None:
            return default
        if not body:
            return {}
        return json.loads(body.decode("utf-8"))

    def send_json(self, status_code: int, payload) -> None:
        content = json.dumps(payload).encode("utf-8")
        self.send_response(status_code)
        self.send_header("content-type", "application/json; charset=utf-8")
        self.send_header("content-length", str(len(content)))
        self.send_cors_headers()
        self.end_headers()
        self.wfile.write(content)

    def send_cors_headers(self) -> None:
        self.send_header("access-control-allow-origin", "*")
        self.send_header("access-control-allow-methods", "GET, POST, PUT, DELETE, OPTIONS")
        self.send_header("access-control-allow-headers", "content-type, x-file-name")

    def try_send_static(self, path: str) -> bool:
        target = static_target_for(path)
        if not target:
            return False
        root, relative_path = target
        file_path = (root / relative_path).resolve()
        if not str(file_path).startswith(str(root.resolve())) or not file_path.exists() or file_path.is_dir():
            return False
        content = file_path.read_bytes()
        self.send_response(200)
        self.send_header("content-type", content_type_for(file_path))
        self.send_header("content-length", str(len(content)))
        self.send_header("cache-control", "no-store")
        self.send_cors_headers()
        self.end_headers()
        self.wfile.write(content)
        return True

    def log_message(self, format: str, *args) -> None:
        return


def first_query_value(query: dict, key: str, required: bool = True) -> str | None:
    values = query.get(key)
    if not values:
        if required:
            raise ApiError(400, f"{key} is required.")
        return None
    return values[0]


def static_target_for(path: str) -> tuple[Path, str] | None:
    if path in {"/", "/admin", "/admin/"}:
        return ADMIN_ROOT, "index.html"
    if path in {"/web", "/web/"}:
        return WEB_ROOT, "index.html"
    for route, root in {
        "/admin/": ADMIN_ROOT,
        "/web/": WEB_ROOT,
        "/shared/": SHARED_ROOT,
        "/node-admin/": ADMIN_ROOT / "node-admin",
        "/spring-admin/": ADMIN_ROOT / "spring-admin",
        "/python-admin/": ADMIN_ROOT / "python-admin",
        "/aspnet-admin/": ADMIN_ROOT / "aspnet-admin",
        "/document-worker-admin/": ADMIN_ROOT / "document-worker-admin",
        "/python-worker-admin/": ADMIN_ROOT / "python-worker-admin",
        "/search-worker-admin/": ADMIN_ROOT / "search-worker-admin",
    }.items():
        if path.startswith(route):
            relative = path.removeprefix(route) or "index.html"
            return root, relative
    if path in {"/node-admin", "/node-admin/"}:
        return ADMIN_ROOT / "node-admin", "index.html"
    if path in {"/spring-admin", "/spring-admin/"}:
        return ADMIN_ROOT / "spring-admin", "index.html"
    if path in {"/python-admin", "/python-admin/"}:
        return ADMIN_ROOT / "python-admin", "index.html"
    if path in {"/aspnet-admin", "/aspnet-admin/"}:
        return ADMIN_ROOT / "aspnet-admin", "index.html"
    if path in {"/document-worker-admin", "/document-worker-admin/"}:
        return ADMIN_ROOT / "document-worker-admin", "index.html"
    if path in {"/python-worker-admin", "/python-worker-admin/"}:
        return ADMIN_ROOT / "python-worker-admin", "index.html"
    if path in {"/search-worker-admin", "/search-worker-admin/"}:
        return ADMIN_ROOT / "search-worker-admin", "index.html"
    return None


def content_type_for(file_path: Path) -> str:
    suffix = file_path.suffix
    if suffix == ".html":
        return "text/html; charset=utf-8"
    if suffix == ".css":
        return "text/css; charset=utf-8"
    if suffix == ".js":
        return "text/javascript; charset=utf-8"
    if suffix == ".png":
        return "image/png"
    return "application/octet-stream"


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--port", type=int, default=int(os.environ.get("PORT", "3100")))
    parser.add_argument(
        "--file-root",
        default=os.environ.get("DZONE_FILE_STORAGE_PATH", "data/python-files"),
    )
    args = parser.parse_args()

    handler = type("DzonePythonHandler", (RequestHandler,), {})
    storage_mode = os.environ.get("DZONE_STORAGE_MODE", "shared")
    if storage_mode not in ("independent", "shared"):
        raise ValueError("DZONE_STORAGE_MODE must be independent or shared")
    repository = (SqlitePlatformRepository(
        os.environ.get("DZONE_SHARED_SQLITE_PATH", str(REPO_ROOT / "data" / "platform.sqlite"))
    ) if storage_mode == "shared" else InMemoryPlatformRepository())
    handler.service = DocumentService(repository, Path(args.file_root))
    host = os.environ.get("DZONE_HOST", "127.0.0.1")
    server = ThreadingHTTPServer((host, args.port), handler)
    worker = JobWorker(repository)
    # Shared-mode processing is paused until job claims are atomic across languages.
    if storage_mode != "shared":
        worker.start()
    print(json.dumps({"url": f"http://{host}:{server.server_port}", "runtime": "python"}), flush=True)
    try:
        server.serve_forever()
    finally:
        if storage_mode != "shared":
            worker.stop()


if __name__ == "__main__":
    main()
