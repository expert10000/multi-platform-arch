using System.Globalization;
using System.Text.Json;
using Microsoft.Data.Sqlite;

/** One local SQLite file shared with Node, Spring Boot and Python.
 *  Existing IPlatformRepository + DocumentService are unchanged.
 */
sealed class SqlitePlatformRepository : IPlatformRepository
{
    private readonly string connectionString;

    public SqlitePlatformRepository(string databasePath)
    {
        var path = Path.GetFullPath(databasePath);
        Directory.CreateDirectory(Path.GetDirectoryName(path)!);
        connectionString = new SqliteConnectionStringBuilder
        {
            DataSource = path,
            Mode = SqliteOpenMode.ReadWriteCreate,
            DefaultTimeout = 10,
            Pooling = false
        }.ToString();

        Execute("CREATE TABLE IF NOT EXISTS workspaces(id TEXT PRIMARY KEY, name TEXT NOT NULL, description TEXT, created_at TEXT NOT NULL)");
        Execute("CREATE TABLE IF NOT EXISTS documents(id TEXT PRIMARY KEY, workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE, title TEXT NOT NULL, status TEXT NOT NULL, tags TEXT NOT NULL, created_at TEXT NOT NULL, updated_at TEXT NOT NULL, file_name TEXT, mime_type TEXT, size INTEGER, file_stored_at TEXT)");
        Execute("CREATE INDEX IF NOT EXISTS idx_documents_workspace ON documents(workspace_id)");
        Execute("CREATE TABLE IF NOT EXISTS jobs(id TEXT PRIMARY KEY, document_id TEXT NOT NULL REFERENCES documents(id) ON DELETE CASCADE, type TEXT NOT NULL, status TEXT NOT NULL, created_at TEXT NOT NULL)");
        Execute("CREATE INDEX IF NOT EXISTS idx_jobs_document ON jobs(document_id)");
        foreach (var column in new[] { "file_name TEXT", "mime_type TEXT", "size INTEGER", "file_stored_at TEXT" })
        {
            var name = column.Split(' ')[0];
            using var db = Open();
            using var pragma = db.CreateCommand();
            pragma.CommandText = "PRAGMA table_info(documents)";
            using var reader = pragma.ExecuteReader();
            var present = false;
            while (reader.Read()) if (reader.GetString(1) == name) present = true;
            reader.Close();
            if (!present) Execute("ALTER TABLE documents ADD COLUMN " + column);
        }
    }

    private SqliteConnection Open()
    {
        var db = new SqliteConnection(connectionString);
        db.Open();
        using var pragmas = db.CreateCommand();
        pragmas.CommandText = "PRAGMA foreign_keys=ON; PRAGMA busy_timeout=10000;";
        pragmas.ExecuteNonQuery();
        return db;
    }

    private static SqliteCommand Command(SqliteConnection db, string sql, params object?[] args)
    {
        var command = db.CreateCommand();
        command.CommandText = sql;
        for (var index = 0; index < args.Length; index++)
            command.Parameters.AddWithValue("$p" + index, args[index] ?? DBNull.Value);
        return command;
    }

    private int Execute(string sql, params object?[] args)
    {
        using var db = Open();
        using var command = Command(db, sql, args);
        return command.ExecuteNonQuery();
    }

    private List<T> Query<T>(string sql, Func<SqliteDataReader, T> map, params object?[] args)
    {
        using var db = Open();
        using var command = Command(db, sql, args);
        using var rows = command.ExecuteReader();
        var result = new List<T>();
        while (rows.Read()) result.Add(map(rows));
        return result;
    }

    private static T? First<T>(List<T> rows) where T : class => rows.Count == 0 ? null : rows[0];
    private static string? Optional(SqliteDataReader row, string name) =>
        row.IsDBNull(row.GetOrdinal(name)) ? null : row.GetString(row.GetOrdinal(name));

    private static DateTimeOffset Stamp(string value) =>
        DateTimeOffset.Parse(value, CultureInfo.InvariantCulture, DateTimeStyles.RoundtripKind);

    private static string TextStamp(DateTimeOffset value) =>
        value.ToUniversalTime().ToString("O", CultureInfo.InvariantCulture);

    private static Workspace WorkspaceRow(SqliteDataReader row) => new(
        row.GetString(row.GetOrdinal("id")), row.GetString(row.GetOrdinal("name")),
        Optional(row, "description"), Stamp(row.GetString(row.GetOrdinal("created_at"))));

