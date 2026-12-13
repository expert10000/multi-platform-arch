#!/bin/sh
set -eu
# Local-only disposable experiment; no VNC port published.
rm -f "/tmp/.X${DISPLAY#:}-lock" "/tmp/.X11-unix/X${DISPLAY#:}"
resolution="${DZONE_DISPLAY_RESOLUTION:-1920x1080}"
case "$resolution" in
  1280x900|1600x900|1920x1080|2560x1440) ;;
  *) echo "Unsupported DZONE_DISPLAY_RESOLUTION: $resolution" >&2; exit 2 ;;
esac
echo "DZONE virtual desktop: ${resolution}x24"
Xvfb "$DISPLAY" -screen 0 "${resolution}x24" -dpi 96 -nolisten tcp &
xvfb_pid=$!
trap 'kill "$xvfb_pid" ${wm_pid:-} ${vnc_pid:-} ${web_pid:-} 2>/dev/null || true' EXIT
for i in $(seq 1 50); do
  [ -S "/tmp/.X11-unix/X${DISPLAY#:}" ] && break
  kill -0 "$xvfb_pid"
  sleep 0.1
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
openbox --config-file "$HOME/.config/openbox/dzone-rc.xml" & wm_pid=$!
x11vnc -display "$DISPLAY" -localhost -nopw -forever -shared -rfbport 5900 & vnc_pid=$!
# Do not expose a working HTTP page until the actual VNC server responds.
ready=false
for i in $(seq 1 20); do
  kill -0 "$vnc_pid" || { echo "ERROR: x11vnc exited before readiness" >&2; exit 1; }
  if node -e 'const s=require("net").connect(5900,"127.0.0.1");s.setTimeout(1000);s.on("data",b=>{s.destroy();process.exit(b.toString().startsWith("RFB ")?0:1)});s.on("error",()=>process.exit(1));s.on("timeout",()=>process.exit(1))' >/dev/null 2>&1; then ready=true; break; fi
  sleep .5
done
[ "$ready" = true ] || { echo "ERROR: VNC RFB handshake failed" >&2; exit 1; }
echo "DZONE VNC ready (RFB handshake)"
websockify --web=/usr/share/novnc 6080 127.0.0.1:5900 & web_pid=$!
cd /app/apps/hosts/electron
# no-new-privileges prevents the setuid helper from elevating.
# Require the unprivileged user namespace sandbox instead; never use --no-sandbox.
if ! unshare --user --map-root-user true; then
  echo "ERROR: Docker kernel/seccomp does not permit unprivileged user namespaces; Chromium sandbox cannot start." >&2
  exit 78
fi
./node_modules/.bin/electron --disable-setuid-sandbox .
