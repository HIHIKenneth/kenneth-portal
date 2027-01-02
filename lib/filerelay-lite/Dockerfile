FROM node:22-alpine
WORKDIR /app
COPY server.mjs local_relay_ui.html ./
ENV RELAY_PORT=8090
ENV DATA_DIR=/data
VOLUME ["/data"]
EXPOSE 8090
CMD ["node", "server.mjs"]
