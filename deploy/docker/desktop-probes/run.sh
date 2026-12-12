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
Xvfb "$DISPLAY" -screen 0 1280x900x24 -nolisten tcp &
xpid=$!
wm= vnc= web=
trap 'kill "$xpid" $wm $vnc $web 2>/dev/null || true' EXIT
for i in $(seq 1 50); do
 [ -S "/tmp/.X11-unix/X${DISPLAY#:}" ] && break
 kill -0 "$xpid"
 sleep .1
done
test -S "/tmp/.X11-unix/X${DISPLAY#:}"
openbox & wm=$!
x11vnc -display "$DISPLAY" -localhost -nopw -forever -shared -rfbport 5900 & vnc=$!
websockify --web=/usr/share/novnc 6080 127.0.0.1:5900 & web=$!
dotnet "$dll"
