# Builds the whole app for hosting. Nothing secret goes into this image.

# 1. The encryption module (Rust to WebAssembly)
FROM rust:1-bookworm AS crypto
RUN rustup target add wasm32-unknown-unknown && cargo install wasm-pack --locked
WORKDIR /app/crypto-wasm
COPY crypto-wasm ./
RUN wasm-pack build --target web --out-dir ../client/src/encryption/pkg

# 2. The website
FROM node:24-bookworm-slim AS website
WORKDIR /app/client
COPY client/package.json client/package-lock.json ./
RUN npm ci
COPY client ./
COPY --from=crypto /app/client/src/encryption/pkg ./src/encryption/pkg
RUN npm run build

# 3. The server, which also serves the website
FROM node:24-bookworm-slim
ENV NODE_ENV=production
WORKDIR /app/server
COPY server/package.json server/package-lock.json ./
RUN npm ci --omit=dev
COPY server/src ./src
COPY --from=website /app/client/dist ../client/dist
USER node
CMD ["node", "src/server.js"]
