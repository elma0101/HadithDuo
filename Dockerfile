# Siraj al-Hadith server: the recitation API (and, unless API_ONLY=1, the web app).
# Build:  docker build -t sirajalhadith .
# Run:    docker run --rm -p 8080:8080 -e GEMINI_API_KEY=... sirajalhadith
# Needs the Git LFS files checked out (bundled audio) when serving the web app.

FROM node:22-bookworm-slim AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY . .
RUN npm run build

FROM node:22-bookworm-slim
WORKDIR /app
ENV NODE_ENV=production \
    PORT=8080
COPY package.json package-lock.json ./
RUN npm ci --omit=dev --no-audit --no-fund && npm cache clean --force
COPY --from=build /app/dist ./dist
COPY server.ts ./
COPY server ./server
COPY src ./src
USER node
EXPOSE 8080
CMD ["npm", "start"]
