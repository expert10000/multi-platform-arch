# syntax=docker/dockerfile:1
ARG SDK_IMAGE=mcr.microsoft.com/dotnet/sdk:10.0-noble
ARG RUNTIME_IMAGE=mcr.microsoft.com/dotnet/runtime:10.0-noble
FROM ${SDK_IMAGE} AS builder
ARG INSTALL_WASM=true
ARG HOST_KIND=uno
RUN apt-get update && apt-get install -y --no-install-recommends python3 libgtk-4-dev gir1.2-gtk-4.0 gobject-introspection libgirepository1.0-dev pkg-config libx11-6 libxext6 libxi6 libxrender1 libxrandr2 libgl1 libfontconfig1 libice6 libsm6 libxkbcommon0 xvfb x11vnc novnc websockify openbox xauth fonts-liberation && rm -rf /var/lib/apt/lists/*
RUN if [ "$INSTALL_WASM" = true ]; then dotnet workload install wasm-tools --skip-manifest-update; fi && useradd -m -u 10001 experiment && mkdir -p /work && chown experiment:experiment /work
WORKDIR /work
COPY --chown=experiment:experiment deploy/docker/desktop-probes/ /work/probes/
RUN sed -i 's/\r$//' /work/probes/run.sh /work/probes/build.sh && sh -n /work/probes/run.sh && sh -n /work/probes/build.sh
RUN install -d -o root -g root -m 1777 /tmp/.X11-unix
RUN install -d -o experiment -g experiment /var/cache/dzone-nuget /home/experiment/.nuget/NuGet && install -o experiment -g experiment -m 644 /work/probes/NuGet.Config /work/NuGet.Config && install -o experiment -g experiment -m 644 /work/probes/NuGet.Config /home/experiment/.nuget/NuGet/NuGet.Config
USER experiment
ENV HOME=/home/experiment DISPLAY=:99 DOTNET_CLI_HOME=/home/experiment HOST_KIND=${HOST_KIND}
ENV NUGET_PACKAGES=/var/cache/dzone-nuget/packages NUGET_HTTP_CACHE_PATH=/var/cache/dzone-nuget/http NUGET_ENHANCED_MAX_NETWORK_TRY_COUNT=6 NUGET_ENHANCED_NETWORK_RETRY_DELAY_MILLISECONDS=3000
RUN --mount=type=cache,id=dzone-desktop-nuget-packages-v2,target=/var/cache/dzone-nuget/packages,uid=10001,gid=10001,sharing=locked --mount=type=cache,id=dzone-desktop-nuget-http-v2,target=/var/cache/dzone-nuget/http,uid=10001,gid=10001,sharing=locked sh /work/probes/build.sh
FROM ${RUNTIME_IMAGE} AS runtime
ARG HOST_KIND=uno
RUN apt-get update && apt-get install -y --no-install-recommends python3 libgtk-4-1 gir1.2-gtk-4.0 libx11-6 libxext6 libxi6 libxrender1 libxrandr2 libgl1 libfontconfig1 libice6 libsm6 libxkbcommon0 xvfb x11vnc novnc websockify openbox xauth fonts-liberation && rm -rf /var/lib/apt/lists/*
RUN useradd -m -u 10001 experiment && install -d -o experiment -g experiment /work && install -d -o root -g root -m 1777 /tmp/.X11-unix
WORKDIR /work
COPY --from=builder --chown=experiment:experiment /work/publish/ /work/publish/
COPY --from=builder --chown=experiment:experiment /work/probes/run.sh /work/probes/serve.py /work/probes/
# WASM does not launch a managed DLL; keep a marker for a uniform copy step.
COPY --from=builder --chown=experiment:experiment /work/entry-dll /work/entry-dll
COPY deploy/docker/novnc-index.html /usr/share/novnc/index.html
USER experiment
ENV DISPLAY=:99 HOST_KIND=${HOST_KIND}
HEALTHCHECK --interval=15s --timeout=5s --start-period=30s --retries=3 CMD python3 -c "import os,urllib.request; p='/' if os.environ['HOST_KIND']=='wasm' else '/vnc.html'; assert urllib.request.urlopen('http://127.0.0.1:6080'+p,timeout=3).status==200"
ENTRYPOINT ["sh", "/work/probes/run.sh"]
