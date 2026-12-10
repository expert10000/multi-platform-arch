from pathlib import Path
import re,sys
kind,root=sys.argv[1:]
root=Path(root)
# Fail closed when a template changes shape. Never silently run its welcome page.
paths=list(root.rglob("MainPage.xaml.cs"))
if len(paths)!=1: raise SystemExit(f"Expected one MainPage.xaml.cs, got {paths}")
p=paths[0]
s=p.read_text()
if kind=="maui":
    s,n=re.subn(r'InitializeComponent\(\);', 'InitializeComponent(); Content = new DesktopProbe.MauiProbe();', s,count=1)
else:
    s,n=re.subn(r'InitializeComponent\(\);', 'InitializeComponent(); Content = new DesktopProbe.UnoProbe();', s,count=1)
if n!=1: raise SystemExit("Template page constructor changed")
p.write_text(s)
