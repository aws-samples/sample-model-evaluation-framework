# Model Evaluation Infrastructure - Business Requirements Document

## 1. Introduction

This document outlines the detailed business requirements for the Model Evaluation Infrastructure, a comprehensive AWS-based system designed to evaluate and compare the performance of various language models using different evaluation tools.

## 2. System Overview

The Model Evaluation Infrastructure is a flexible, tool-agnostic platform that enables users to evaluate prompt-response pairs from different LLM providers (such as OpenAI, Gemini, etc.) using various evaluation tools such as promptfoo, fmeval, and deepeval. The system is designed to be modular, allowing for easy addition of new LLM providers and evaluation tools.

## 3. Architecture

The system follows a modular architecture with two distinct phases:

### 3.1 Infrastructure Creation Flow (Deployment Time)

This phase occurs during the deployment of the infrastructure using AWS CDK:

1. **Tool Selection**:
   - User specifies the evaluation tool during deployment using context parameters
   - Example: `cdk deploy -c tool=promptfoo`

2. **LLM Provider Support**:
   - System includes decoders for supported LLM providers (OpenAI, Gemini, etc.)
   - Each decoder converts provider-specific formats to a common intermediate format

3. **Tool-Specific Infrastructure Creation**:
   - CDK loads tool-specific configurations from the Tools Registry
   - Creates necessary infrastructure components based on the tool's requirements
   - Configures the Step Functions workflow with tool-specific parameters
   - Deploys UI components if the tool supports it (e.g., promptfoo)

4. **Configuration Embedding**:
   - Tool-specific configurations are embedded into the infrastructure
   - Ensures that at runtime, all necessary configurations are already available

### 3.2 Request Flow (Runtime)

This phase occurs when evaluating prompt-response pairs:

1. **Input Processing**:
   - LLM-specific prompt-response pairs are uploaded to the input S3 bucket
   - User specifies the source LLM provider (OpenAI, Gemini, etc.)
   - EventBridge triggers the Step Functions workflow when new data arrives

2. **Format Decoding Phase**:
   - The system identifies the source LLM format based on user input
   - Applies the appropriate decoder to convert to a common intermediate format
   - Standardizes the data structure for consistent processing

3. **Transformation Phase**:
   - The Prompt Transformer processes the standardized pairs using tool-specific format requirements
   - Transforms data from the common intermediate format to the format expected by the selected evaluation tool
   - Outputs transformed prompt-response pairs to an intermediate S3 bucket

4. **Evaluation Execution**:
   - Model Evaluator runs the evaluation process using the pre-configured settings
   - Tool-specific evaluation logic is applied
   - Results are standardized for consistent processing

5. **Results Access**:
   - Results stored in output bucket
   - For tools with UI (like promptfoo), results can be viewed through the ALB

## 4. Component Details

### 4.1 Tools Registry

The Tools Registry is a centralized repository for all tool-specific configurations and components:

```
tools/
├── promptfoo/
│   ├── config/           # Tool-specific configuration files
│   ├── container/        # Docker setup for the tool
│   │   └── Dockerfile
│   └── format/           # Prompt format specifications
├── fmeval/
│   ├── config/
│   ├── container/
│   └── format/
└── deepeval/
    ├── config/
    ├── container/
    └── format/
```

Each tool directory contains:

1. **Configuration Files**: YAML files defining tool-specific settings
2. **Container Definition**: Dockerfile and associated scripts for containerization
3. **Format Specifications**: Scripts for transforming the common intermediate format into tool-specific formats

### 4.2 Workflow Orchestrator

The Workflow Orchestrator is implemented as an AWS Step Functions state machine that coordinates the evaluation process:

1. **Event Trigger**: Listens for S3 upload events via EventBridge
2. **Prompt Transformation**: Executes the Prompt Transformer ECS task
3. **Evaluation**: Executes the Model Evaluator ECS task
4. **Error Handling**: Manages failures and retries
5. **Result Notification**: Optionally notifies users of completion

### 4.3 Prompt Transformer

The Prompt Transformer is an ECS task that:

1. Reads LLM-specific prompt-response pairs from the input S3 bucket
2. Decodes the LLM-specific format to a common intermediate format
3. Transforms the intermediate format to the tool-specific format
4. Outputs transformed data to an intermediate S3 bucket
5. Signals completion to the Step Functions workflow

Note: For Docker deployment purposes, the Prompt Transformer contains both the LLM-specific decoders and the tool-specific transformers in a single component. This ensures that the container can be built and deployed independently without external dependencies.

### 4.4 Model Evaluator

The Model Evaluator is an ECS task that:

1. Reads transformed prompt-response pairs from the intermediate S3 bucket
2. Applies tool-specific evaluation logic
3. Outputs results to the output S3 bucket
4. For tools with UI capabilities, makes results available through the ALB

### 4.5 Supporting Infrastructure

1. **S3 Buckets**:
   - Raw Prompt-Response Pairs Bucket: Stores input data
   - Transformed Prompt-Response Pairs Bucket: Stores intermediate data
   - Comparison Output Bucket: Stores evaluation results
   - Eval Tool Registry Bucket: Stores tool configurations

