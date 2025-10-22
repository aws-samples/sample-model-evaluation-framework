# Use Node.js base image which typically has fewer issues
FROM node:22-slim@sha256:2f3571619daafc6b53232ebf2fcc0817c1e64795e92de317c1684a915d13f1a5

# Set working directory
WORKDIR /app

# Install Python and system dependencies with disk space optimization
RUN apt-get update && \
    apt-get install -y --no-install-recommends \
    python3 \
    python3-pip \
    python3-dev \
    curl \
    build-essential \
    git \
    unzip \
    && apt-get clean \
    && rm -rf /var/lib/apt/lists/* \
    && rm -rf /var/cache/apt/archives/* \
    && rm -rf /tmp/* \
    && rm -rf /var/tmp/*

# Create symlink for python
RUN ln -sf /usr/bin/python3 /usr/bin/python

# Verify pip installation and install AWS CLI
RUN python3 -m pip install --upgrade pip --break-system-packages && \
    python3 -m pip install --no-cache-dir awscli --break-system-packages

# Install Python dependencies
RUN python3 -m pip install --no-cache-dir --break-system-packages \
    boto3>=1.28.57 \
    numpy>=1.24.3 \
    pandas>=2.0.3 \
    scikit-learn>=1.3.0 \
    awscrt>=0.16.7 \
    python-dateutil>=2.8.2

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
ENV AWS_SDK_LOAD_CONFIG=1

# Create a non-root user and switch to it
RUN groupadd appuser && \
    useradd -g appuser -m -d /home/appuser appuser
RUN chown -R appuser:appuser /app
USER appuser

# Add healthcheck
HEALTHCHECK --interval=30s --timeout=10s --start-period=5s --retries=3 \
  CMD ["curl", "-f", "http://localhost:3000/health"]

# Run as a task, not a service
ENTRYPOINT ["node", "dist/server.js"]