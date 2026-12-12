using System;
using System.Linq;
using System.Threading.Tasks;
using Microsoft.Maui;
using Microsoft.Maui.Controls;
using Microsoft.Maui.Graphics;
namespace DesktopProbe;
public sealed class ProbeApp : Application {
 protected override Window CreateWindow(IActivationState? activationState) =>
  new Window(new ContentPage { Content=new MauiProbe(), BackgroundColor=Color.FromArgb("#F1F5F8") }) {Title="DZONE MAUI GTK4"};
}
public sealed class MauiProbe : VerticalStackLayout {
 readonly PlatformClient api=new();
 readonly Label health=new(){Text="Select a backend",TextColor=Color.FromArgb("#526477")};
 readonly Label metrics=new(){FontSize=18,TextColor=Color.FromArgb("#162B42")};
 readonly Picker workspaces=new(){Title="Select workspace"};
 readonly Picker documents=new(){Title="Select document"};
 readonly Picker status=new(){Title="Status",ItemsSource=new[]{"draft","review","approved","archived"},SelectedIndex=0};
 readonly Entry name=new(){Placeholder="New workspace name"};
 readonly Entry title=new(){Placeholder="Document title"};
 readonly Entry tags=new(){Placeholder="Tags, comma separated"};
 readonly VerticalStackLayout rows=new(){Spacing=8};
 Snapshot? data; bool busy; bool connected; bool loaded;
 public MauiProbe(){
  Padding=24;Spacing=12;
  var body=new VerticalStackLayout{Spacing=14};
  body.Children.Add(new Label{Text="DZONE / DESKTOP WORKSPACE",FontSize=13,TextColor=Color.FromArgb("#14796F")});
  body.Children.Add(new Label{Text="Document workspace",FontSize=32,FontAttributes=FontAttributes.Bold,TextColor=Color.FromArgb("#162B42")});
  body.Children.Add(new Label{Text="MAUI GTK4 · Docker · shared document API",TextColor=Color.FromArgb("#526477")});
  var actions=new HorizontalStackLayout{Spacing=10};
  actions.Children.Add(Action("Node.js",async()=>{api.BaseUrl="http://node:3400";await Load();}));
  actions.Children.Add(Action("Spring Boot",async()=>{api.BaseUrl="http://spring:3200";await Load();}));
  actions.Children.Add(Action("Refresh",Load));
  actions.Children.Add(Action("New document",()=>{documents.SelectedIndex=-1;title.Text="";tags.Text="";status.SelectedIndex=0;health.Text="New document · select Create document";return Task.CompletedTask;}));
  body.Children.Add(Panel(actions,health,metrics));
  body.Children.Add(Panel(Heading("01 / Workspace"),workspaces,name,Action("Create workspace",async()=>{var w=await api.CreateWorkspace(Required(name.Text));name.Text="";await Load(w.Id);})));
  body.Children.Add(Panel(Heading("02 / Documents"),rows,documents,title,tags,status,Action("Create document",async()=>{var w=SelectedWorkspace();var d=await api.CreateDocument(w.Id,Required(title.Text),PlatformClient.Tags(tags.Text??""));await Load(w.Id,d.Id);}),Action("Save selected document",async()=>{var d=SelectedDoc();await api.Update(d.Id,Required(title.Text),status.SelectedItem?.ToString()??"draft",PlatformClient.Tags(tags.Text??""));await Load(d.WorkspaceId,d.Id);})));
  Children.Add(new ScrollView{Content=body});
  workspaces.SelectedIndexChanged+=async(_,_)=>{if(!busy&&workspaces.SelectedIndex>=0)await Run(()=>Load(SelectedWorkspace().Id));};
  documents.SelectedIndexChanged+=(_,_)=>{if(documents.SelectedIndex>=0&&data!=null&&documents.SelectedIndex<data.Documents.Length){var d=SelectedDoc();title.Text=d.Title;tags.Text=string.Join(", ",d.Tags??Array.Empty<string>());status.SelectedItem=d.Status;}};

  Loaded+=async(_,_)=>{if(loaded)return;loaded=true;await Run(Load);};
  var timer=Dispatcher.CreateTimer();timer.Interval=TimeSpan.FromSeconds(4);
  timer.Tick+=async(_,_)=>{if(!busy&&connected&&documents.SelectedIndex<0&&string.IsNullOrEmpty(title.Text)&&string.IsNullOrEmpty(name.Text)&&string.IsNullOrEmpty(tags.Text))await Run(Load);};
  Loaded+=(_,_)=>timer.Start();Unloaded+=(_,_)=>{timer.Stop();loaded=false;};
 }
 static Label Heading(string s)=>new(){Text=s,FontSize=18,FontAttributes=FontAttributes.Bold,TextColor=Color.FromArgb("#162B42")};
 static VerticalStackLayout Panel(params View[] children){var p=new VerticalStackLayout{Padding=16,Spacing=10,BackgroundColor=Colors.White};foreach(var v in children)p.Children.Add(v);return p;}
 Button Action(string text,Func<Task> run){var b=new Button{Text=text,BackgroundColor=Color.FromArgb("#146D68"),TextColor=Colors.White,CornerRadius=6};b.Clicked+=async(_,_)=>await Run(run);return b;}
 async Task Run(Func<Task> run){if(busy)return;busy=true;health.Text="Working…";try{await run();}catch(Exception e){health.Text="ERROR · "+e.Message;health.TextColor=Color.FromArgb("#A52B39");}finally{busy=false;}}
 static string Required(string? s)=>string.IsNullOrWhiteSpace(s)?throw new InvalidOperationException("Enter a name or title"):s.Trim();
 Workspace SelectedWorkspace()=>data!=null&&workspaces.SelectedIndex>=0?data.Workspaces[workspaces.SelectedIndex]:throw new InvalidOperationException("Select workspace");
 Doc SelectedDoc()=>data!=null&&documents.SelectedIndex>=0?data.Documents[documents.SelectedIndex]:throw new InvalidOperationException("Select document");
 Task Load()=>Load(data!=null&&workspaces.SelectedIndex>=0?SelectedWorkspace().Id:null);
 async Task Load(string? workspaceId,string? docId=null){
  var next=await api.Read(workspaceId);data=next;connected=true;
  workspaces.ItemsSource=next.Workspaces.Select(w=>w.Name).ToArray();workspaces.SelectedIndex=Array.FindIndex(next.Workspaces,w=>w.Id==workspaceId);if(workspaces.SelectedIndex<0&&next.Workspaces.Length>0)workspaces.SelectedIndex=0;
  documents.ItemsSource=next.Documents.Select(d=>d.Title+" · "+d.Status).ToArray();documents.SelectedIndex=Array.FindIndex(next.Documents,d=>d.Id==docId);
  rows.Children.Clear();foreach(var d in next.Documents)rows.Children.Add(Panel(new Label{Text=d.Title,FontAttributes=FontAttributes.Bold,TextColor=Color.FromArgb("#162B42"),FontSize=16},new Label{Text=d.Status.ToUpperInvariant()+" · "+d.Id,TextColor=Color.FromArgb("#14796F"),FontSize=12}));
  if(next.Documents.Length==0)rows.Children.Add(new Label{Text="No documents in this workspace"});
  metrics.Text=$"{next.Workspaces.Length} workspaces    /    {next.Documents.Length} documents    /    {next.Jobs} jobs";
  health.Text="ONLINE · "+next.Runtime+" · "+api.BaseUrl+" · "+DateTime.Now.ToString("HH:mm:ss");health.TextColor=Color.FromArgb("#14796F");
 }
}
