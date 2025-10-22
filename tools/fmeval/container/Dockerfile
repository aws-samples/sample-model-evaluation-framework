FROM python:3.12-slim@sha256:0175d8ff0ad1dc8ceca4bcf311c3e47d08807a940959fa1cdbcefa87841883a1

# Add build argument to force cache invalidation
ARG CACHE_BUST=1

# Set shell options for better error handling
SHELL ["/bin/bash", "-o", "pipefail", "-c"]

# Set working directory
WORKDIR /app

# Install system dependencies
RUN apt-get update && \
    apt-get install -y --no-install-recommends \
    curl \
    gnupg \
    build-essential \
    git \
    && apt-get clean \
    && rm -rf /var/lib/apt/lists/*

# Install Node.js for the server
RUN curl -fsSL https://deb.nodesource.com/setup_18.x | bash - && \
    apt-get update && \
    apt-get install -y --no-install-recommends nodejs && \
    apt-get clean && \
    rm -rf /var/lib/apt/lists/*

# Install AWS FMEval library and dependencies
# Note: fmeval requires specific versions of dependencies
RUN pip install --no-cache-dir \
    boto3>=1.28.57 \
    numpy>=1.24.3 \
    pandas>=2.0.3 \
    scikit-learn>=1.3.0 \
    transformers>=4.30.2 \
    torch>=2.0.1 \
    datasets>=2.14.0

# Install AWS FMEval from GitHub to ensure we get the latest version
# This also ensures all dependencies are properly resolved
RUN pip install --no-cache-dir git+https://github.com/aws/fmeval.git

# Copy package files
COPY package*.json ./
COPY tsconfig.json ./

# Install Node.js dependencies
RUN npm install

# Copy source files
COPY . .

# Compile TypeScript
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
  CMD ["curl", "-f", "http://localhost:3000/health"]

# Run as a task, not a service
ENTRYPOINT ["node", "dist/server.js"]