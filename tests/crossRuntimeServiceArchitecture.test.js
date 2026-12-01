import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const read = (path) => readFile(new URL("../" + path, import.meta.url), "utf8");

test("Node, Spring, ASP.NET and Python have identifiable document use-case services", async () => {
  const [node, spring, csharp, python] = await Promise.all([
    read("packages/platform/src/services/documentService.js"),
    read("apps/backends/spring/src/main/java/com/dzone/platform/DocumentService.java"),
    read("apps/backends/aspnet-core/DocumentService.cs"),
    read("apps/backends/python/document_service.py")
  ]);
  assert.match(node, /export class DocumentService/);
  assert.match(spring, /class DocumentService/);
  assert.match(csharp, /sealed class DocumentService\(/);
  assert.match(python, /class DocumentService:/);
  for (const content of [node, spring, csharp, python]) {
    assert.match(content, /[Cc]reate[Dd]ocument|create_document/);
    assert.match(content, /[Pp]rocess[Dd]ocument|enqueue_job/);
  }
});

test("each alternative runtime injects a storage port into its document service", async () => {
  const [javaPort, javaAdapter, javaController, javaWorker, dotnetPort, dotnetApi, pythonPort, pythonApi] = await Promise.all([
    read("apps/backends/spring/src/main/java/com/dzone/platform/PlatformRepository.java"),
    read("apps/backends/spring/src/main/java/com/dzone/platform/PlatformStore.java"),
    read("apps/backends/spring/src/main/java/com/dzone/platform/PlatformController.java"),
    read("apps/backends/spring/src/main/java/com/dzone/platform/JobWorker.java"),
    read("apps/backends/aspnet-core/PlatformRepository.cs"),
    read("apps/backends/aspnet-core/Program.cs"),
    read("apps/backends/python/repository.py"),
    read("apps/backends/python/app.py")
  ]);
  assert.match(javaPort, /interface PlatformRepository/);
  assert.match(javaAdapter, /class PlatformStore implements PlatformRepository/);
  assert.doesNotMatch(javaAdapter, /createDocument\(/);
  assert.match(javaController, /DocumentService service/);
  assert.match(javaWorker, /PlatformRepository repository/);
  assert.match(dotnetPort, /interface IPlatformRepository/);
  assert.match(dotnetPort, /class InMemoryPlatformRepository : IPlatformRepository/);
  assert.match(dotnetApi, /AddSingleton<IPlatformRepository, InMemoryPlatformRepository>/);
  assert.match(dotnetApi, /DocumentService service/);
  assert.doesNotMatch(dotnetApi, /sealed class PlatformStore/);
  assert.match(pythonPort, /class PlatformRepository\(Protocol\)/);
  assert.match(pythonPort, /class InMemoryPlatformRepository/);
  assert.doesNotMatch(pythonPort, /def create_document/);
  assert.match(pythonApi, /handler\.service = DocumentService\(repository/);
  assert.match(pythonApi, /worker = JobWorker\(repository\)/);
});

test("HTTP path contract and backend health identities remain the same", async () => {
  const [java, dotnet, python] = await Promise.all([
    read("apps/backends/spring/src/main/java/com/dzone/platform/PlatformController.java"),
    read("apps/backends/aspnet-core/Program.cs"),
    read("apps/backends/python/app.py")
  ]);
  assert.match(java, /@PostMapping\("\/documents"\)/);
  assert.match(java, /@GetMapping\("\/health"\)/);
  assert.match(dotnet, /app\.MapPost\("\/documents"/);
  assert.match(dotnet, /app\.MapGet\("\/health"/);
  assert.match(python, /path == "\/documents"/);
  assert.match(python, /path == "\/health"/);
});
