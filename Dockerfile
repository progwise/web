FROM node:22-bookworm-slim AS build
WORKDIR /app
COPY package*.json ./
RUN npm ci --no-audit --no-fund
COPY astro.config.mjs tsconfig.json ./
COPY public public
COPY src src
COPY server/choice.mjs server/booking-context.mjs server/booking-copy.mjs server/
ENV PUBLIC_DIRECT_BOOKING=true ASTRO_TELEMETRY_DISABLED=1
RUN npm run build

FROM node:22-bookworm-slim
WORKDIR /app
COPY package*.json ./
RUN npm ci --omit=dev --ignore-scripts --no-audit --no-fund && mkdir /data && chown node:node /data
COPY --from=build /app/dist dist
COPY server server
USER node
ENV DB_PATH=/data/bookings.sqlite
EXPOSE 8080
CMD ["node","server/start.mjs"]
HEALTHCHECK --interval=30s --timeout=5s --start-period=60s --retries=3 CMD ["node","-e","fetch('http://127.0.0.1:8080/').then(r=>process.exit(r.ok?0:1))"]
