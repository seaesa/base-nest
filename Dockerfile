# Targets: default = the API (`node dist/worker.js` runs the job worker from the same image);
# `--target migrate` = a one-shot job that applies Prisma migrations before a release.
FROM node:26.13.0-bookworm-slim AS build
WORKDIR /app
# Node 26 ships without corepack; the version matches packageManager in package.json.
RUN npm install -g pnpm@12.21.0
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
RUN --mount=type=cache,target=/root/.local/share/pnpm/store pnpm install --frozen-lockfile
COPY . .
RUN pnpm exec prisma generate && pnpm build

FROM build AS migrate
USER node
CMD ["pnpm", "exec", "prisma", "migrate", "deploy"]

FROM build AS prod-deps
RUN pnpm prune --prod --ignore-scripts

FROM node:26.13.0-bookworm-slim
WORKDIR /app
ENV NODE_ENV=production
COPY --from=prod-deps --chown=10001:10001 /app/node_modules ./node_modules
COPY --from=build --chown=10001:10001 /app/dist ./dist
COPY --from=build --chown=10001:10001 /app/package.json ./
USER 10001:10001
EXPOSE 3000
CMD ["node", "dist/main.js"]
