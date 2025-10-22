# Troubleshooting Guide for Model Evaluation Infrastructure

This guide provides solutions for common issues you might encounter when working with the Model Evaluation Infrastructure.

## Table of Contents

1. [Deployment Issues](#deployment-issues)
2. [Docker Architecture Issues](#docker-architecture-issues)
3. [Tool-Specific Issues](#tool-specific-issues)
4. [Monitoring and Debugging](#monitoring-and-debugging)

## Deployment Issues

### Docker Image Building

If you encounter issues with Docker image building during deployment:

1. Try building Docker images separately before deployment:
   ```bash
   ./push-images.sh
   ```

2. Check Docker logs for specific error messages:
   ```bash
   docker logs <container_id>
   ```

### ARM-based Machine Deployment (M1/M2 Mac)

When deploying from ARM-based machines (like M1/M2 Mac) to x86 AWS infrastructure:

1. Run the setup-qemu.sh script first to enable multi-architecture Docker builds:
   ```bash
   ./setup-qemu.sh
   ```

2. Edit the prompt-transformer/Dockerfile to uncomment the platform flag:
   ```dockerfile
   FROM --platform=linux/amd64 node:18-alpine
   # FROM node:18-alpine  # Comment this line
   ```

## Docker Architecture Issues

If you encounter `exec format error` in CloudWatch logs during runtime (not during deployment), it may be due to Docker architecture mismatches.

### Understanding the Container Architecture

The project uses two different container approaches:
- **promptfoo container**: Uses a pre-built image pulled from a registry with a specific platform flag
- **prompt-transformer**: Built locally during deployment, which may cause architecture issues

### Fixing Architecture Issues

1. **Check your Docker architecture**:
   ```bash
   docker info | grep Architecture
   ```

2. **For ARM-based machines (like M1/M2 Mac) deploying to x86 AWS**:
   - First, run the setup-qemu.sh script on your host machine:
     ```bash
     ./setup-qemu.sh
     ```
     This installs QEMU for multi-architecture support
     
   - Then edit the prompt-transformer/Dockerfile to uncomment the platform flag:
     ```dockerfile
     FROM --platform=linux/amd64 node:18-alpine
     # FROM node:18-alpine  # Comment this line
     ```
     
   - Redeploy the stack:
     ```bash
     ./deploy.sh promptfoo openai
     ```

3. **Important Notes**:
   - The architecture issues typically happen during runtime when the ECS tasks are executed
   - They won't be caught during CDK deployment
   - Look for "exec format error" in the CloudWatch logs for the ECS tasks
   - QEMU must be installed on your host machine BEFORE building the Docker image
   - Do NOT try to run setup-qemu.sh inside the Docker container

## Tool-Specific Issues

### Promptfoo Issues

1. **UI Access Issues**:
   - Verify that the ALB is properly configured and accessible
   - Check security group settings to ensure port 3000 is open
   - Verify that the promptfoo container is running properly

2. **Format Transformation Issues**:
   - Check the CloudWatch logs for the prompt-transformer ECS task
   - Verify that the input data is in the correct format
   - Check for any errors in the transformation process

### Bedrock Eval Issues

1. **Permission Issues**:
   - Ensure the ECS task role has the necessary permissions for Bedrock
   - The task role must have a trust relationship with both `ecs-tasks.amazonaws.com` and `bedrock.amazonaws.com`
   - Verify that the AWS region supports Bedrock Model Evaluation Jobs

2. **Evaluation Job Failures**:
   - Check the CloudWatch logs for the bedrock-eval ECS task
   - Verify that the input data is properly formatted
   - Check for any errors in the Bedrock Model Evaluation Jobs API

## Monitoring and Debugging

### CloudWatch Logs

Monitor CloudWatch logs for errors and execution details:

1. Navigate to the CloudWatch console in the AWS Management Console
2. Go to the Logs section and find the log group for your ECS tasks
3. Look for error messages or warnings that might indicate issues

### Step Functions Execution History

Check Step Functions execution history for workflow status:

1. Navigate to the Step Functions console in the AWS Management Console
2. Find your workflow execution and check its status
3. Examine the execution details to identify any failed steps

### Container Logs

For container-specific issues, check the ECS task logs:

1. Navigate to the ECS console in the AWS Management Console
2. Find your task and check its logs
3. Look for error messages or warnings that might indicate issues

### Common Error Messages

1. **"exec format error"**: Indicates a Docker architecture mismatch. See the [Docker Architecture Issues](#docker-architecture-issues) section.

2. **"Access denied"**: Indicates a permission issue. Check the IAM roles and policies for your ECS tasks.

3. **"Resource not found"**: Verify that all required resources (S3 buckets, IAM roles, etc.) exist and are properly configured.

4. **"Timeout"**: Check the timeout settings in your configuration files and increase them if necessary.

## Advanced Troubleshooting

### Debugging the Step Function Workflow

To debug the Step Function workflow:

1. Use the AWS Step Functions console to visualize the workflow execution
2. Check the input and output of each step
3. Look for any failed steps and examine their error messages

### Debugging the ECS Tasks

To debug the ECS tasks:

1. Use the AWS ECS console to check the task status
2. Examine the task definition to ensure it's properly configured
3. Check the container logs for error messages

### Debugging the S3 Buckets

To debug S3 bucket issues:

1. Verify that the buckets exist and are properly configured
2. Check the bucket policies to ensure they allow the necessary access
3. Verify that the files are being uploaded to the correct location