#!/bin/bash
set -e

# Default values
TOOL_CHOICE="promptfoo"
LLM_PROVIDER="openai"
JUDGE_MODEL="anthropic.claude-3-5-sonnet-20240620-v1:0"
MODEL_TO_EVALUATE="anthropic.claude-3-sonnet-20240229-v1:0"

# Check if parameters were provided
if [ $# -ge 1 ]; then
    TOOL_CHOICE=$1
fi

if [ $# -ge 2 ]; then
    LLM_PROVIDER=$2
fi

if [ $# -ge 3 ]; then
    JUDGE_MODEL=$3
fi

if [ $# -ge 4 ]; then
    MODEL_TO_EVALUATE=$4
fi

echo "Deploying Model Evaluation Infrastructure with tool: $TOOL_CHOICE, LLM provider: $LLM_PROVIDER"
if [ "$TOOL_CHOICE" = "bedrock-eval" ]; then
    echo "Using judge model: $JUDGE_MODEL"
    echo "Using model to evaluate: $MODEL_TO_EVALUATE"
fi

# Ensure the TypeScript code is built with clean build
echo "Building TypeScript code with clean build..."
# Clean the dist directory more thoroughly
rm -rf dist
rm -rf dist-new
# Then build
npm run build

# Clear CDK context to force rebuilding of assets
echo "Clearing CDK context to force rebuilding of Docker images..."
rm -f cdk.context.json

# Deploy the CDK stack with the specified tool, LLM provider, and judge model
echo "Deploying CDK stack with --no-cache option to force Docker rebuilds..."
if [ "$TOOL_CHOICE" = "bedrock-eval" ]; then
    cdk deploy --all --require-approval never --no-cache -c tool="$TOOL_CHOICE" -c llm_provider="$LLM_PROVIDER" -c judge_model="$JUDGE_MODEL" -c model_to_evaluate="$MODEL_TO_EVALUATE"
else
    cdk deploy --all --require-approval never --no-cache -c tool="$TOOL_CHOICE" -c llm_provider="$LLM_PROVIDER"
fi

echo "Deployment completed successfully!"

# Construct the stack name with parameters (same as in app.ts)
# Convert to lowercase using tr command for better shell compatibility
TOOL_CHOICE_LOWER=$(echo "$TOOL_CHOICE" | tr '[:upper:]' '[:lower:]')
LLM_PROVIDER_LOWER=$(echo "$LLM_PROVIDER" | tr '[:upper:]' '[:lower:]')
STACK_NAME="modelevalstack-${TOOL_CHOICE_LOWER}-${LLM_PROVIDER_LOWER}"

# Extract and display the Step Function ARN and Raw Bucket Name
echo ""
echo "Step Function ARN (for use with upload-with-models.sh):"
echo "Using stack name: $STACK_NAME"
echo "Note: The Step Function ARN will include the tool name ($TOOL_CHOICE)"
STEP_FUNCTION_ARN=$(aws cloudformation describe-stacks --stack-name "$STACK_NAME" --query "Stacks[0].Outputs[?OutputKey=='ModelEvalWorkflowArn'].OutputValue" --output text)
RAW_BUCKET_NAME=$(aws cloudformation describe-stacks --stack-name "$STACK_NAME" --query "Stacks[0].Outputs[?OutputKey=='RawPromptResponsePairsBucket'].OutputValue" --output text)
echo "$STEP_FUNCTION_ARN"
echo ""
echo "You can now upload prompt-response pairs using the upload-with-models.sh script:"

# Select the appropriate input file based on the LLM provider
if [ "$LLM_PROVIDER" = "gemini" ]; then
    INPUT_FILE="./test/gemini-output-large.json"
else
    INPUT_FILE="./test/openai-output-large.json"
fi

# Create the command with the appropriate input file
if [ "$TOOL_CHOICE" = "bedrock-eval" ]; then
    echo "./upload-with-models.sh --file $INPUT_FILE --bucket $RAW_BUCKET_NAME --state-machine $STEP_FUNCTION_ARN --llm-provider $LLM_PROVIDER --judge-model \"$JUDGE_MODEL\" --model-to-evaluate \"$MODEL_TO_EVALUATE\""
else
    echo "./upload-with-models.sh --file $INPUT_FILE --bucket $RAW_BUCKET_NAME --state-machine $STEP_FUNCTION_ARN --llm-provider $LLM_PROVIDER"
fi

if [ "$TOOL_CHOICE" = "bedrock-eval" ]; then
    echo ""
    echo "NOTE: You deployed bedrock-eval with:"
    echo "- Judge model: $JUDGE_MODEL"
    echo "- Model to evaluate: $MODEL_TO_EVALUATE"
    echo ""
    echo "Supported judge models include:"
    echo "- anthropic.claude-3-5-sonnet-20240620-v1:0 (default)"
    echo "- anthropic.claude-3-opus-20240229-v1:0"
    echo "- anthropic.claude-3-haiku-20240307-v1:0"
    echo "- meta.llama3-70b-instruct-v1:0"
    echo "- amazon.titan-text-express-v1:0"
    echo ""
    echo "To use different models, redeploy with:"
    echo "./deploy.sh bedrock-eval $LLM_PROVIDER <judge-model-id> <model-to-evaluate-id>"
fi