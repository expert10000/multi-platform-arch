package com.dzone.platform;

import com.dzone.platform.PlatformModels.Document;
import com.dzone.platform.PlatformModels.ProcessingJob;
import com.dzone.platform.PlatformModels.Workspace;
import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.nio.file.Files;
import java.nio.file.Path;
import java.sql.Connection;
import java.sql.DriverManager;
import java.sql.PreparedStatement;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Statement;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.stereotype.Repository;

/** SQLite adapter that reads/writes Node's document schema; local disk only. */
@Repository
@ConditionalOnProperty(name = "dzone.storage.mode", havingValue = "shared")
public class SqlitePlatformRepository implements PlatformRepository {
  private static final ObjectMapper JSON = new ObjectMapper();
  private static final TypeReference<List<String>> STRING_LIST = new TypeReference<>() {};
  private final Path path;

  public SqlitePlatformRepository(@Value("${DZONE_SHARED_SQLITE_PATH:}") String configuredName) {
    try {
      path = (configuredName.isBlank() ? findRepositoryRoot().resolve("data/platform.sqlite")
          : Path.of(configuredName)).toAbsolutePath().normalize();
      Files.createDirectories(path.getParent());
      for (String ddl : List.of(
        "CREATE TABLE IF NOT EXISTS workspaces(id TEXT PRIMARY KEY, name TEXT NOT NULL, description TEXT, created_at TEXT NOT NULL)",
        "CREATE TABLE IF NOT EXISTS documents(id TEXT PRIMARY KEY, workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE, title TEXT NOT NULL, status TEXT NOT NULL, tags TEXT NOT NULL, created_at TEXT NOT NULL, updated_at TEXT NOT NULL, file_name TEXT, mime_type TEXT, size INTEGER, file_stored_at TEXT)",
        "CREATE INDEX IF NOT EXISTS idx_documents_workspace ON documents(workspace_id)",
        "CREATE TABLE IF NOT EXISTS jobs(id TEXT PRIMARY KEY, document_id TEXT NOT NULL REFERENCES documents(id) ON DELETE CASCADE, type TEXT NOT NULL, status TEXT NOT NULL, created_at TEXT NOT NULL)",
        "CREATE INDEX IF NOT EXISTS idx_jobs_document ON jobs(document_id)"
      )) execute(ddl);
      for (String column : List.of("file_name TEXT", "mime_type TEXT", "size INTEGER", "file_stored_at TEXT")) {
        String nameOnly = column.split(" ")[0];
        if (!columnExists(nameOnly)) execute("ALTER TABLE documents ADD COLUMN " + column);
      }
    } catch (Exception error) {
      throw new IllegalStateException("Cannot initialize local shared SQLite storage", error);
    }
  }

  private static Path findRepositoryRoot() {
    Path candidate = Path.of("").toAbsolutePath().normalize();
    while (candidate != null) {
      if (Files.isRegularFile(candidate.resolve("contracts/openapi.yaml"))
          && Files.isRegularFile(candidate.resolve("apps/backends/spring/pom.xml"))) {
        return candidate;
      }
      candidate = candidate.getParent();
    }
    throw new IllegalStateException("Cannot locate Shared Platform checkout; set DZONE_SHARED_SQLITE_PATH explicitly");
  }

  private Connection connect() throws SQLException {
    Connection connection = DriverManager.getConnection("jdbc:sqlite:" + path);
    try (Statement setup = connection.createStatement()) {
      setup.execute("PRAGMA busy_timeout=10000");
      setup.execute("PRAGMA foreign_keys=ON");

    }
    return connection;
  }

  private boolean columnExists(String name) throws SQLException {
    try (Connection connection = connect(); Statement stmt = connection.createStatement();
         ResultSet rows = stmt.executeQuery("PRAGMA table_info(documents)")) {
      while (rows.next()) if (name.equals(rows.getString("name"))) return true;
      return false;
    }
  }

  @FunctionalInterface interface ReadRow<T> { T read(ResultSet row) throws Exception; }

  private <T> List<T> select(String sql, ReadRow<T> mapper, Object... parameters) {
    try (Connection connection = connect(); PreparedStatement command = connection.prepareStatement(sql)) {
      bind(command, parameters);
      try (ResultSet rows = command.executeQuery()) {
        List<T> result = new ArrayList<>();
        while (rows.next()) result.add(mapper.read(rows));
        return result;
      }
    } catch (Exception error) { throw new IllegalStateException("SQLite read failed", error); }
  }

  private int execute(String sql, Object... parameters) {
    try (Connection connection = connect(); PreparedStatement command = connection.prepareStatement(sql)) {
      bind(command, parameters);
      return command.executeUpdate();
    } catch (SQLException error) { throw new IllegalStateException("SQLite write failed", error); }
  }

