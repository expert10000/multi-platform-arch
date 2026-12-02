"""Service/repository boundary tests; no HTTP server or paid dependencies."""
import tempfile
import unittest
from pathlib import Path

from document_service import ApiError, DocumentService
from repository import InMemoryPlatformRepository


class RecordingRepository(InMemoryPlatformRepository):
    def __init__(self):
        super().__init__()
        self.writes = []

    def save_document(self, document):
        self.writes.append(document["id"])
        return super().save_document(document)


class DocumentServiceTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.repository = RecordingRepository()
        self.service = DocumentService(self.repository, Path(self.temp.name))
        self.workspace = self.service.create_workspace({"name": "Architecture Demo"})

    def test_create_update_read_and_delete_through_repository(self):
        document = self.service.create_document({
            "workspaceId": self.workspace["id"],
            "title": "Project Plan",
            "tags": ["architecture", "architecture", "platform"],
        })
        self.assertEqual(document["status"], "draft")
        self.assertEqual(document["tags"], ["architecture", "platform"])
        updated = self.service.update_document(document["id"], {"status": "review", "title": "Reviewed"})
        self.assertEqual(self.service.get_document(document["id"])["title"], "Reviewed")
        self.assertGreater(updated["updatedAt"], document["updatedAt"])
        self.assertEqual(len(self.repository.writes), 2)
        self.assertEqual(len(self.service.list_documents(self.workspace["id"])), 1)
        self.service.delete_document(document["id"])
        with self.assertRaises(ApiError) as missing:
            self.service.get_document(document["id"])
        self.assertEqual(missing.exception.status_code, 404)

    def test_service_not_storage_validates_status_title_and_job_type(self):
        with self.assertRaises(ApiError) as invalid:
            self.service.create_document({
                "workspaceId": self.workspace["id"], "title": "Draft", "status": "pending"
            })
        self.assertEqual(invalid.exception.status_code, 400)
        with self.assertRaises(ApiError):
            self.service.create_document({"workspaceId": self.workspace["id"], "title": ""})
        self.assertEqual(self.repository.documents, {})

        document = self.service.create_document({"workspaceId": self.workspace["id"], "title": "Draft"})
        with self.assertRaises(ApiError):
            self.service.update_document(document["id"], {"status": "pending"})
        with self.assertRaises(ApiError):
            self.service.enqueue_job(document["id"], "not-an-algorithm")

    def test_file_metadata_and_worker_state_use_repository(self):
        document = self.service.create_document({"workspaceId": self.workspace["id"], "title": "Attachment"})
        attached = self.service.attach_file(document["id"], "note.txt", "text/plain", b"paper")
        self.assertEqual(attached["size"], 5)
        self.assertTrue((Path(self.temp.name) / document["id"] / "note.txt").exists())
        job = self.service.enqueue_job(document["id"], "extract-text")
        self.assertEqual(job["status"], "queued")
        self.repository.update_job_status(job["id"], "running")
        self.repository.update_job_status(job["id"], "completed")
        self.assertEqual(self.service.get_job(job["id"])["status"], "completed")


if __name__ == "__main__":
    unittest.main()
