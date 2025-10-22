#!/bin/bash
set -e

echo "Building Docker images for Model Evaluation tools..."

# Check Docker architecture
DOCKER_ARCH=$(docker info | grep Architecture)
echo "Detected Docker architecture: $DOCKER_ARCH"

# Determine if we're on ARM (like M1/M2 Mac)
BUILD_PLATFORM=""
if [[ $DOCKER_ARCH == *"arm64"* ]]; then
  echo "ARM architecture detected. Building for linux/amd64 to ensure compatibility with AWS ECS Fargate."
  echo ""
  
  read -p "Build for x86/amd64? (y/n): " choice
  if [[ $choice == "y" || $choice == "Y" ]]; then
    # Check if QEMU is installed
    if ! docker buildx ls | grep -q "linux/amd64"; then
      echo "Setting up QEMU for multi-architecture support..."
      echo "Running setup-qemu.sh on the host machine..."
      ./setup-qemu.sh
    fi
    
    BUILD_PLATFORM="--platform linux/amd64"
    echo "Building for linux/amd64..."
  else
    echo "Building for host architecture (may cause 'exec format error' in ECS Fargate)..."
  fi
else
  # Not on ARM, just build normally
  echo "Building for native architecture..."
fi

# Build prompt-transformer image
echo "Building prompt-transformer image..."
docker build "$BUILD_PLATFORM" -t prompt-transformer:latest ./prompt-transformer

# Build promptfoo containers
echo "Building promptfoo UI container..."
docker build "$BUILD_PLATFORM" -t promptfoo-ui:latest ./tools/promptfoo/container

echo "Building promptfoo evaluation container..."
docker build "$BUILD_PLATFORM" -t promptfoo-eval:latest ./tools/promptfoo/container/eval-task

# Build bedrock-eval container
echo "Building bedrock-eval container..."
docker build "$BUILD_PLATFORM" -t bedrock-eval:latest ./tools/bedrock-eval/container

# Build fmeval container
echo "Building fmeval container..."
docker build "$BUILD_PLATFORM" -t fmeval:latest ./tools/fmeval/container

echo ""
echo "All Docker images built successfully!"
echo ""
echo "IMPORTANT: Architecture Compatibility Fix Applied"
echo "=============================================="
echo "The CDK constructs have been updated to automatically build images for linux/amd64"
echo "platform to prevent 'exec format error' when deploying to ECS Fargate from ARM Macs."
echo ""
echo "Changes made:"
echo "- Added Platform.LINUX_AMD64 to all ContainerImage.fromAsset() calls"
echo "- This ensures images are built for x86_64 architecture compatible with ECS Fargate"
echo ""
echo "Note: This script is optional. The CDK will automatically build images with the"
echo "correct platform during deployment. However, you can use this script to pre-build"
echo "and test images locally."
