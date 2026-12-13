using System;
using System.Collections.Generic;
using System.Linq;
using System.Net.Http;
using System.Text;
using System.Text.Json;
using System.Threading.Tasks;
namespace DesktopProbe;
public sealed record Workspace(string Id,string Name);
public sealed record Doc(string Id,string WorkspaceId,string Title,string Status,string[] Tags);
public sealed record Snapshot(string Runtime,Workspace[] Workspaces,Doc[] Documents,int Jobs);
public sealed class PlatformClient {
 readonly HttpClient http=new(){Timeout=TimeSpan.FromSeconds(15)};
 readonly JsonSerializerOptions json=new(JsonSerializerDefaults.Web);
 public string BaseUrl {get;set;}=Environment.GetEnvironmentVariable("DZONE_BACKEND_URL")??"http://node:3400";
 async Task<T> Request<T>(HttpMethod method,string route,object? body=null) {
  using var request=new HttpRequestMessage(method,BaseUrl+route);
  if(body!=null) request.Content=new StringContent(JsonSerializer.Serialize(body,json),Encoding.UTF8,"application/json");
  using var response=await http.SendAsync(request);
  response.EnsureSuccessStatusCode();
  return JsonSerializer.Deserialize<T>(await response.Content.ReadAsStringAsync(),json) ?? throw new InvalidOperationException("Empty API response");
 }
 public async Task<Snapshot> Read(string? workspaceId) {
  var health=await Request<JsonElement>(HttpMethod.Get,"/health");
  if(!health.GetProperty("ok").GetBoolean()) throw new InvalidOperationException("Backend unhealthy");
  var ws=await Request<Workspace[]>(HttpMethod.Get,"/workspaces");
  var selected=ws.FirstOrDefault(w=>w.Id==workspaceId)??ws.FirstOrDefault();
  var docs=selected==null?Array.Empty<Doc>():await Request<Doc[]>(HttpMethod.Get,"/documents?workspaceId="+Uri.EscapeDataString(selected.Id));
  var jobs=await Request<JsonElement[]>(HttpMethod.Get,"/jobs");
  return new Snapshot(health.GetProperty("runtime").GetString()??"unknown",ws,docs,jobs.Count(j=>docs.Any(d=>d.Id==j.GetProperty("documentId").GetString())));
 }
 public Task<Workspace> CreateWorkspace(string name)=>Request<Workspace>(HttpMethod.Post,"/workspaces",new{name});
 public Task<Doc> CreateDocument(string workspaceId,string title,string[] tags)=>Request<Doc>(HttpMethod.Post,"/documents",new{workspaceId,title,tags});
 public Task<Doc> Update(string id,string title,string status,string[] tags)=>Request<Doc>(HttpMethod.Put,"/documents/"+Uri.EscapeDataString(id),new{title,status,tags});
 public static string[] Tags(string value)=>value.Split(',',StringSplitOptions.RemoveEmptyEntries|StringSplitOptions.TrimEntries);
}
