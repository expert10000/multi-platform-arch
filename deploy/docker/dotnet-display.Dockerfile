ARG SDK_IMAGE=mcr.microsoft.com/dotnet/sdk:10.0-noble
FROM ${SDK_IMAGE}
ARG INSTALL_WASM=true
ARG HOST_KIND=uno
RUN apt-get update && apt-get install -y --no-install-recommends python3 libgtk-4-dev gir1.2-gtk-4.0 gobject-introspection libgirepository1.0-dev pkg-config libx11-6 libxext6 libxi6 libxrender1 libxrandr2 libgl1 libfontconfig1 libice6 libsm6 libxkbcommon0 xvfb x11vnc novnc websockify openbox xauth fonts-liberation && rm -rf /var/lib/apt/lists/*
RUN if [ "$INSTALL_WASM" = true ]; then dotnet workload install wasm-tools --skip-manifest-update; fi && useradd -m -u 10001 experiment && mkdir -p /work && chown experiment:experiment /work
WORKDIR /work
COPY --chown=experiment:experiment deploy/docker/desktop-probes/ /work/probes/
RUN sed -i 's/\r$//' /work/probes/run.sh /work/probes/build.sh && sh -n /work/probes/run.sh && sh -n /work/probes/build.sh
RUN install -d -o root -g root -m 1777 /tmp/.X11-unix
USER experiment
ENV DISPLAY=:99 DOTNET_CLI_HOME=/home/experiment HOST_KIND=${HOST_KIND}
RUN sh /work/probes/build.sh
ENTRYPOINT ["sh", "/work/probes/run.sh"]
