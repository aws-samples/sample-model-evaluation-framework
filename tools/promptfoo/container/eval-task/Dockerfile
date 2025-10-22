FROM node:22-slim@sha256:2f3571619daafc6b53232ebf2fcc0817c1e64795e92de317c1684a915d13f1a5

# Set shell options for better error handling
SHELL ["/bin/bash", "-o", "pipefail", "-c"]

# Install necessary tools including AWS CLI
# Install necessary tools
# Use a more robust approach to package installation
RUN apt-get clean && \
    rm -rf /var/lib/apt/lists/* && \
    apt-get update --fix-missing && \
    apt-get install -y --no-install-recommends \
    python3 \
    python3-pip \
    curl \
    unzip \
    git \
    bash \
    awscli \
    && rm -rf /var/lib/apt/lists/*

# Install promptfoo CLI
RUN npm install -g promptfoo

# Set the working directory
WORKDIR /app

RUN chmod 777 /app

# Copy the provider.py file into the container
COPY provider.py /app/provider.py

# Copy the run.sh script into the container
COPY run.sh /app/run.sh

# Make the run.sh script executable
RUN chmod 777 /app/run.sh

# Create a non-root user and switch to it (updated)
RUN groupadd appuser && \
    useradd -g appuser -m -d /home/appuser appuser
RUN chown -R appuser:appuser /app
USER appuser


# Add healthcheck
HEALTHCHECK --interval=30s --timeout=10s --start-period=5s --retries=3 \
  CMD ["sh", "-c", "ps aux | grep -q run.sh"]

# Set the default command to keep the container idle
ENTRYPOINT ["/bin/bash", "/app/run.sh"]