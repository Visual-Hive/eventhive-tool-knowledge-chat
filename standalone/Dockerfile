FROM node:20-slim

WORKDIR /app

# Install system dependencies for pdf-parse
RUN apt-get update && apt-get install -y --no-install-recommends \
    ca-certificates \
    && rm -rf /var/lib/apt/lists/*

# Install dependencies first (layer cache)
COPY package.json ./
RUN npm install --omit=dev

# Copy application source
COPY . .

# Create upload directory
RUN mkdir -p /data/uploads

EXPOSE 3000

CMD ["node", "server/index.js"]
