#!/bin/bash
set -e

echo "Setting up QEMU for multi-architecture Docker builds..."
echo "This is only needed if you're experiencing Docker architecture compatibility issues."
echo "For example, if you're using an ARM-based machine (like M1/M2 Mac) to deploy to x86 AWS."

# Install QEMU for multi-architecture Docker builds
docker run --privileged --rm tonistiigi/binfmt --install all

echo "QEMU setup completed successfully."
echo "You can now build Docker images for different architectures."
echo "Example: docker build --platform linux/amd64 -t prompt-transformer:latest ./prompt-transformer"