2. **ECS Fargate Tasks**:
   - Prompt Transformer Task: Transforms input data
   - Tool-Specific Evaluation Task: Runs the evaluation

3. **Application Load Balancer**:
   - Conditionally deployed based on tool requirements
   - Provides access to UI components for tools that support it

4. **CloudWatch Logs**:
   - Captures logs from all components
   - Enables monitoring and troubleshooting

## 5. Data Flow

### 5.1 LLM-Specific Input Data Formats

The system supports multiple LLM-specific input formats:

#### OpenAI Format
```json
[
  {
    "mapping": {
      "message_id_1": {
        "message": {
          "author": {
            "role": "user"
          },
          "content": {
            "parts": ["User prompt text here"]
          }
        }
      },
      "message_id_2": {
        "message": {
          "author": {
            "role": "assistant"
          },
          "content": {
            "parts": ["Assistant response text here"]
          }
        }
      }
    }
  }
]
```

#### Gemini Format (Example)
```json
[
  {
    "contents": [
      {
        "role": "user",
        "parts": [{"text": "User prompt text here"}]
      },
      {
        "role": "model",
        "parts": [{"text": "Assistant response text here"}]
      }
    ]
  }
]
```

### 5.2 Common Intermediate Format

After decoding from LLM-specific formats, the data is stored in a standardized intermediate format:

```json
{
  "prompts": [
    {
      "prompt": "User prompt text here",
      "response": "Assistant response text here"
    }
  ]
}
```

This intermediate format serves as the bridge between LLM-specific formats and tool-specific formats, allowing for:
- Clear separation of concerns between decoding and transformation
- Easy addition of new LLM providers without affecting tool-specific transformations
- Easy addition of new evaluation tools without affecting LLM-specific decoders

### 5.3 Tool-Specific Formats

Each evaluation tool may require a specific format, which is handled by tool-specific transformation logic:

- **promptfoo**: Converts from intermediate format to promptfoo test cases format
- **fmeval**: Converts from intermediate format to fmeval dataset format
- **deepeval**: Converts from intermediate format to deepeval test format

While the architecture logically separates LLM-specific decoders from tool-specific transformers, the implementation combines them in the Prompt Transformer component for Docker deployment purposes. The tool-specific format directories still contain reference implementations of the transformers for documentation and development purposes.

### 5.4 Output Data Format

Evaluation results are stored in a standardized format, with tool-specific details included:

```json
{
  "status": "SUCCESS",
  "tool": "promptfoo",
  "timestamp": "2025-04-14T21:00:00Z",
  "metrics": {
    "accuracy": 0.85,
    "latency": 120,
    "cost": 0.02
  },
  "results": [
    {
      "prompt": "User prompt text here",
      "response": "Assistant response text here",
      "score": 0.85,
      "details": {}
    }
  ]
}
```

## 6. Security Considerations

1. **Data Protection**:
   - All S3 buckets use server-side encryption
   - Data in transit is encrypted using TLS

2. **Access Control**:
   - IAM roles follow the principle of least privilege
   - ECS tasks use task-specific roles

3. **Secrets Management**:
   - Model API keys are stored in AWS Secrets Manager
   - No credentials are stored in code or configuration files

4. **Container Security**:
   - All containers run as non-root users
   - Container images are regularly scanned for vulnerabilities

## 7. Monitoring and Logging

1. **CloudWatch Logs**:
   - All components log to CloudWatch
   - Log groups are organized by component

2. **Metrics**:
   - Custom metrics for evaluation performance
   - Dashboard for monitoring system health

3. **Alerts**:
   - Alerts for failed evaluations
   - Alerts for system errors

## 8. Deployment and Operations

### 8.1 Deployment Process

1. Clone the repository
2. Install dependencies: `npm install`
3. Bootstrap CDK (if not already done): `cdk bootstrap`
4. Deploy with tool choice: `cdk deploy -c tool=promptfoo`

### 8.2 Operational Procedures

1. **Uploading Prompt-Response Pairs**:
   - Upload LLM-specific JSON files to the raw pairs S3 bucket
   - Include metadata specifying the source LLM (e.g., OpenAI, Gemini)
   - The system automatically triggers the evaluation workflow

2. **Accessing Results**:
   - Results are available in the comparison output bucket
   - For tools with UI, access through the ALB URL

3. **Monitoring**:
   - Monitor CloudWatch logs for errors
   - Check CloudWatch dashboards for system health

4. **Troubleshooting**:
   - Check Step Functions execution history for failures
   - Examine CloudWatch logs for specific components

## 9. Future Enhancements

1. **Additional Evaluation Tools**:
   - Support for more evaluation frameworks
   - Custom evaluation metrics

2. **Advanced Analytics**:
   - Trend analysis across multiple evaluations
   - Comparative analysis between models

3. **Integration with CI/CD**:
   - Automated evaluation as part of CI/CD pipelines
   - Regression testing for model performance

4. **Multi-Model Comparison**:
   - Side-by-side comparison of multiple models
   - Automated ranking based on performance metrics

## 10. Conclusion

The Model Evaluation Infrastructure provides a flexible, scalable platform for evaluating language model performance using various evaluation tools. Its modular architecture allows for easy extension and customization, while its AWS-based implementation ensures reliability and scalability.