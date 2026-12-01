"""Storage boundary for the Python backend.

Business validation and document use cases live in document_service.py.
This adapter is intentionally in-memory, as in the original Python example.
"""
from __future__ import annotations

import threading
from dataclasses import dataclass, field
from typing import Protocol


class PlatformRepository(Protocol):
    def list_workspaces(self) -> list[dict]: ...
    def find_workspace(self, workspace_id: str) -> dict | None: ...
    def save_workspace(self, workspace: dict) -> dict: ...
    def list_documents(self, workspace_id: str) -> list[dict]: ...
    def find_document(self, document_id: str) -> dict | None: ...
    def save_document(self, document: dict) -> dict: ...
    def delete_document(self, document_id: str) -> None: ...
    def list_jobs(self, document_id: str | None = None) -> list[dict]: ...
    def find_job(self, job_id: str) -> dict | None: ...
    def save_job(self, job: dict) -> dict: ...
    def next_queued_job(self) -> dict | None: ...
    def update_job_status(self, job_id: str, status: str) -> dict: ...


@dataclass
class InMemoryPlatformRepository:
    workspaces: dict[str, dict] = field(default_factory=dict)
    documents: dict[str, dict] = field(default_factory=dict)
    jobs: dict[str, dict] = field(default_factory=dict)
    lock: threading.Lock = field(default_factory=threading.Lock)

    def list_workspaces(self) -> list[dict]:
        with self.lock:
            return list(self.workspaces.values())

    def find_workspace(self, workspace_id: str) -> dict | None:
        with self.lock:
            return self.workspaces.get(workspace_id)

    def save_workspace(self, workspace: dict) -> dict:
        with self.lock:
            self.workspaces[workspace["id"]] = workspace
        return workspace

    def list_documents(self, workspace_id: str) -> list[dict]:
        with self.lock:
            items = [item for item in self.documents.values()
                     if item["workspaceId"] == workspace_id]
        return sorted(items, key=lambda item: item["updatedAt"], reverse=True)

    def find_document(self, document_id: str) -> dict | None:
        with self.lock:
            return self.documents.get(document_id)

    def save_document(self, document: dict) -> dict:
        with self.lock:
            self.documents[document["id"]] = document
        return document

    def delete_document(self, document_id: str) -> None:
        with self.lock:
            self.documents.pop(document_id, None)
            self.jobs = {key: job for key, job in self.jobs.items()
                         if job["documentId"] != document_id}

    def list_jobs(self, document_id: str | None = None) -> list[dict]:
        with self.lock:
            items = [job for job in self.jobs.values()
                     if not document_id or job["documentId"] == document_id]
        return sorted(items, key=lambda item: item["createdAt"], reverse=True)

    def find_job(self, job_id: str) -> dict | None:
        with self.lock:
            return self.jobs.get(job_id)

    def save_job(self, job: dict) -> dict:
        with self.lock:
            self.jobs[job["id"]] = job
        return job

    def next_queued_job(self) -> dict | None:
        with self.lock:
            queued = [job for job in self.jobs.values() if job["status"] == "queued"]
        return min(queued, key=lambda item: item["createdAt"], default=None)

    def update_job_status(self, job_id: str, status: str) -> dict:
        with self.lock:
            job = self.jobs.get(job_id)
            if job is None:
                raise KeyError(job_id)
            updated = {**job, "status": status}
            self.jobs[job_id] = updated
        return updated
