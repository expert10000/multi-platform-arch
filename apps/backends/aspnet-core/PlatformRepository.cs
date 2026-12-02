using System.Collections.Concurrent;

// Storage port implemented by the in-memory adapter. DocumentService owns
// validation, document creation and use-case orchestration.
interface IPlatformRepository
{
    IEnumerable<Workspace> ListWorkspaces();
    Workspace? FindWorkspace(string id);
    Workspace SaveWorkspace(Workspace workspace);

    IEnumerable<Document> ListDocuments(string workspaceId);
    Document? FindDocument(string id);
    Document SaveDocument(Document document);
    void DeleteDocument(string id);

    IEnumerable<ProcessingJob> ListJobs(string? documentId);
    ProcessingJob? FindJob(string id);
    ProcessingJob SaveJob(ProcessingJob job);
    ProcessingJob? NextQueuedJob();
    void UpdateJobStatus(string id, string status);
}

sealed class InMemoryPlatformRepository : IPlatformRepository
{
    private readonly ConcurrentDictionary<string, Workspace> workspaces = new();
    private readonly ConcurrentDictionary<string, Document> documents = new();
    private readonly ConcurrentDictionary<string, ProcessingJob> jobs = new();

    public IEnumerable<Workspace> ListWorkspaces() =>
        workspaces.Values.OrderBy(workspace => workspace.CreatedAt);

    public Workspace? FindWorkspace(string id) =>
        workspaces.TryGetValue(id, out var item) ? item : null;

    public Workspace SaveWorkspace(Workspace workspace)
    {
        workspaces[workspace.Id] = workspace;
        return workspace;
    }

    public IEnumerable<Document> ListDocuments(string workspaceId) =>
        documents.Values.Where(document => document.WorkspaceId == workspaceId)
            .OrderByDescending(document => document.UpdatedAt);

    public Document? FindDocument(string id) =>
        documents.TryGetValue(id, out var item) ? item : null;

    public Document SaveDocument(Document document)
    {
        documents[document.Id] = document;
        return document;
    }

    public void DeleteDocument(string id)
    {
        documents.TryRemove(id, out _);
        foreach (var job in jobs.Values.Where(job => job.DocumentId == id))
        {
            jobs.TryRemove(job.Id, out _);
        }
    }

    public IEnumerable<ProcessingJob> ListJobs(string? documentId) =>
        jobs.Values.Where(job => string.IsNullOrWhiteSpace(documentId) ||
            job.DocumentId == documentId).OrderByDescending(job => job.CreatedAt);

    public ProcessingJob? FindJob(string id) =>
        jobs.TryGetValue(id, out var item) ? item : null;

    public ProcessingJob SaveJob(ProcessingJob job)
    {
        jobs[job.Id] = job;
        return job;
    }

    public ProcessingJob? NextQueuedJob() =>
        jobs.Values.Where(job => job.Status == "queued")
            .OrderBy(job => job.CreatedAt).FirstOrDefault();

    public void UpdateJobStatus(string id, string status)
    {
        jobs.AddOrUpdate(id,
            key => throw new ApiException(StatusCodes.Status404NotFound, $"Job '{key}' was not found."),
            (_, job) => job with { Status = status });
    }
}
