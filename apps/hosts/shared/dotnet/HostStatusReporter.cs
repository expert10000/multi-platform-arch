using System;
using System.Net.Http;
using System.Net.Http.Json;
using System.Threading;
using System.Threading.Tasks;
namespace Dzone.Shared;
public static class HostStatusReporter
{
    private static readonly HttpClient Client = new(new HttpClientHandler { AllowAutoRedirect = false }) { Timeout = TimeSpan.FromSeconds(2) };
    public static bool Enabled => OperatingSystem.IsWindows() && !string.IsNullOrEmpty(Environment.GetEnvironmentVariable("DZONE_HOST_TOKEN"));
    public static async Task ReportAsync(string backendUrl, bool ok, string? runtime, CancellationToken cancellationToken = default)
    {
        if (!Enabled) return;
        var token = Environment.GetEnvironmentVariable("DZONE_HOST_TOKEN");
        var address = Environment.GetEnvironmentVariable("DZONE_HOST_ADMIN_URL");
        var path = Environment.GetEnvironmentVariable("DZONE_HOST_REPORT_PATH");
        if (!Uri.TryCreate(address, UriKind.Absolute, out var admin) || admin.Scheme != "http" || admin.Host != "127.0.0.1" || admin.AbsolutePath != "/" || admin.UserInfo.Length != 0 || admin.Query.Length != 0 || admin.Fragment.Length != 0) return;
        if (path is not ("/runtime/hosts/maui/report" or "/runtime/deployments/portable/maui/report" or "/runtime/deployments/portable/uno/report")) return;
        try
        {
            using var request = new HttpRequestMessage(HttpMethod.Post, new Uri(admin, path));
            request.Headers.Add("x-dzone-host-token", token);
            // No GUI visibility claim: only the application's HTTP observation.
            request.Content = JsonContent.Create(new { pid = Environment.ProcessId, backendUrl, ok, runtime, visible = false });
            using var response = await Client.SendAsync(request, cancellationToken);
        }
        catch (Exception) { /* Reporting cannot prevent the document workflow. */ }
    }
}
