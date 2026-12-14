using Microsoft.UI.Xaml;
using Microsoft.UI.Xaml.Controls;
using Microsoft.UI.Xaml.Media;
using System;
using System.Linq;
using System.Threading.Tasks;
namespace DesktopProbe;
public sealed class UnoProbe : StackPanel {
 readonly PlatformClient api=new();
 readonly TextBlock health=new(){Text="Select a backend",TextWrapping=TextWrapping.Wrap};
 readonly TextBlock metrics=new(){FontSize=18};
 readonly ComboBox workspaces=new(){PlaceholderText="Select workspace",HorizontalAlignment=HorizontalAlignment.Stretch};
 readonly ComboBox documents=new(){PlaceholderText="Select document",HorizontalAlignment=HorizontalAlignment.Stretch};
 readonly ComboBox status=new(){ItemsSource=new[]{"draft","review","approved","archived"},SelectedIndex=0,HorizontalAlignment=HorizontalAlignment.Stretch};
 readonly TextBox name=new(){PlaceholderText="New workspace name"};
 readonly TextBox title=new(){PlaceholderText="Document title"};
 readonly TextBox tags=new(){PlaceholderText="Tags, comma separated"};
 readonly StackPanel rows=new(){Spacing=8};
 Snapshot? data; bool busy; bool connected; bool loaded;
 public UnoProbe() : this(null) { }

