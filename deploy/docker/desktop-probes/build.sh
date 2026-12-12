#!/bin/sh
set -eu
cd /work
# Validate configuration before installing templates.
dotnet nuget list source --configfile /work/NuGet.Config
for directory in "$NUGET_PACKAGES" "$NUGET_HTTP_CACHE_PATH"; do
 test -w "$directory" || { echo "NuGet cache not writable: $directory" >&2; exit 1; }
done
case "$HOST_KIND" in
 maui)
  dotnet new install Microsoft.Maui.Platforms.Linux.Gtk4.Templates@0.1.0-preview.16.26607.2 --nuget-source https://api.nuget.org/v3/index.json
  dotnet new maui-linux-gtk4 -n DzoneMauiLinux -o /work/generated
  project=$(find /work/generated -name '*.csproj' | head -1)
  cp /work/probes/MauiProbe.cs /work/probes/PlatformClient.cs "$(dirname "$project")/"
  python3 /work/probes/patch.py maui /work/generated
  framework=net11.0
  ;;
 uno|wasm)
  dotnet new install Uno.Templates@7.0.22 --nuget-source https://api.nuget.org/v3/index.json
  if [ "$HOST_KIND" = uno ]; then platform=desktop; framework=net10.0-desktop; else platform=wasm; framework=net10.0-browserwasm; fi
  dotnet new unoapp -n DzoneUno -o /work/generated -platforms "$platform"
  project=$(find /work/generated -name 'DzoneUno.csproj' | head -1)
  cp /work/probes/UnoProbe.cs /work/probes/PlatformClient.cs "$(dirname "$project")/"
  python3 /work/probes/patch.py uno /work/generated
  ;;
 *) exit 2;;
esac
test -n "$project"
for attempt in 1 2 3; do
 if dotnet restore "$project" --disable-parallel --configfile /work/NuGet.Config; then break; fi
 if [ "$attempt" = 3 ]; then exit 1; fi
 sleep 5
done
# Use the actual MAUI template framework (which may include a platform suffix).
if [ "$HOST_KIND" = maui ]; then
 dotnet publish "$project" -c Release --no-restore -o /work/publish
else
 dotnet publish "$project" -f "$framework" -c Release --no-restore -o /work/publish
fi
if [ "$HOST_KIND" = wasm ]; then
 test -f /work/publish/wwwroot/index.html
 : > /work/entry-dll
else
 dll=$(find /work/publish -maxdepth 1 -name '*.runtimeconfig.json' | head -1)
 test -n "$dll"
 dll="${dll%.runtimeconfig.json}.dll"
 test -f "$dll"
 printf '%s\n' "$dll" > /work/entry-dll
fi
