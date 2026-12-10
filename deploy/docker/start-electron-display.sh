#!/bin/sh
set -eu
# Local-only disposable experiment; no VNC port published.
Xvfb "$DISPLAY" -screen 0 1280x900x24 -nolisten tcp &
xvfb_pid=$!
trap 'kill "$xvfb_pid" ${wm_pid:-} ${vnc_pid:-} ${web_pid:-} 2>/dev/null || true' EXIT
for i in $(seq 1 50); do
  [ -S "/tmp/.X11-unix/X${DISPLAY#:}" ] && break
  sleep 0.1
done
openbox & wm_pid=$!
x11vnc -display "$DISPLAY" -localhost -nopw -forever -shared -rfbport 5900 & vnc_pid=$!
websockify --web=/usr/share/novnc 6080 127.0.0.1:5900 & web_pid=$!
cd /app/apps/hosts/electron
# Chromium sandbox must remain enabled; if unavailable, record failure instead of silently disabling it.
./node_modules/.bin/electron .
