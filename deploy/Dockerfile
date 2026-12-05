FROM node:20-bookworm-slim

WORKDIR /app
COPY . .
RUN npm ci --omit=dev

EXPOSE 4000
CMD ["node", "apps/api/src/index.js"]

