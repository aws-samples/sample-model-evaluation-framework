# Model Evaluation Infrastructure

## Overview

This project provides a standardized, scalable infrastructure for evaluating and comparing language model performance using different evaluation frameworks. The Model Evaluation Infrastructure enables organizations to:

- **Benchmark multiple LLMs** using consistent evaluation criteria
- **Compare model outputs** across different providers (OpenAI, Gemini, Gemini etc.)
- **Leverage multiple evaluation tools** (promptfoo, bedrock-eval, etc.) without vendor lock-in
- **Scale evaluations** using AWS cloud infrastructure
- **Maintain evaluation history** for performance tracking over time

This TypeScript implementation uses AWS CDK to deploy a flexible, tool-agnostic platform with the necessary infrastructure components.

Currently, the project supports:
- Evaluation tools: **promptfoo**, **bedrock-eval** (with plans to add deepeval)
- LLM providers: **OpenAI**, **Gemini**, **Bedrock** (with extensible architecture for adding more)

For detailed business requirements and architecture information, please refer to the [BRD.md](./BRD.md) file.

## Documentation

- [Business Requirements Document](./BRD.md) - Detailed business requirements and architecture information
- [Architecture Diagrams](./diagrams/) - Visual representations of the system architecture
- [Adding New Evaluation Tools](./ADDING_NEW_TOOLS.md) - Guide for adding new evaluation tools
- [Adding New LLM Providers](./ADDING_NEW_LLM_PROVIDERS.md) - Guide for adding new LLM providers
- [Troubleshooting Guide](./TROUBLESHOOTING.md) - Solutions for common issues

## Prerequisites

- Node.js (v14.x or later)
- npm (v7.x or later)
- AWS CLI configured with appropriate credentials
- AWS CDK v2 installed globally (`npm install -g aws-cdk`)
- Docker (for building container images)

## Project Structure

```
modeleval/
├── bin/                  # CDK app entry point
├── stacks/               # Infrastructure definitions
├── tools/                # Evaluation tool implementations
│   ├── promptfoo/        # Promptfoo integration
│   └── bedrock-eval/     # AWS Bedrock evaluation
├── prompt-transformer/   # LLM format transformation
├── test/                 # Sample data files
├── diagrams/             # Architecture diagrams
├── deploy.sh             # Main deployment script
└── *.sh                  # Utility scripts
```

For detailed project structure, see the [Business Requirements Document](./BRD.md).

## Architecture

This project uses AWS CDK to deploy a scalable evaluation infrastructure with:
- **Single CloudFormation Stack** with modular constructs for simplified deployment
- **Two-stage data transformation** for LLM format compatibility
- **Tool-agnostic design** supporting multiple evaluation frameworks

For detailed architecture information, see the [Business Requirements Document](./BRD.md).

## Quick Start

### Setup

Clone the repository and install dependencies:
   ```bash
   git clone <repository-url>
   cd modeleval
   npm install
   npx cdk bootstrap
   ```

### Deployment

**Note:** This deployment will create an ALB with public access. Please refer to the disclaimer for more information.

Deploy with promptfoo:
```bash
# Using OpenAI
./deploy.sh promptfoo openai

# Using Gemini
./deploy.sh promptfoo gemini
```

Deploy with bedrock-eval:
```bash
# Using OpenAI
./deploy.sh bedrock-eval openai

# Using Gemini
./deploy.sh bedrock-eval gemini
```

### Running Evaluations

1. Upload and evaluate prompt-response pairs:
   ```bash
   # Using OpenAI
   ./upload-with-models.sh \
     --file ./test/openai-output-large.json \
     --bucket YOUR_RAW_BUCKET_NAME \
     --state-machine $STEP_FUNCTION_ARN \
     --llm-provider openai
   
   # Using Gemini
   ./upload-with-models.sh \
     --file ./test/gemini-output-large.json \
     --bucket YOUR_RAW_BUCKET_NAME \
     --state-machine $STEP_FUNCTION_ARN \
     --llm-provider gemini
   ```

2. For bedrock-eval with specific models:
   ```bash
   # Using OpenAI
   ./upload-with-models.sh \
     --file ./test/openai-output-large.json \
     --bucket YOUR_RAW_BUCKET_NAME \
     --state-machine $STEP_FUNCTION_ARN \
     --llm-provider openai \
     --judge-model anthropic.claude-3-5-sonnet-20240620-v1:0 \
     --model-to-evaluate anthropic.claude-3-sonnet-20240229-v1:0
   
   # Using Gemini
   ./upload-with-models.sh \
     --file ./test/gemini-output-large.json \
     --bucket YOUR_RAW_BUCKET_NAME \
     --state-machine $STEP_FUNCTION_ARN \
     --llm-provider gemini \
     --judge-model anthropic.claude-3-5-sonnet-20240620-v1:0 \
     --model-to-evaluate anthropic.claude-3-sonnet-20240229-v1:0
   ```

## How It Works

1. **Upload** your prompt-response data files
2. **Run** evaluation using your chosen tool and LLM provider
3. **Access** results through S3 buckets or tool UIs

## Accessing Results

- Results are stored in the comparison output S3 bucket
- For promptfoo, you can also access the UI through the ALB URL provided in the deployment output
- For bedrock-eval, results are available AWS Bedrock Console

## ⚠️ Disclaimer

**This is a code sample for demonstration and educational purposes.** For actual production usage, please exercise due diligence including but not limited to:
- Security review and hardening
- Performance testing and optimization
- Compliance with your organization's policies
- Thorough testing in your specific environment
- Code review and validation