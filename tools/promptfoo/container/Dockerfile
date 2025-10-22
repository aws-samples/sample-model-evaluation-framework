FROM ghcr.io/promptfoo/promptfoo:0.114.4@sha256:fc45c4a7f69a079d674f9123ca8f686f266cef911a987e75764ce81e069d4591

# Switch to existing non-root user (common in Node.js images)
USER node

# Expose port for the server
EXPOSE 3000

# Set environment variables
ENV NODE_ENV=production

# Add healthcheck
HEALTHCHECK --interval=30s --timeout=10s --start-period=5s --retries=3 \
  CMD ["curl", "-f", "http://localhost:3000/health"]
