# Stimmen für die Ansagen (Supertonic 3, Lizenz OpenRAIL-M)
FROM node:24-alpine AS stimmen
ADD --checksum=sha256:82fa96f91c4ef8abaae3a14a3f4153facf88bed821d1f7331cec2700f432c427 https://github.com/k2-fsa/sherpa-onnx/releases/download/tts-models/sherpa-onnx-supertonic-3-tts-int8-2026-05-11.tar.bz2 /tmp/stimmen.tar.bz2
RUN mkdir /stimmen && tar -xjf /tmp/stimmen.tar.bz2 -C /stimmen --strip-components=1

# Debian statt Alpine, weil die Sprachausgabe glibc braucht
FROM node:24-slim
WORKDIR /app
ENV NODE_ENV=production DATA_DIR=/data VOICE_DIR=/stimmen
COPY --from=stimmen /stimmen /stimmen
COPY package.json package-lock.json ./
RUN npm ci --omit=dev --no-audit --no-fund && npm cache clean --force
COPY src ./src
COPY public ./public
RUN mkdir /data && chown node:node /data
USER node
VOLUME /data
EXPOSE 8080 8443
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s CMD ["node", "-e", "fetch('http://127.0.0.1:8080/api/gesund').then((r) => process.exit(r.ok ? 0 : 1), () => process.exit(1))"]
CMD ["node", "src/server.js"]
