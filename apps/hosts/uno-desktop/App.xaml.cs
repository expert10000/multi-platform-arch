using DesktopProbe;
using Microsoft.UI.Xaml;

namespace DzoneUno;

public partial class App : Application
{
    private Window? window;

    public App()
    {
        InitializeComponent();
    }

    protected override void OnLaunched(LaunchActivatedEventArgs args)
    {
        var configuredBackend = Environment.GetEnvironmentVariable("DZONE_BACKEND_URL");
        var backendUrl = string.IsNullOrWhiteSpace(configuredBackend)
            ? "http://127.0.0.1:3400"
            : configuredBackend.Trim().TrimEnd('/');

        window ??= new Window
        {
            Title = "Dzone Uno Desktop",
            Content = new UnoProbe(backendUrl)
        };
        window.Activate();
    }
}
