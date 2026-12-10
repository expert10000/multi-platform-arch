FROM node:22-bookworm
RUN apt-get update && apt-get install -y --no-install-recommends xvfb x11vnc novnc websockify openbox xauth libgtk-3-0 libnss3 libasound2 libgbm1 libxss1 libxtst6 libnotify4 libatk-bridge2.0-0 libdrm2 fonts-liberation && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY --chown=node:node apps/hosts/electron/ ./apps/hosts/electron/
COPY --chown=node:node apps/hosts/shared/ ./apps/hosts/shared/
COPY --chown=node:node packages/ ./packages/
COPY --chown=node:node deploy/docker/start-electron-display.sh /usr/local/bin/start-electron-display
RUN sed -i 's/\r$//' /usr/local/bin/start-electron-display && sh -n /usr/local/bin/start-electron-display
RUN install -d -o root -g root -m 1777 /tmp/.X11-unix
USER node
RUN cd apps/hosts/electron && npm install --no-audit --no-fund
ENV DISPLAY=:99
EXPOSE 6080
ENTRYPOINT ["sh", "/usr/local/bin/start-electron-display"]
