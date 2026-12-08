package com.dzone.platform;

import com.dzone.platform.PlatformModels.Document;
import com.dzone.platform.PlatformModels.ProcessingJob;
import com.dzone.platform.PlatformModels.Workspace;
import java.util.List;

/**
 * Storage port: business validation belongs to DocumentService, not adapters.
 * Spring injects a language-local adapter chosen by storage mode:
 * SqlitePlatformRepository for shared metadata or PlatformStore for independent mode.
 */
public interface PlatformRepository {
  List<Workspace> listWorkspaces();
  Workspace findWorkspace(String id);
  Workspace saveWorkspace(Workspace workspace);

  List<Document> listDocuments(String workspaceId);
  Document findDocument(String id);
  Document saveDocument(Document document);
  void deleteDocument(String id);

  List<ProcessingJob> listJobs(String documentId);
  ProcessingJob findJob(String id);
  ProcessingJob saveJob(ProcessingJob job);
  ProcessingJob nextQueuedJob();
  void updateJobStatus(String id, String status);
}
