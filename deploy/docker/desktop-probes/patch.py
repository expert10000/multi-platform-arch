from pathlib import Path
import re,sys
kind,root=sys.argv[1:]
root=Path(root)
if kind=="maui":
    # The GTK4 template can be code-only; preserve its native entry point and hosting.
    matches=[]
    for p in root.rglob("*.cs"):
        s=p.read_text()
        updated,n=re.subn(r'UseMauiAppLinuxGtk4\s*<\s*[\w.]+\s*>', 'UseMauiAppLinuxGtk4<DesktopProbe.ProbeApp>', s)
        if n: matches.append((p,updated,n))
    if sum(m[2] for m in matches)!=1:
        raise SystemExit("Expected exactly one GTK4 hosting registration; files: "+str(list(root.rglob("*.cs"))))
    for p,s,n in matches: p.write_text(s)
    print("GTK4 hosting now uses DesktopProbe.ProbeApp", flush=True)
else:
    paths=list(root.rglob("MainPage.xaml.cs"))
    if len(paths)!=1: raise SystemExit(f"Expected one MainPage.xaml.cs, got {paths}")
    p=paths[0]
    s,n=re.subn(r'InitializeComponent\(\);', 'InitializeComponent(); Content = new DesktopProbe.UnoProbe();', p.read_text(),count=1)
    if n!=1: raise SystemExit("Template page constructor changed")
    p.write_text(s)
