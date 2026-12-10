using Microsoft.Maui.Controls;
using System.Net.Http;
using System.Text.Json;
namespace DesktopProbe;
public sealed class ProbeApp : Application {
 protected override Window CreateWindow(IActivationState? activationState) =>
  new Window(new ContentPage { Content = new MauiProbe() }) { Title = "DZONE MAUI GTK4" };
}
public sealed class MauiProbe : VerticalStackLayout {
 public MauiProbe() {
  Padding=24; Spacing=12;
  Children.Add(new Label {Text="DZONE MAUI GTK4 • API experiment", FontSize=24});
  var output=new Label {Text="Select backend", FontSize=15};
  foreach(var target in new[]{("Node","http://node:3400"),("Spring","http://spring:3200")}) {
   var button=new Button{Text=target.Item1};
   button.Clicked+=async (_,_)=>{ try {output.Text=await Read(target.Item2);} catch(Exception e){output.Text=e.Message;} };
   Children.Add(button);
  }
  Children.Add(new ScrollView{Content=output});
 }
 static async Task<string> Read(string url) {
  using var h=new HttpClient{Timeout=TimeSpan.FromSeconds(15)};
  var health=await h.GetStringAsync(url+"/health");
  using var ws=JsonDocument.Parse(await h.GetStringAsync(url+"/workspaces"));
  var lines=new List<string>{health};
  foreach(var w in ws.RootElement.EnumerateArray()) {
   var id=w.GetProperty("id").GetString()!;
   lines.Add(w.GetProperty("name").GetString()+" / "+id);
   using var ds=JsonDocument.Parse(await h.GetStringAsync(url+"/documents?workspaceId="+Uri.EscapeDataString(id)));
   foreach(var d in ds.RootElement.EnumerateArray()) lines.Add(d.GetProperty("id")+" | "+d.GetProperty("title")+" | "+d.GetProperty("status"));
  }
  return string.Join("\n",lines);
 }
}