    private static Document DocumentRow(SqliteDataReader row) => new(
        row.GetString(row.GetOrdinal("id")),
        row.GetString(row.GetOrdinal("workspace_id")),
        row.GetString(row.GetOrdinal("title")),
        row.GetString(row.GetOrdinal("status")),
        JsonSerializer.Deserialize<List<string>>(row.GetString(row.GetOrdinal("tags"))) ?? [],
        Stamp(row.GetString(row.GetOrdinal("created_at"))),
        Stamp(row.GetString(row.GetOrdinal("updated_at"))),
        Optional(row, "file_name"), Optional(row, "mime_type"),
        row.IsDBNull(row.GetOrdinal("size")) ? null : row.GetInt64(row.GetOrdinal("size")),
        Optional(row, "file_stored_at") is string stamp ? Stamp(stamp) : null);

    private static ProcessingJob JobRow(SqliteDataReader row) => new(
        row.GetString(row.GetOrdinal("id")), row.GetString(row.GetOrdinal("document_id")),
        row.GetString(row.GetOrdinal("type")), row.GetString(row.GetOrdinal("status")),
        Stamp(row.GetString(row.GetOrdinal("created_at"))));

    public IEnumerable<Workspace> ListWorkspaces() =>
        Query("SELECT * FROM workspaces ORDER BY created_at", WorkspaceRow);

    public Workspace? FindWorkspace(string id) =>
        First(Query("SELECT * FROM workspaces WHERE id=$p0", WorkspaceRow, id));

    public Workspace SaveWorkspace(Workspace workspace)
    {
        Execute("INSERT INTO workspaces(id,name,description,created_at) VALUES($p0,$p1,$p2,$p3) ON CONFLICT(id) DO UPDATE SET name=excluded.name,description=excluded.description",
            workspace.Id, workspace.Name, workspace.Description, TextStamp(workspace.CreatedAt));
        return workspace;
    }

    public IEnumerable<Document> ListDocuments(string workspaceId) =>
        Query("SELECT * FROM documents WHERE workspace_id=$p0 ORDER BY updated_at DESC",
            DocumentRow, workspaceId);

    public Document? FindDocument(string id) =>
        First(Query("SELECT * FROM documents WHERE id=$p0", DocumentRow, id));

    public Document SaveDocument(Document d)
    {
        Execute("""
            INSERT INTO documents(id,workspace_id,title,status,tags,created_at,updated_at,file_name,mime_type,size,file_stored_at)
            VALUES($p0,$p1,$p2,$p3,$p4,$p5,$p6,$p7,$p8,$p9,$p10)
            ON CONFLICT(id) DO UPDATE SET title=excluded.title,status=excluded.status,
            tags=excluded.tags,updated_at=excluded.updated_at,file_name=excluded.file_name,
            mime_type=excluded.mime_type,size=excluded.size,file_stored_at=excluded.file_stored_at
            """, d.Id, d.WorkspaceId, d.Title, d.Status, JsonSerializer.Serialize(d.Tags),
            TextStamp(d.CreatedAt), TextStamp(d.UpdatedAt), d.FileName, d.MimeType, d.Size,
            d.FileStoredAt.HasValue ? TextStamp(d.FileStoredAt.Value) : null);
        return d;
    }

    public void DeleteDocument(string id) => Execute("DELETE FROM documents WHERE id=$p0", id);

    public IEnumerable<ProcessingJob> ListJobs(string? documentId) =>
        string.IsNullOrWhiteSpace(documentId)
            ? Query("SELECT * FROM jobs ORDER BY created_at DESC", JobRow)
            : Query("SELECT * FROM jobs WHERE document_id=$p0 ORDER BY created_at DESC", JobRow, documentId);

    public ProcessingJob? FindJob(string id) =>
        First(Query("SELECT * FROM jobs WHERE id=$p0", JobRow, id));

    public ProcessingJob SaveJob(ProcessingJob job)
    {
        Execute("INSERT INTO jobs(id,document_id,type,status,created_at) VALUES($p0,$p1,$p2,$p3,$p4) ON CONFLICT(id) DO UPDATE SET status=excluded.status",
            job.Id, job.DocumentId, job.Type, job.Status, TextStamp(job.CreatedAt));
        return job;
    }

    public ProcessingJob? NextQueuedJob() =>
        First(Query("SELECT * FROM jobs WHERE status='queued' ORDER BY created_at LIMIT 1", JobRow));

    public void UpdateJobStatus(string id, string status) =>
        Execute("UPDATE jobs SET status=$p0 WHERE id=$p1", status, id);
}
