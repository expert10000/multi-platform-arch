#!/bin/sh
set -eu
cd /work
# Generated files belong only to this disposable prototype.
rm -rf /work/generated /work/publish
case "$HOST_KIND" in
 maui)
  dotnet new install Microsoft.Maui.Platforms.Linux.Gtk4.Templates@0.1.0-preview.16.26607.2
  dotnet new maui-linux-gtk4 -n DzoneMauiLinux -o /work/generated
  project=$(find /work/generated -name '*.csproj' | head -1)
  cp /work/probes/MauiProbe.cs /work/probes/PlatformClient.cs "$(dirname "$project")/"
  # Keep the template entry point and register our code-only Application.
  python3 /work/probes/patch.py maui /work/generated
  set -- dotnet run --project "$project"
  ;;
 uno|wasm)
  dotnet new install Uno.Templates
  dotnet new unoapp -n DzoneUno -o /work/generated -platforms desktop wasm
  project=$(find /work/generated -name 'DzoneUno.csproj' | head -1)
  cp /work/probes/UnoProbe.cs /work/probes/PlatformClient.cs "$(dirname "$project")/"
  python3 /work/probes/patch.py uno /work/generated
  if [ "$HOST_KIND" = wasm ]; then
    dotnet publish "$project" -f net10.0-browserwasm -c Release -o /work/publish
    exec python3 /work/probes/serve.py /work/publish/wwwroot
  fi
  set -- dotnet run --project "$project" -f net10.0-desktop -c Release --no-launch-profile
  ;;
 *) exit 2;;
esac
Xvfb "$DISPLAY" -screen 0 1280x900x24 -nolisten tcp &
trap 'kill $(jobs -p) 2>/dev/null || true' EXIT
for i in $(seq 1 50); do
 [ -S "/tmp/.X11-unix/X${DISPLAY#:}" ] && break
 sleep .1
done
openbox &
x11vnc -display "$DISPLAY" -localhost -nopw -forever -shared -rfbport 5900 &
websockify --web=/usr/share/novnc 6080 127.0.0.1:5900 &
"$@"
