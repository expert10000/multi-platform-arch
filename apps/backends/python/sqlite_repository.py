"""SQLite storage adapter sharing Node's existing schema.

Use DZONE_STORAGE_MODE=shared and DZONE_SHARED_SQLITE_PATH to opt in.
Each operation opens a short-lived connection; requests can originate from
multiple localhost backend processes. This is not a network filesystem store.
"""
from __future__ import annotations

import json
import sqlite3
from pathlib import Path


class SqlitePlatformRepository:
    def __init__(self, path: str | Path):
        self.path = Path(path).resolve()
        self.path.parent.mkdir(parents=True, exist_ok=True)
        with self._connect() as db:
            db.executescript("""
                CREATE TABLE IF NOT EXISTS workspaces (
                  id TEXT PRIMARY KEY, name TEXT NOT NULL,
                  description TEXT, created_at TEXT NOT NULL
                );
                CREATE TABLE IF NOT EXISTS documents (
                  id TEXT PRIMARY KEY,
                  workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
                  title TEXT NOT NULL, status TEXT NOT NULL, tags TEXT NOT NULL,
                  created_at TEXT NOT NULL, updated_at TEXT NOT NULL,
                  file_name TEXT, mime_type TEXT, size INTEGER, file_stored_at TEXT
                );
                CREATE INDEX IF NOT EXISTS idx_documents_workspace ON documents(workspace_id);
                CREATE TABLE IF NOT EXISTS jobs (
                  id TEXT PRIMARY KEY,
                  document_id TEXT NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
                  type TEXT NOT NULL, status TEXT NOT NULL, created_at TEXT NOT NULL
                );
                CREATE INDEX IF NOT EXISTS idx_jobs_document ON jobs(document_id);
            """)

    def _connect(self):
        db = sqlite3.connect(self.path, timeout=10)
        db.row_factory = sqlite3.Row
        db.execute("PRAGMA busy_timeout=10000")
        db.execute("PRAGMA foreign_keys=ON")
        return db

    @staticmethod
    def _document(row):
        if row is None:
            return None
        obj = dict(row)
        obj["tags"] = json.loads(obj["tags"])
        for src, dst in [
            ("workspace_id", "workspaceId"), ("created_at", "createdAt"),
            ("updated_at", "updatedAt"), ("file_name", "fileName"),
            ("mime_type", "mimeType"), ("file_stored_at", "fileStoredAt")
        ]:
            if src in obj:
                obj[dst] = obj.pop(src)
        for key in ["fileName", "mimeType", "size", "fileStoredAt"]:
            if obj.get(key) is None:
                obj.pop(key, None)
        return obj

    @staticmethod
    def _workspace(row):
        if row is None:
            return None
        obj = dict(row)
        obj["createdAt"] = obj.pop("created_at")
        if obj.get("description") is None:
            obj.pop("description", None)
        return obj

    @staticmethod
    def _job(row):
        if row is None:
            return None
        obj = dict(row)
        obj["documentId"] = obj.pop("document_id")
        obj["createdAt"] = obj.pop("created_at")
        return obj

    def list_workspaces(self):
        with self._connect() as db:
            return [self._workspace(row) for row in db.execute(
                "SELECT * FROM workspaces ORDER BY created_at")]

    def find_workspace(self, workspace_id):
        with self._connect() as db:
            return self._workspace(db.execute(
                "SELECT * FROM workspaces WHERE id=?", (workspace_id,)).fetchone())

    def save_workspace(self, workspace):
        with self._connect() as db:
            db.execute("""
                INSERT INTO workspaces(id,name,description,created_at)
                VALUES (?,?,?,?)
                ON CONFLICT(id) DO UPDATE SET name=excluded.name,
                description=excluded.description
            """, (workspace["id"],workspace["name"],workspace.get("description"),
                  workspace["createdAt"]))
        return workspace

    def list_documents(self, workspace_id):
        with self._connect() as db:
            return [self._document(row) for row in db.execute("""
                SELECT * FROM documents WHERE workspace_id=? ORDER BY updated_at DESC
            """, (workspace_id,))]

    def find_document(self, document_id):
        with self._connect() as db:
            return self._document(db.execute(
                "SELECT * FROM documents WHERE id=?", (document_id,)).fetchone())

    def save_document(self, document):
        with self._connect() as db:
            db.execute("""
                INSERT INTO documents(
                  id,workspace_id,title,status,tags,created_at,updated_at,
                  file_name,mime_type,size,file_stored_at
                ) VALUES (?,?,?,?,?,?,?,?,?,?,?)
                ON CONFLICT(id) DO UPDATE SET
                  title=excluded.title,status=excluded.status,tags=excluded.tags,
                  updated_at=excluded.updated_at,file_name=excluded.file_name,
                  mime_type=excluded.mime_type,size=excluded.size,
                  file_stored_at=excluded.file_stored_at
            """, (document["id"],document["workspaceId"],document["title"],
                  document["status"],json.dumps(document["tags"]),
                  document["createdAt"],document["updatedAt"],
                  document.get("fileName"),document.get("mimeType"),
                  document.get("size"),document.get("fileStoredAt")))
        return document

    def delete_document(self, document_id):
        with self._connect() as db:
            db.execute("DELETE FROM documents WHERE id=?", (document_id,))

    def list_jobs(self, document_id=None):
        with self._connect() as db:
            if document_id:
                rows = db.execute(
                    "SELECT * FROM jobs WHERE document_id=? ORDER BY created_at DESC",
                    (document_id,))
            else:
                rows = db.execute("SELECT * FROM jobs ORDER BY created_at DESC")
            return [self._job(row) for row in rows]

    def find_job(self, job_id):
        with self._connect() as db:
            return self._job(db.execute(
                "SELECT * FROM jobs WHERE id=?", (job_id,)).fetchone())

    def save_job(self, job):
        with self._connect() as db:
            db.execute("""
                INSERT INTO jobs(id,document_id,type,status,created_at)
                VALUES(?,?,?,?,?)
                ON CONFLICT(id) DO UPDATE SET status=excluded.status
            """, (job["id"],job["documentId"],job["type"],
                  job["status"],job["createdAt"]))
        return job

    def next_queued_job(self):
        with self._connect() as db:
            return self._job(db.execute(
                "SELECT * FROM jobs WHERE status='queued' ORDER BY created_at LIMIT 1"
            ).fetchone())

    def update_job_status(self, job_id, status):
        with self._connect() as db:
            cursor = db.execute("UPDATE jobs SET status=? WHERE id=?", (status,job_id))
            if cursor.rowcount == 0:
                raise KeyError(job_id)
        return self.find_job(job_id)
