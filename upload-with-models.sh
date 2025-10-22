#!/bin/bash
set -e

# Default values
FILE_PATH=""
LLM_PROVIDER="openai"
JUDGE_MODEL="anthropic.claude-3-5-sonnet-20240620-v1:0"
MODEL_TO_EVALUATE="anthropic.claude-3-sonnet-20240229-v1:0"
S3_BUCKET=""
STATE_MACHINE_ARN=""

# Parse command line arguments
while [[ $# -gt 0 ]]; do
  key="$1"
  case $key in
    --file|-f)
      FILE_PATH="$2"
      shift
      shift
      ;;
    --bucket|-b)
      S3_BUCKET="$2"
      shift
      shift
      ;;
    --state-machine|-s)
      STATE_MACHINE_ARN="$2"
      shift
      shift
      ;;
    --llm-provider|-l)
      LLM_PROVIDER="$2"
      shift
      shift
      ;;
    --judge-model|-j)
      JUDGE_MODEL="$2"
      shift
      shift
      ;;
    --model-to-evaluate|-m)
      MODEL_TO_EVALUATE="$2"
      shift
      shift
      ;;
    --help|-h)
      echo "Usage: $0 [options]"
      echo "Options:"
      echo "  --file, -f FILE_PATH          Path to the file to upload (required)"
      echo "  --bucket, -b S3_BUCKET        S3 bucket name (required)"
      echo "  --state-machine, -s ARN       Step Function state machine ARN (required)"
      echo "  --llm-provider, -l PROVIDER   LLM provider (default: openai)"
      echo "  --judge-model, -j MODEL       Judge model ID (default: anthropic.claude-3-5-sonnet-20240620-v1:0)"
      echo "  --model-to-evaluate, -m MODEL Model to evaluate ID (default: anthropic.claude-3-sonnet-20240229-v1:0)"
      echo "  --help, -h                    Show this help message"
      exit 0
      ;;
    *)
      echo "Unknown option: $1"
      exit 1
      ;;
  esac
done

# Check required parameters
if [ -z "$FILE_PATH" ]; then
  echo "Error: File path is required"
  echo "Use --help for usage information"
  exit 1
fi

if [ -z "$S3_BUCKET" ]; then
  echo "Error: S3 bucket name is required"
  echo "Use --help for usage information"
  exit 1
fi

if [ -z "$STATE_MACHINE_ARN" ]; then
  echo "Error: Step Function state machine ARN is required"
  echo "Use --help for usage information"
  exit 1
fi

# Check if file exists
if [ ! -f "$FILE_PATH" ]; then
  echo "Error: File not found: $FILE_PATH"
  exit 1
fi

# Get filename
FILENAME=$(basename "$FILE_PATH")
TIMESTAMP=$(date +%s)
S3_KEY="uploads/${TIMESTAMP}-${FILENAME}"

echo "Uploading file to S3 with the following parameters:"
echo "  File: $FILE_PATH"
echo "  S3 Bucket: $S3_BUCKET"
echo "  S3 Key: $S3_KEY"
echo "  LLM Provider: $LLM_PROVIDER"
echo "  Judge Model: $JUDGE_MODEL"
echo "  Model to Evaluate: $MODEL_TO_EVALUATE"

# Check if we're using bedrock-eval and add a warning about execution time
if [[ "$STATE_MACHINE_ARN" == *"bedrock-eval"* ]]; then
  echo ""
  echo "⚠️  IMPORTANT: Bedrock Eval jobs may take up to 90 minutes to complete."
  echo "   The Step Function will continue running until the evaluation is complete."
  echo "   You can check the status in the AWS Step Functions console."
  echo ""
fi

# Upload file to S3 (optionally with metadata for record-keeping)
aws s3 cp "$FILE_PATH" "s3://$S3_BUCKET/$S3_KEY" \
  --metadata "{\"llm-provider\":\"$LLM_PROVIDER\",\"judge-model\":\"$JUDGE_MODEL\",\"model-to-evaluate\":\"$MODEL_TO_EVALUATE\"}"

echo "File uploaded successfully!"

# Construct the JSON input string for the Step Function
INPUT_JSON=$(printf '{"detail":{"object":{"key":"%s"},"bucket":{"name":"%s"}},"llmProvider":"%s","judge_model":"%s","model_to_evaluate":"%s"}' \
  "$S3_KEY" "$S3_BUCKET" "$LLM_PROVIDER" "$JUDGE_MODEL" "$MODEL_TO_EVALUATE")

echo "Starting Step Function execution..."
echo "Input passed to Step Function: $INPUT_JSON"

# Start the execution
EXECUTION_ARN=$(aws stepfunctions start-execution \
  --state-machine-arn "$STATE_MACHINE_ARN" \
  --input "$INPUT_JSON" \
  --output json | jq -r '.executionArn')

echo "Step Function execution started successfully!"
echo "Execution ARN: $EXECUTION_ARN"
echo "You can check the status in the AWS Step Functions console."