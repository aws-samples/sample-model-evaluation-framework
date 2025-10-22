#!/bin/bash
set -e

echo "Setting up Model Evaluation Infrastructure (TypeScript)..."

# Install dependencies
echo "Installing dependencies..."
npm install

# Install AWS CDK globally if not already installed
if ! command -v cdk &> /dev/null; then
    echo "Installing AWS CDK globally..."
    npm install -g aws-cdk
fi

# Build the TypeScript code with clean build
echo "Building TypeScript code with clean build..."
npm run clean:build

echo "Setup completed successfully!"
echo "You can now deploy the infrastructure with:"
echo "  - For promptfoo: ./deploy.sh promptfoo openai"
echo "  - For fmeval: ./deploy.sh fmeval openai"