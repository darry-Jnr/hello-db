# Small image, small build: friendly to a 1-core server.
FROM node:22-alpine

WORKDIR /app

# Install dependencies first so Docker can reuse this step
COPY package.json package-lock.json ./
RUN npm ci --omit=dev

COPY server.js ./
COPY public ./public

ENV NODE_ENV=production
ENV PORT=3000
EXPOSE 3000

# Do not run as root inside the container
USER node

CMD ["node", "server.js"]
