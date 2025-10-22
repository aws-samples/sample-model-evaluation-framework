# Adding New Evaluation Tools to ModelEvalInfra

This guide provides high-level instructions for adding new evaluation tools to the Model Evaluation Infrastructure. The infrastructure is designed with a modular architecture that allows for easy integration of additional evaluation tools.

## Table of Contents

1. [Overview](#overview)
2. [Tool Integration Architecture](#tool-integration-architecture)
3. [Step-by-Step Guide](#step-by-step-guide)
4. [Adding AWS Bedrock-based Tools](#adding-aws-bedrock-based-tools)
5. [Troubleshooting](#troubleshooting)

## Overview

The Model Evaluation Infrastructure is designed to be tool-agnostic, allowing for the integration of various evaluation tools. Each tool follows a standard pattern for integration, making it straightforward to add new tools to the system.

The infrastructure uses a two-stage transformation architecture:
1. **LLM-specific decoders** convert various LLM formats to a common intermediate format
2. **Tool-specific transformers** convert from the intermediate format to each evaluation tool's required format

## Tool Integration Architecture

Each evaluation tool in the system consists of the following components:

```
tools/
└── newtool/
    ├── config/       # Tool configuration files
    │   └── default.yaml
    ├── construct/    # CDK constructs for the tool
    │   └── index.ts
    ├── container/    # Docker container implementation
    │   ├── Dockerfile
    │   ├── evaluate.ts
    │   ├── server.ts
    │   └── package.json
    └── format/       # Format transformation reference
        └── transform.ts
```

## Step-by-Step Guide

### Step 1: Create Tool Directory Structure

Create the directory structure for your new tool following the pattern shown above.

### Step 2: Implement Tool Configuration

Create a configuration file for your tool in `config/default.yaml` that defines:
- Tool-specific parameters
- S3 configuration for input/output
- Any other tool-specific settings

### Step 3: Create Docker Container

Implement the Docker container for your tool:
1. Create a Dockerfile
2. Implement server.ts for handling HTTP requests
3. Implement evaluate.ts for the evaluation logic
4. Create package.json and tsconfig.json

### Step 4: Implement Format Transformation

Create a transform.ts file that converts from the common intermediate format to your tool's specific format.

### Step 5: Create CDK Construct

Implement a CDK construct that:
1. Creates the necessary infrastructure for your tool
2. Implements the IToolConstruct interface
3. Sets up the ECS task for running your tool
4. Configures the Step Functions task

### Step 6: Register the Tool

Update the `tools/common/tool-construct.ts` file to include your new tool in the createToolConstruct function.

### Step 7: Update Prompt Transformer

Update the `prompt-transformer/app.ts` file to include transformation logic for your new tool.

### Step 8: Test and Deploy

1. Build the TypeScript code
2. Deploy with your new tool
3. Upload test data and run the evaluation

## Adding AWS Bedrock-based Tools

If you're adding a tool that uses AWS Bedrock services, ensure:

1. The task role has the necessary Bedrock permissions
2. The configuration includes Bedrock-specific parameters
3. The evaluation logic properly integrates with Bedrock APIs

## Troubleshooting

### Common Issues

1. **Docker Build Errors**:
   - For ARM-based machines deploying to x86 AWS, run the setup-qemu.sh script
   - Ensure your Dockerfile includes the platform flag

2. **Permission Issues**:
   - Check that your task role has the necessary permissions for your tool
   - For AWS services, ensure the role has the appropriate service-specific permissions

3. **Integration Errors**:
   - Verify that your tool's format transformation correctly handles the intermediate format
   - Check CloudWatch logs for detailed error messages

4. **Deployment Failures**:
   - Ensure all required files are in place
   - Check for syntax errors in TypeScript files
   - Verify that your tool is properly registered in the tool-construct.ts file

For more detailed troubleshooting, check the CloudWatch logs for your specific tool's ECS tasks.