 public UnoProbe(string? backendUrl){
  Background=Brush(241,245,248);
  var body=new StackPanel{Spacing=10,Margin=new Thickness(20)};
  body.Children.Add(new TextBlock{Text="DZONE / DESKTOP WORKSPACE",FontSize=13,Foreground=Brush(20,121,111)});
  body.Children.Add(new TextBlock{Text="Document workspace",FontSize=28,Foreground=Brush(22,43,66)});
  var actions=new StackPanel{Orientation=Orientation.Horizontal,Spacing=10};
  if (backendUrl is not null)
  {
   api.BaseUrl = backendUrl;
   var backendAddress = new TextBox { Header = "Backend URL", Text = backendUrl };
   body.Children.Add(backendAddress);
   actions.Children.Add(Action("Connect", async () =>
   {
    var address = backendAddress.Text.Trim().TrimEnd('/');
    if (!Uri.TryCreate(address, UriKind.Absolute, out var uri) || uri.Scheme is not ("http" or "https"))
    {
     throw new InvalidOperationException("Enter an HTTP or HTTPS backend URL");
    }

    api.BaseUrl = address;
    await Load(null);
   }));
  }
  else
  {
   body.Children.Add(new TextBlock{Text=OperatingSystem.IsBrowser()?"Uno WebAssembly · shared document API":"Uno Skia · Docker · shared document API",Foreground=Brush(82,100,119)});
   actions.Children.Add(Action("Node.js",async()=>{api.BaseUrl=OperatingSystem.IsBrowser()?"http://127.0.0.1:16083/api/node":"http://node:3400";await Load();}));
   actions.Children.Add(Action("Spring Boot",async()=>{api.BaseUrl=OperatingSystem.IsBrowser()?"http://127.0.0.1:16083/api/spring":"http://spring:3200";await Load();}));
   actions.Children.Add(Action("Python",async()=>{api.BaseUrl=OperatingSystem.IsBrowser()?"http://127.0.0.1:16083/api/python":"http://python:3100";await Load();}));
   actions.Children.Add(Action("ASP.NET Core",async()=>{api.BaseUrl=OperatingSystem.IsBrowser()?"http://127.0.0.1:16083/api/aspnet":"http://aspnet:3300";await Load();}));
   if(OperatingSystem.IsBrowser())api.BaseUrl="http://127.0.0.1:16083/api/selected";
  }
  actions.Children.Add(Action("Refresh",Load));
  actions.Children.Add(Action("New document",()=>{documents.SelectedIndex=-1;title.Text="";tags.Text="";status.SelectedIndex=0;health.Text="New document · select Create document";return Task.CompletedTask;}));
  body.Children.Add(Panel(actions,health,metrics));
  var sidebar=Panel(Heading("01 / Workspace"),workspaces,name,Action("Create workspace",async()=>{var w=await api.CreateWorkspace(Required(name.Text));name.Text="";await Load(w.Id);}));
  var editor=Panel(Heading("03 / Document editor"),documents,title,tags,status,Action("Create document",async()=>{var w=SelectedWorkspace();var d=await api.CreateDocument(w.Id,Required(title.Text),PlatformClient.Tags(tags.Text));await Load(w.Id,d.Id);}),Action("Save selected document",async()=>{var d=SelectedDoc();await api.Update(d.Id,Required(title.Text),status.SelectedItem?.ToString()??"draft",PlatformClient.Tags(tags.Text));await Load(d.WorkspaceId,d.Id);}));
  var list=Panel(Heading("02 / Documents"),new ScrollViewer{Content=rows,MaxHeight=280});
  var columns=new Grid{ColumnSpacing=12};
  columns.ColumnDefinitions.Add(new ColumnDefinition{Width=new GridLength(300)});
  columns.ColumnDefinitions.Add(new ColumnDefinition{Width=new GridLength(1,GridUnitType.Star)});
  var right=new StackPanel{Spacing=10};right.Children.Add(list);right.Children.Add(editor);
  Grid.SetColumn(sidebar,0);Grid.SetColumn(right,1);columns.Children.Add(sidebar);columns.Children.Add(right);
  body.Children.Add(columns);
  Children.Add(new ScrollViewer{Content=body});
  workspaces.SelectionChanged+=async(_,_)=>{if(!busy&&workspaces.SelectedIndex>=0)await Run(()=>Load(SelectedWorkspace().Id));};
  documents.SelectionChanged+=(_,_)=>{if(documents.SelectedIndex>=0&&data!=null&&documents.SelectedIndex<data.Documents.Length){var d=SelectedDoc();title.Text=d.Title;tags.Text=string.Join(", ",d.Tags??Array.Empty<string>());status.SelectedItem=d.Status;}};

#if DZONE_HOST_REPORTING
  // Health reporting is independent of the editor-safe document refresh.
  var reportTimer=new DispatcherTimer{Interval=TimeSpan.FromSeconds(4)};
  bool reporting=false;
  async Task ReportConnection(){
    if(reporting||!Dzone.Shared.HostStatusReporter.Enabled)return;
    reporting=true;var target=api.BaseUrl;bool ok=false;string? runtime=null;
    try{using var client=new System.Net.Http.HttpClient{Timeout=TimeSpan.FromSeconds(3)};
      using var response=await client.GetAsync(target+"/health");
      if(response.IsSuccessStatusCode){using var json=System.Text.Json.JsonDocument.Parse(await response.Content.ReadAsStringAsync());ok=json.RootElement.GetProperty("ok").GetBoolean();runtime=json.RootElement.GetProperty("runtime").GetString();}
    }catch{}
    finally{if(target==api.BaseUrl)await Dzone.Shared.HostStatusReporter.ReportAsync(target,ok,runtime);reporting=false;}
  }
  reportTimer.Tick+=async(_,_)=>await ReportConnection();
  Loaded+=async(_,_)=>{reportTimer.Start();await ReportConnection();};
  Unloaded+=(_,_)=>reportTimer.Stop();
#endif
  var timer=new DispatcherTimer{Interval=TimeSpan.FromSeconds(4)};
  timer.Tick+=async(_,_)=>{if(!busy&&connected&&documents.SelectedIndex<0&&string.IsNullOrEmpty(title.Text)&&string.IsNullOrEmpty(name.Text)&&string.IsNullOrEmpty(tags.Text))await Run(Load);};
  Loaded+=async(_,_)=>{timer.Start();if(loaded)return;loaded=true;await Run(Load);};Unloaded+=(_,_)=>{timer.Stop();loaded=false;};
 }
 static SolidColorBrush Brush(byte r,byte g,byte b)=>new(Windows.UI.Color.FromArgb(255,r,g,b));
 static TextBlock Heading(string s)=>new(){Text=s,FontSize=18,Foreground=Brush(22,43,66)};
 static Border Panel(params UIElement[] children){var p=new StackPanel{Spacing=8};foreach(var v in children)p.Children.Add(v);return new Border{Child=p,Padding=new Thickness(12),CornerRadius=new CornerRadius(8),Background=Brush(255,255,255)};}
 Button Action(string text,Func<Task> run){var b=new Button{Content=text,Background=Brush(20,109,104),Foreground=Brush(255,255,255)};b.Click+=async(_,_)=>await Run(run);return b;}
 async Task Run(Func<Task> run){if(busy)return;busy=true;health.Text="Working…";try{await run();}catch(Exception e){health.Text="ERROR · "+e.Message;health.Foreground=Brush(165,43,57);}finally{busy=false;}}
 static string Required(string? s)=>string.IsNullOrWhiteSpace(s)?throw new InvalidOperationException("Enter a name or title"):s.Trim();
 Workspace SelectedWorkspace()=>data!=null&&workspaces.SelectedIndex>=0?data.Workspaces[workspaces.SelectedIndex]:throw new InvalidOperationException("Select workspace");
 Doc SelectedDoc()=>data!=null&&documents.SelectedIndex>=0?data.Documents[documents.SelectedIndex]:throw new InvalidOperationException("Select document");
 Task Load()=>Load(data!=null&&workspaces.SelectedIndex>=0?SelectedWorkspace().Id:null);
 async Task Load(string? workspaceId,string? docId=null){
  var next=await api.Read(workspaceId);data=next;connected=true;
  workspaces.ItemsSource=next.Workspaces.Select(w=>w.Name).ToArray();workspaces.SelectedIndex=Array.FindIndex(next.Workspaces,w=>w.Id==workspaceId);if(workspaces.SelectedIndex<0&&next.Workspaces.Length>0)workspaces.SelectedIndex=0;
  documents.ItemsSource=next.Documents.Select(d=>d.Title+" · "+d.Status).ToArray();documents.SelectedIndex=Array.FindIndex(next.Documents,d=>d.Id==docId);
  rows.Children.Clear();foreach(var d in next.Documents)rows.Children.Add(Panel(new TextBlock{Text=d.Title,FontSize=16,Foreground=Brush(22,43,66),TextWrapping=TextWrapping.Wrap},new TextBlock{Text=d.Status.ToUpperInvariant()+" · "+d.Id,FontSize=12,Foreground=Brush(20,121,111),TextWrapping=TextWrapping.Wrap}));
  if(next.Documents.Length==0)rows.Children.Add(new TextBlock{Text="No documents in this workspace",Foreground=Brush(82,100,119)});
  metrics.Text=$"{next.Workspaces.Length} workspaces    /    {next.Documents.Length} documents    /    {next.Jobs} jobs";metrics.Foreground=Brush(22,43,66);
  health.Text="ONLINE · "+next.Runtime+" · "+api.BaseUrl+" · "+DateTime.Now.ToString("HH:mm:ss");health.Foreground=Brush(20,121,111);
 }
}
