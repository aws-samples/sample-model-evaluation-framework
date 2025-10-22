#!/bin/bash

# Pull the file from S3
echo "Downloading promptfoo.yaml file from S3..."
aws s3 cp "s3://${OUTPUT_BUCKET}/${PROMPTFOO_FILE_KEY}" ./promptfoo.yaml

echo "Downloading Transformed Output from S3..."
aws s3 cp "${S3_TRANSFORMED_PROMPT_RESPONSE}" ./transformed_output.json
export TRANSFORMED_OUTPUT_FILE="transformed_output.json"

# Run the required commands
echo "Running commands..."
echo "Running promptfoo eval -c promptfoo.yaml"
promptfoo eval -c promptfoo.yaml

echo "Running promptfoo share -y"
promptfoo share -y
