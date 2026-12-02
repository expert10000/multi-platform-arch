// Language-local use-case service. HTTP routes and storage adapters depend on
// this boundary instead of mixing validation and dictionary operations.
sealed class DocumentService(IPlatformRepository repository)
{
    private static readonly HashSet<string> Statuses = ["draft", "review", "approved", "archived"];
    private static readonly HashSet<string> JobTypes = ["extract-text", "thumbnail", "summarize", "index-search"];

    public IEnumerable<Workspace> ListWorkspaces() => repository.ListWorkspaces();

    public Workspace CreateWorkspace(CreateWorkspaceInput input)
    {
        var workspace = new Workspace(
            PlatformText.CreateId("workspace"),
            PlatformText.Require(input.Name, "Workspace name"),
            PlatformText.Optional(input.Description), DateTimeOffset.UtcNow);
        return repository.SaveWorkspace(workspace);
    }

    public Workspace GetWorkspace(string id) =>
        repository.FindWorkspace(id) ??
        throw new ApiException(StatusCodes.Status404NotFound, $"Workspace '{id}' was not found.");

    public IEnumerable<Document> ListDocuments(string workspaceId)
    {
        GetWorkspace(PlatformText.Require(workspaceId, "workspaceId"));
        return repository.ListDocuments(workspaceId);
    }

    public Document CreateDocument(CreateDocumentInput input)
    {
        var workspaceId = PlatformText.Require(input.WorkspaceId, "Workspace id");
        GetWorkspace(workspaceId);
        var status = string.IsNullOrWhiteSpace(input.Status) ? "draft" : input.Status;
        ValidateStatus(status);
        var now = DateTimeOffset.UtcNow;
        var document = new Document(
            PlatformText.CreateId("document"), workspaceId,
            PlatformText.Require(input.Title, "Document title"), status,
            NormalizeTags(input.Tags), now, now);
        return repository.SaveDocument(document);
    }

    public Document GetDocument(string id) =>
        repository.FindDocument(id) ??
        throw new ApiException(StatusCodes.Status404NotFound, $"Document '{id}' was not found.");

    public Document UpdateDocument(string id, UpdateDocumentInput input)
    {
        var existing = GetDocument(id);
        var status = string.IsNullOrWhiteSpace(input.Status) ? existing.Status : input.Status;
        ValidateStatus(status);
        var updated = existing with
        {
            Title = input.Title is null ? existing.Title : PlatformText.Require(input.Title, "Document title"),
            Status = status,
            Tags = input.Tags is null ? existing.Tags : NormalizeTags(input.Tags),
            UpdatedAt = DateTimeOffset.UtcNow
        };
        return repository.SaveDocument(updated);
    }

    public void DeleteDocument(string id)
    {
        GetDocument(id);
        repository.DeleteDocument(id);
    }

    public Document AttachDocumentFile(string id, string fileName, string mimeType, long size)
    {
        var existing = GetDocument(id);
        var updated = existing with
        {
            FileName = PlatformText.Require(fileName, "File name"),
            MimeType = PlatformText.Require(mimeType, "MIME type"),
            Size = size,
            FileStoredAt = DateTimeOffset.UtcNow,
            UpdatedAt = DateTimeOffset.UtcNow
        };
        return repository.SaveDocument(updated);
    }

    public ProcessingJob ProcessDocument(string documentId, string? type)
    {
        GetDocument(documentId);
        var jobType = string.IsNullOrWhiteSpace(type) ? "extract-text" : type;
        if (!JobTypes.Contains(jobType))
        {
            throw new ApiException(StatusCodes.Status400BadRequest,
                $"Unsupported processing job type '{jobType}'.");
        }
        var job = new ProcessingJob(PlatformText.CreateId("job"), documentId,
            jobType, "queued", DateTimeOffset.UtcNow);
        return repository.SaveJob(job);
    }

    public IEnumerable<ProcessingJob> ListJobs(string? documentId)
    {
        if (!string.IsNullOrWhiteSpace(documentId)) GetDocument(documentId);
        return repository.ListJobs(documentId);
    }

    public ProcessingJob GetJob(string id) =>
        repository.FindJob(id) ??
        throw new ApiException(StatusCodes.Status404NotFound, $"Job '{id}' was not found.");

    private static IReadOnlyList<string> NormalizeTags(IReadOnlyList<string>? tags)
    {
        if (tags is null) return [];
        return tags.Select(tag => PlatformText.Require(tag, "Tag")).Distinct().ToList();
    }

    private static void ValidateStatus(string status)
    {
        if (!Statuses.Contains(status))
        {
            throw new ApiException(StatusCodes.Status400BadRequest,
                $"Unsupported document status '{status}'.");
        }
    }
}
