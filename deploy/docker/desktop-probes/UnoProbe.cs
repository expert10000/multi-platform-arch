using Microsoft.UI.Xaml;
using Microsoft.UI.Xaml.Controls;
using System;
using System.Net.Http;
using System.Text.Json;
using System.Threading.Tasks;
using System.Collections.Generic;
namespace DesktopProbe;
public sealed class UnoProbe : StackPanel {
 public UnoProbe() {
  Spacing=12; Margin=new Thickness(24);
  Children.Add(new TextBlock{Text="DZONE Uno • API experiment",FontSize=24});
  var output=new TextBlock{Text="Select backend",TextWrapping=TextWrapping.Wrap};
  var browser=OperatingSystem.IsBrowser();
  foreach(var target in new[]{("Node",browser?"http://127.0.0.1:16083/api/node":"http://node:3400"),("Spring",browser?"http://127.0.0.1:16083/api/spring":"http://spring:3200")}) {
   var button=new Button{Content=target.Item1};
   button.Click+=async (_,_)=>{try {output.Text=await Read(target.Item2);}catch(Exception e){output.Text=e.Message;}};
   Children.Add(button);
  }
  Children.Add(new ScrollViewer{Content=output});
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