  private static void bind(PreparedStatement statement, Object[] values) throws SQLException {
    for (int i = 0; i < values.length; i++) statement.setObject(i + 1, values[i]);
  }

  private static Workspace workspace(ResultSet row) throws SQLException {
    return new Workspace(row.getString("id"), row.getString("name"), row.getString("description"),
      Instant.parse(row.getString("created_at")));
  }

  private static Document document(ResultSet row) throws Exception {
    Object size = row.getObject("size");
    return new Document(row.getString("id"), row.getString("workspace_id"), row.getString("title"),
      row.getString("status"), JSON.readValue(row.getString("tags"), STRING_LIST),
      Instant.parse(row.getString("created_at")), Instant.parse(row.getString("updated_at")),
      row.getString("file_name"), row.getString("mime_type"),
      size == null ? null : ((Number) size).longValue(),
      row.getString("file_stored_at") == null ? null : Instant.parse(row.getString("file_stored_at")));
  }

  private static ProcessingJob job(ResultSet row) throws SQLException {
    return new ProcessingJob(row.getString("id"), row.getString("document_id"), row.getString("type"),
      row.getString("status"), Instant.parse(row.getString("created_at")));
  }

  private static String tags(List<String> value) {
    try { return JSON.writeValueAsString(value); }
    catch (Exception e) { throw new IllegalArgumentException("Invalid document tags", e); }
  }

  @Override public List<Workspace> listWorkspaces() {
    return select("SELECT * FROM workspaces ORDER BY created_at", SqlitePlatformRepository::workspace);
  }

  @Override public Workspace findWorkspace(String id) {
    return select("SELECT * FROM workspaces WHERE id=?", SqlitePlatformRepository::workspace, id)
      .stream().findFirst().orElse(null);
  }

  @Override public Workspace saveWorkspace(Workspace w) {
    execute("INSERT INTO workspaces(id,name,description,created_at) VALUES(?,?,?,?) ON CONFLICT(id) DO UPDATE SET name=excluded.name, description=excluded.description",
      w.id(), w.name(), w.description(), w.createdAt().toString());
    return w;
  }

  @Override public List<Document> listDocuments(String workspaceId) {
    return select("SELECT * FROM documents WHERE workspace_id=? ORDER BY updated_at DESC",
      SqlitePlatformRepository::document, workspaceId);
  }

  @Override public Document findDocument(String id) {
    return select("SELECT * FROM documents WHERE id=?", SqlitePlatformRepository::document, id)
      .stream().findFirst().orElse(null);
  }

  @Override public Document saveDocument(Document d) {
    execute("""
      INSERT INTO documents(id,workspace_id,title,status,tags,created_at,updated_at,file_name,mime_type,size,file_stored_at)
      VALUES(?,?,?,?,?,?,?,?,?,?,?)
      ON CONFLICT(id) DO UPDATE SET title=excluded.title,status=excluded.status,tags=excluded.tags,
      updated_at=excluded.updated_at,file_name=excluded.file_name,mime_type=excluded.mime_type,
      size=excluded.size,file_stored_at=excluded.file_stored_at
      """, d.id(), d.workspaceId(), d.title(), d.status(), tags(d.tags()), d.createdAt().toString(),
      d.updatedAt().toString(), d.fileName(), d.mimeType(), d.size(),
      d.fileStoredAt() == null ? null : d.fileStoredAt().toString());
    return d;
  }

  @Override public void deleteDocument(String id) {
    execute("DELETE FROM documents WHERE id=?", id);
  }

  @Override public List<ProcessingJob> listJobs(String documentId) {
    return documentId == null || documentId.isBlank()
      ? select("SELECT * FROM jobs ORDER BY created_at DESC", SqlitePlatformRepository::job)
      : select("SELECT * FROM jobs WHERE document_id=? ORDER BY created_at DESC",
        SqlitePlatformRepository::job, documentId);
  }

  @Override public ProcessingJob findJob(String id) {
    return select("SELECT * FROM jobs WHERE id=?", SqlitePlatformRepository::job, id)
      .stream().findFirst().orElse(null);
  }

  @Override public ProcessingJob saveJob(ProcessingJob job) {
    execute("INSERT INTO jobs(id,document_id,type,status,created_at) VALUES(?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET status=excluded.status",
      job.id(), job.documentId(), job.type(), job.status(), job.createdAt().toString());
    return job;
  }

  @Override public ProcessingJob nextQueuedJob() {
    return select("SELECT * FROM jobs WHERE status='queued' ORDER BY created_at LIMIT 1",
      SqlitePlatformRepository::job).stream().findFirst().orElse(null);
  }

  @Override public void updateJobStatus(String id, String status) {
    execute("UPDATE jobs SET status=? WHERE id=?", status, id);
  }
}
