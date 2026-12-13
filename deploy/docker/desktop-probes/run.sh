#!/bin/sh
set -eu
cd /work
if [ "$HOST_KIND" = wasm ]; then
 exec python3 /work/probes/serve.py /work/publish/wwwroot
fi
test -f /work/entry-dll
dll=$(cat /work/entry-dll)
test -f "$dll"
# Only this container's own display is used. Clear stale socket/lock after restart.
rm -f "/tmp/.X${DISPLAY#:}-lock" "/tmp/.X11-unix/X${DISPLAY#:}"
resolution="${DZONE_DISPLAY_RESOLUTION:-1920x1080}"
case "$resolution" in
  1280x900|1600x900|1920x1080|2560x1440) ;;
  *) echo "Unsupported DZONE_DISPLAY_RESOLUTION: $resolution" >&2; exit 2 ;;
esac
echo "DZONE virtual desktop: ${resolution}x24"
Xvfb "$DISPLAY" -screen 0 "${resolution}x24" -dpi 96 -nolisten tcp &
xpid=$!
wm= vnc= web=
trap 'kill "$xpid" $wm $vnc $web 2>/dev/null || true' EXIT
for i in $(seq 1 50); do
 [ -S "/tmp/.X11-unix/X${DISPLAY#:}" ] && break
 kill -0 "$xpid"
 sleep .1
done
test -S "/tmp/.X11-unix/X${DISPLAY#:}"
# Maximize normal application windows only, leaving dialogs untouched.
mkdir -p "$HOME/.config/openbox"
cat > "$HOME/.config/openbox/dzone-rc.xml" <<'XML'
<?xml version="1.0" encoding="UTF-8"?>
<openbox_config xmlns="http://openbox.org/3.4/rc">
  <applications>
    <application class="*" type="normal">
      <maximized>yes</maximized>
    </application>
  </applications>
</openbox_config>
XML
openbox --config-file "$HOME/.config/openbox/dzone-rc.xml" & wm=$!
x11vnc -display "$DISPLAY" -localhost -nopw -forever -shared -rfbport 5900 & vnc=$!
# Do not expose a working HTTP page until the actual VNC server responds.
ready=false
for i in $(seq 1 20); do
  kill -0 "$vnc" || { echo "ERROR: x11vnc exited before readiness" >&2; exit 1; }
  if python3 -c 'import socket; s=socket.create_connection(("127.0.0.1",5900),1); s.settimeout(1); assert s.recv(12).startswith(b"RFB "); s.close()' >/dev/null 2>&1; then ready=true; break; fi
  sleep .5
done
[ "$ready" = true ] || { echo "ERROR: VNC RFB handshake failed" >&2; exit 1; }
echo "DZONE VNC ready (RFB handshake)"
websockify --web=/usr/share/novnc 6080 127.0.0.1:5900 & web=$!
dotnet "$dll"
