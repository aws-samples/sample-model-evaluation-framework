FROM node:22-slim@sha256:2f3571619daafc6b53232ebf2fcc0817c1e64795e92de317c1684a915d13f1a5

WORKDIR /app

# Install dependencies
COPY package*.json ./
RUN npm install

# Copy TypeScript source files and config
COPY *.ts tsconfig.json ./

# Compile TypeScript to JavaScript
RUN npm run build

# Set environment variables
ENV NODE_ENV=production

# Create a non-root user and switch to it (updated)
RUN groupadd appuser && \
    useradd -g appuser -m -d /home/appuser appuser
RUN chown -R appuser:appuser /app
USER appuser



# Add healthcheck
HEALTHCHECK --interval=30s --timeout=10s --start-period=5s --retries=3 \
  CMD ["wget", "-q", "--spider", "http://localhost:3000/health"]

# Run the application
CMD ["node", "dist/app.js"]