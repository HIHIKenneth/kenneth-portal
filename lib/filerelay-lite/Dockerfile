FROM node:22-alpine
WORKDIR /app
COPY server.mjs ws-relay.mjs local_relay_ui.html remote.html remote.css remote.js remote-manifest.json remote-icon.svg ./
ENV RELAY_PORT=8090
ENV DATA_DIR=/data
VOLUME ["/data"]
EXPOSE 8090
CMD ["node", "server.mjs"]
