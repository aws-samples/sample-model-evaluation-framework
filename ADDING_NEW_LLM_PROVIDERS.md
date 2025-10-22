# Adding New LLM Providers to ModelEvalInfra

This guide provides high-level instructions for adding new LLM providers to the Model Evaluation Infrastructure. The infrastructure is designed with a modular architecture that allows for easy integration of additional LLM providers.

## Table of Contents

1. [Overview](#overview)
2. [LLM Provider Integration Architecture](#llm-provider-integration-architecture)
3. [Step-by-Step Guide](#step-by-step-guide)
4. [Testing Your Integration](#testing-your-integration)
5. [Troubleshooting](#troubleshooting)

## Overview

The Model Evaluation Infrastructure supports multiple LLM providers through a decoder system that converts provider-specific formats to a common intermediate format. This allows the evaluation tools to work with any LLM provider without needing to understand their specific formats.

Currently, the project supports:
- OpenAI
- Gemini

## LLM Provider Integration Architecture

The LLM provider integration is handled in the prompt-transformer component, which is responsible for:

1. Decoding LLM-specific formats to a common intermediate format
2. Transforming the intermediate format to tool-specific formats

The key file for LLM provider integration is `prompt-transformer/app.ts`, which contains the decoder functions for each supported LLM provider.

## Step-by-Step Guide

### Step 1: Understand the LLM Provider's Format

Before implementing a decoder, you need to understand the format of the LLM provider's output. This typically includes:
- How prompts and responses are structured
- What metadata is included
- How conversations or multi-turn interactions are represented

### Step 2: Create a Decoder Function

Add a new decoder function in `prompt-transformer/app.ts` that converts from the LLM-specific format to the common intermediate format:

1. Create a function that takes the LLM-specific data as input and returns the intermediate format
2. Extract prompt-response pairs from the LLM-specific format
3. Map the extracted data to the intermediate format structure

### Step 3: Register the Decoder

Update the switch statement in `prompt-transformer/app.ts` to include your new LLM provider:

1. Add a new case for your LLM provider
2. Call your decoder function for that case
3. Ensure the default case handles unknown providers gracefully

### Step 4: Update Documentation

1. Document the new LLM provider format in the BRD.md file
2. Update the README.md to include the new LLM provider in the list of supported providers

### Step 5: Add Sample Data

1. Add sample data files for your LLM provider in the test directory
2. Ensure the sample data covers various scenarios (single-turn, multi-turn, etc.)

## Testing Your Integration

To test your new LLM provider integration:

1. Prepare a sample file in the LLM-specific format
2. Deploy the infrastructure with your preferred evaluation tool
3. Use the upload-with-models.sh script to test the integration:
   ```bash
   ./upload-with-models.sh \
     --file ./test/your-llm-output.json \
     --bucket YOUR_RAW_BUCKET_NAME \
     --state-machine $STEP_FUNCTION_ARN \
     --llm-provider your-llm-provider
   ```
4. Check the CloudWatch logs for any errors during the format decoding phase
5. Verify that the evaluation results are correct

## Troubleshooting

### Common Issues

1. **Format Parsing Errors**:
   - Check that your decoder correctly handles all aspects of the LLM provider's format
   - Verify that the JSON structure matches what your decoder expects
   - Add logging to debug the parsing process

2. **Missing or Incorrect Data**:
   - Ensure all required fields are extracted from the LLM-specific format
   - Verify that prompts and responses are correctly paired
   - Check that multi-turn conversations are handled properly

3. **Integration with Evaluation Tools**:
   - Confirm that the intermediate format produced by your decoder is compatible with all evaluation tools
   - Test with different evaluation tools to ensure compatibility

For more detailed troubleshooting, check the CloudWatch logs for the prompt-transformer ECS task.