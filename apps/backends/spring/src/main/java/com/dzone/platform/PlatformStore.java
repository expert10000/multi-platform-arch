package com.dzone.platform;

import com.dzone.platform.PlatformModels.Document;
import com.dzone.platform.PlatformModels.ProcessingJob;
import com.dzone.platform.PlatformModels.Workspace;
import java.util.Comparator;
import java.util.List;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import org.springframework.stereotype.Repository;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;

/** In-memory storage adapter. Validation and use cases belong to DocumentService. */
@Repository
@ConditionalOnProperty(name = "dzone.storage.mode", havingValue = "independent", matchIfMissing = true)
public class PlatformStore implements PlatformRepository {
  private final Map<String, Workspace> workspaces = new ConcurrentHashMap<>();
  private final Map<String, Document> documents = new ConcurrentHashMap<>();
  private final Map<String, ProcessingJob> jobs = new ConcurrentHashMap<>();

  @Override
  public List<Workspace> listWorkspaces() {
    return workspaces.values().stream().sorted(Comparator.comparing(Workspace::createdAt)).toList();
  }

  @Override
  public Workspace findWorkspace(String id) {
    return workspaces.get(id);
  }

  @Override
  public Workspace saveWorkspace(Workspace workspace) {
    workspaces.put(workspace.id(), workspace);
    return workspace;
  }

  @Override
  public List<Document> listDocuments(String workspaceId) {
    return documents.values().stream()
      .filter(document -> document.workspaceId().equals(workspaceId))
      .sorted(Comparator.comparing(Document::updatedAt).reversed()).toList();
  }

  @Override
  public Document findDocument(String id) {
    return documents.get(id);
  }

  @Override
  public Document saveDocument(Document document) {
    documents.put(document.id(), document);
    return document;
  }

  @Override
  public void deleteDocument(String id) {
    documents.remove(id);
    jobs.entrySet().removeIf(entry -> entry.getValue().documentId().equals(id));
  }

  @Override
  public List<ProcessingJob> listJobs(String documentId) {
    return jobs.values().stream()
      .filter(job -> documentId == null || documentId.isBlank() || job.documentId().equals(documentId))
      .sorted(Comparator.comparing(ProcessingJob::createdAt).reversed()).toList();
  }

  @Override
  public ProcessingJob findJob(String id) {
    return jobs.get(id);
  }

  @Override
  public ProcessingJob saveJob(ProcessingJob job) {
    jobs.put(job.id(), job);
    return job;
  }

  @Override
  public ProcessingJob nextQueuedJob() {
    return jobs.values().stream()
      .filter(job -> job.status().equals("queued"))
      .min(Comparator.comparing(ProcessingJob::createdAt)).orElse(null);
  }

  @Override
  public void updateJobStatus(String id, String status) {
    jobs.computeIfPresent(id, (key, job) -> job.withStatus(status));
  }
}
