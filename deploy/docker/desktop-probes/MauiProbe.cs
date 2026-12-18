using System;
using System.Linq;
using System.Threading.Tasks;
using Microsoft.Maui;
using Microsoft.Maui.Controls;
using Microsoft.Maui.Graphics;
using Microsoft.Maui.Dispatching;
namespace DesktopProbe;
public sealed class ProbeApp : Application {
 protected override Window CreateWindow(IActivationState? activationState) =>
  new Window(new ContentPage { Content=new MauiProbe(), BackgroundColor=Color.FromArgb("#F1F5F8") }) {Title="DZONE MAUI GTK4"};
}
// Keep the experimental GTK4 layout flat. Avoid nested scroll containers and Picker handlers.
public sealed class MauiProbe : VerticalStackLayout {
 readonly PlatformClient api=new();
 readonly Label health=new(){Text="Choose Node.js or Spring Boot",FontSize=14};
 readonly Label metrics=new(){Text="Workspaces —   Documents —   Jobs —",FontSize=15};
 readonly Label workspaceLabel=new(){Text="No workspace selected",FontSize=15};
 readonly Label documentLabel=new(){Text="No document selected",FontSize=14};
 readonly Label statusLabel=new(){Text="Status: draft",FontSize=14};
 readonly Label rows=new(){Text="Connect to load documents",FontSize=13};
 readonly Entry name=new(){Placeholder="New workspace name",HeightRequest=36};
 readonly Entry title=new(){Placeholder="Document title",HeightRequest=36};
 readonly Entry tags=new(){Placeholder="Tags, comma separated",HeightRequest=36};
 readonly string[] states={"draft","review","approved","archived"};
 Snapshot? data; string? workspaceId,documentId; int stateIndex; bool busy,connected;
 IDispatcherTimer? timer;
 public MauiProbe(){
  Padding=24;Spacing=6;
  Children.Add(new Label{Text="DZONE / DESKTOP WORKSPACE",FontSize=12,TextColor=Color.FromArgb("#14796F")});
  Children.Add(new Label{Text="Document workspace",FontSize=30,FontAttributes=FontAttributes.Bold,TextColor=Color.FromArgb("#162B42")});
  Children.Add(new Label{Text="MAUI GTK4 · Docker · shared document API",FontSize=13,TextColor=Color.FromArgb("#526477")});
  Children.Add(Action("Node.js",async()=>{api.BaseUrl="http://node:3400";await Load();}));
  Children.Add(Action("Spring Boot",async()=>{api.BaseUrl="http://spring:3200";await Load();}));
  Children.Add(Action("Python",async()=>{api.BaseUrl="http://python:3100";await Load();}));
  Children.Add(Action("ASP.NET Core",async()=>{api.BaseUrl="http://aspnet:3300";await Load();}));
  Children.Add(Action("Refresh",Load));
  health.TextColor=Color.FromArgb("#526477");metrics.TextColor=Color.FromArgb("#162B42");
  Children.Add(health);Children.Add(metrics);
  Children.Add(Heading("01 / Workspace"));
  Children.Add(workspaceLabel);
  Children.Add(Action("Next workspace",async()=>{var list=data?.Workspaces??Array.Empty<Workspace>();if(list.Length==0)return;int i=Array.FindIndex(list,w=>w.Id==workspaceId);workspaceId=list[(i+1)%list.Length].Id;ClearEditor();await Load();}));
  Children.Add(name);
  Children.Add(Action("Create workspace",async()=>{var w=await api.CreateWorkspace(Required(name.Text));workspaceId=w.Id;name.Text="";ClearEditor();await Load();}));
  Children.Add(Heading("02 / Documents"));
  Children.Add(rows);
  Children.Add(documentLabel);
  Children.Add(Action("Next document",()=>{var list=data?.Documents??Array.Empty<Doc>();if(list.Length==0)return Task.CompletedTask;int i=Array.FindIndex(list,d=>d.Id==documentId);Select(list[(i+1)%list.Length]);return Task.CompletedTask;}));
  Children.Add(Action("New document",()=>{ClearEditor();return Task.CompletedTask;}));
  Children.Add(title);Children.Add(tags);
  Children.Add(statusLabel);
  Children.Add(Action("Change status",()=>{stateIndex=(stateIndex+1)%states.Length;statusLabel.Text="Status: "+states[stateIndex];return Task.CompletedTask;}));
  Children.Add(Action("Create document",async()=>{if(workspaceId==null)throw new InvalidOperationException("Select workspace");var d=await api.CreateDocument(workspaceId,Required(title.Text),PlatformClient.Tags(tags.Text??""));Select(d);await Load();}));
  Children.Add(Action("Save selected document",async()=>{if(documentId==null)throw new InvalidOperationException("Select document");var d=await api.Update(documentId,Required(title.Text),states[stateIndex],PlatformClient.Tags(tags.Text??""));Select(d);await Load();}));
  Console.WriteLine("DZONE MAUI flat workspace controls: "+Children.Count);
  Loaded+=async(_,_)=>{
   if(timer!=null)return;
   await Run(Load);
   timer=Dispatcher.CreateTimer();timer.Interval=TimeSpan.FromSeconds(4);
   timer.Tick+=async(_,_)=>{if(!busy&&connected&&documentId==null&&string.IsNullOrEmpty(title.Text)&&string.IsNullOrEmpty(name.Text)&&string.IsNullOrEmpty(tags.Text))await Run(Load);};
   timer.Start();
  };
  Unloaded+=(_,_)=>{timer?.Stop();timer=null;};
 }
 static Label Heading(string s)=>new(){Text=s,FontSize=17,FontAttributes=FontAttributes.Bold,TextColor=Color.FromArgb("#162B42")};
 Button Action(string text,Func<Task> run){var button=new Button{Text=text,HeightRequest=34,FontSize=14,BackgroundColor=Color.FromArgb("#146D68"),TextColor=Colors.White};button.Clicked+=async(_,_)=>await Run(run);return button;}
 async Task Run(Func<Task> run){if(busy)return;busy=true;try{await run();}catch(Exception e){health.Text="ERROR · "+e.Message;health.TextColor=Color.FromArgb("#A52B39");Console.Error.WriteLine(e);}finally{busy=false;}}
 static string Required(string? s)=>string.IsNullOrWhiteSpace(s)?throw new InvalidOperationException("Enter a name or title"):s.Trim();
 void ClearEditor(){documentId=null;title.Text="";tags.Text="";stateIndex=0;statusLabel.Text="Status: draft";documentLabel.Text="No document selected";}
 void Select(Doc d){documentId=d.Id;title.Text=d.Title;tags.Text=string.Join(", ",d.Tags??Array.Empty<string>());stateIndex=Math.Max(0,Array.IndexOf(states,d.Status));statusLabel.Text="Status: "+states[stateIndex];documentLabel.Text=d.Id;}
 async Task Load(){
  var next=await api.Read(workspaceId);data=next;connected=true;
  workspaceId=(next.Workspaces.FirstOrDefault(w=>w.Id==workspaceId)??next.Workspaces.FirstOrDefault())?.Id;
  workspaceLabel.Text=next.Workspaces.FirstOrDefault(w=>w.Id==workspaceId)?.Name??"No workspace";
  rows.Text=next.Documents.Length==0?"No documents in this workspace":string.Join("   |   ",next.Documents.Take(3).Select(d=>d.Title+" · "+d.Status))+(next.Documents.Length>3?"   |   More via Next document":"");
  metrics.Text=$"{next.Workspaces.Length} workspaces   /   {next.Documents.Length} documents   /   {next.Jobs} jobs";
  health.Text="ONLINE · "+next.Runtime+" · "+api.BaseUrl+" · "+DateTime.Now.ToString("HH:mm:ss");health.TextColor=Color.FromArgb("#14796F");
 }
}
