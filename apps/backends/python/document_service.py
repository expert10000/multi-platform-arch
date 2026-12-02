"""Document use cases and business validation for the Python backend.

The HTTP handler depends on DocumentService; the service depends on a
PlatformRepository protocol, not the in-memory dictionary implementation.
"""
from __future__ import annotations

import re
import time
import uuid
from datetime import datetime
from pathlib import Path

from repository import PlatformRepository

DOCUMENT_STATUSES = {"draft", "review", "approved", "archived"}
JOB_TYPES = {"extract-text", "thumbnail", "summarize", "index-search"}


class ApiError(Exception):
    def __init__(self, status_code: int, message: str):
        super().__init__(message)
        self.status_code = status_code
        self.message = message


def create_id(prefix: str) -> str:
    return f"{prefix}_{uuid.uuid4()}"


def now_iso() -> str:
    return time.strftime("%Y-%m-%dT%H:%M:%S", time.gmtime()) + f".{int(time.time_ns() / 1_000_000) % 1000:03d}Z"


def next_timestamp_after(previous_timestamp: str) -> str:
    current_ms = int(time.time() * 1000)
    previous_ms = int(datetime.fromisoformat(previous_timestamp.replace("Z", "+00:00")).timestamp() * 1000)
    value = max(current_ms, previous_ms + 1)
    seconds, milliseconds = divmod(value, 1000)
    return time.strftime("%Y-%m-%dT%H:%M:%S", time.gmtime(seconds)) + f".{milliseconds:03d}Z"


def require_text(value, label: str) -> str:
    if not isinstance(value, str) or not value.strip():
        raise ApiError(400, f"{label} is required.")
    return value.strip()


def normalize_tags(tags) -> list[str]:
    if not isinstance(tags, list):
        raise ApiError(400, "Tags must be an array.")
    normalized = []
    for tag in tags:
        text = require_text(tag, "Tag")
        if text not in normalized:
            normalized.append(text)
    return normalized


def validate_status(status: str) -> None:
    if status not in DOCUMENT_STATUSES:
        raise ApiError(400, f"Unsupported document status '{status}'.")


def safe_segment(value: str) -> str:
    return re.sub(r"[^A-Za-z0-9_.-]", "_", value)


def safe_file_name(value: str) -> str:
    sanitized = re.sub(r'[<>:"/\\|?*\x00-\x1F]', "_", value).strip()
    return sanitized or "upload.bin"


class DocumentService:
    def __init__(self, repository: PlatformRepository, file_root: Path):
        self.repository = repository
        self.file_root = file_root

    def create_workspace(self, payload: dict) -> dict:
        name = require_text(payload.get("name"), "Workspace name")
        workspace = {"id": create_id("workspace"), "name": name, "createdAt": now_iso()}
        description = payload.get("description")
        if description:
            workspace["description"] = require_text(description, "Description")
        return self.repository.save_workspace(workspace)

    def list_workspaces(self) -> list[dict]:
        return self.repository.list_workspaces()

    def get_workspace(self, workspace_id: str) -> dict:
        workspace = self.repository.find_workspace(workspace_id)
        if not workspace:
            raise ApiError(404, f"Workspace '{workspace_id}' was not found.")
        return workspace

    def create_document(self, payload: dict) -> dict:
        workspace_id = require_text(payload.get("workspaceId"), "Workspace id")
        self.get_workspace(workspace_id)
        title = require_text(payload.get("title"), "Document title")
        status = payload.get("status", "draft")
        validate_status(status)
        timestamp = now_iso()
        document = {
            "id": create_id("document"),
            "workspaceId": workspace_id,
            "title": title,
            "status": status,
            "tags": normalize_tags(payload.get("tags", [])),
            "createdAt": timestamp,
            "updatedAt": timestamp,
        }
        return self.repository.save_document(document)

    def list_documents(self, workspace_id: str) -> list[dict]:
        self.get_workspace(require_text(workspace_id, "Workspace id"))
        return self.repository.list_documents(workspace_id)

    def get_document(self, document_id: str) -> dict:
        document = self.repository.find_document(document_id)
        if not document:
            raise ApiError(404, f"Document '{document_id}' was not found.")
        return document

    def update_document(self, document_id: str, payload: dict) -> dict:
        existing = dict(self.get_document(document_id))
        status = payload.get("status", existing["status"])
        validate_status(status)
        if "title" in payload:
            existing["title"] = require_text(payload["title"], "Document title")
        if "tags" in payload:
            existing["tags"] = normalize_tags(payload["tags"])
        existing["status"] = status
        existing["updatedAt"] = next_timestamp_after(existing["updatedAt"])
        return self.repository.save_document(existing)

    def delete_document(self, document_id: str) -> None:
        self.get_document(document_id)
        self.repository.delete_document(document_id)

    def attach_file(self, document_id: str, file_name: str, mime_type: str, content: bytes) -> dict:
        if not content:
            raise ApiError(400, "File content is required.")
        existing = dict(self.get_document(document_id))
        document_dir = self.file_root / safe_segment(document_id)
        document_dir.mkdir(parents=True, exist_ok=True)
        (document_dir / safe_file_name(file_name)).write_bytes(content)
        existing.update({
            "fileName": require_text(file_name, "File name"),
            "mimeType": require_text(mime_type, "MIME type"),
            "size": len(content),
            "fileStoredAt": now_iso(),
            "updatedAt": next_timestamp_after(existing["updatedAt"]),
        })
        return self.repository.save_document(existing)

    def enqueue_job(self, document_id: str, job_type: str = "extract-text") -> dict:
        self.get_document(document_id)
        if job_type not in JOB_TYPES:
            raise ApiError(400, f"Unsupported processing job type '{job_type}'.")
        job = {
            "id": create_id("job"),
            "documentId": document_id,
            "type": job_type,
            "status": "queued",
            "createdAt": now_iso(),
        }
        return self.repository.save_job(job)

    def list_jobs(self, document_id: str | None = None) -> list[dict]:
        if document_id:
            self.get_document(document_id)
        return self.repository.list_jobs(document_id)

    def get_job(self, job_id: str) -> dict:
        job = self.repository.find_job(job_id)
        if not job:
            raise ApiError(404, f"Job '{job_id}' was not found.")
        return job
