FROM node:26-slim@sha256:0266f6c9d930c7e62881a56f737231ea23fc02b0e96703da0784a09032f71389 AS build
WORKDIR /app
COPY package.json package-lock.json buf.yaml buf.gen.yaml ./
COPY proto proto
COPY api api
RUN npm ci
COPY . .
RUN npm run build && npm prune --omit=dev

# The server runs from its TypeScript sources through Node's type stripping,
# so only the built SPA needs a build step.
FROM node:26-slim@sha256:0266f6c9d930c7e62881a56f737231ea23fc02b0e96703da0784a09032f71389
WORKDIR /app
ENV NODE_ENV=production
ENV LORE_WEB_STATIC_DIR=/app/dist/web
COPY --from=build /app/package.json ./
COPY --from=build /app/node_modules node_modules
COPY --from=build /app/src/server src/server
COPY --from=build /app/src/gen src/gen
COPY --from=build /app/dist/web dist/web
USER node
EXPOSE 8090
CMD ["node", "src/server/main.ts"]
