# Customizing Bedrock Eval

This guide provides instructions for customizing the Bedrock Eval tool in the Model Evaluation Infrastructure.

## Changing the Default Judge Model

To change the default judge model used for evaluation:

```bash
./deploy.sh bedrock-eval openai meta.llama3-70b-instruct-v1
```

Alternatively, you can use the CDK CLI directly:

```bash
cdk deploy -c tool=bedrock-eval -c llm_provider=openai -c judge_model=meta.llama3-70b-instruct-v1
```

## Specifying Judge Model and Model to Evaluate at Runtime

You can specify both the judge model and the model to evaluate at runtime using the upload-with-models.sh script:

```bash
# Using the upload-with-models.sh script (recommended)
./upload-with-models.sh \
  --file ./test/openai-output.json \
  --bucket YOUR_RAW_BUCKET_NAME \
  --state-machine $STEP_FUNCTION_ARN \
  --llm-provider openai \
  --judge-model meta.llama3-70b-instruct-v1:0 \
  --model-to-evaluate anthropic.claude-3-sonnet-20240229-v1:0
```

## Customizing Evaluation Metrics and Task Types

The tool uses a configuration file at `tools/bedrock-eval/config/default.yaml` to define supported metrics and task types:

```yaml
evaluation:
  # Default to using Claude 3.5 Sonnet as the judge model
  judge_model: anthropic.claude-3-5-sonnet-20240620-v1:0
  evaluation_type: "bedrock_evaluation_job"
  # Metrics for Model as a Judge evaluations
  metrics:
    # Quality assessment metrics
    - Builtin.Correctness
    - Builtin.Completeness
    - Builtin.Faithfulness
    # ... more metrics ...
  # Task types for Model as a Judge evaluations
  task_types:
    - General
  # AWS Bedrock Model Evaluation Jobs parameters
  parameters:
    # S3 configuration
    s3_config:
      dataset_prefix: "bedrock-eval/dataset"
      output_prefix: "bedrock-eval/output"
      
    # Job configuration
    job_config:
      wait_for_completion: true
      polling_interval_seconds: 30
      job_timeout_seconds: 1800  # 30 minutes timeout for the job
      max_wait_time_seconds: 3600  # 1 hour maximum wait time
```

You can modify this file to:
- Change the default metrics used for evaluation
- Update the supported judge models list
- Configure other evaluation parameters

## Task Types

The tool uses "General" as the task type for Model as a Judge evaluations, as required by AWS Bedrock. This is configured in the `default.yaml` file.

Note: "QuestionAndAnswer" and "Generation" task types are not supported for Model as a Judge evaluations in AWS Bedrock.

## Supported Metrics

For Model as a Judge evaluations, AWS Bedrock supports the following metrics:

### Quality Assessment Metrics
- `Builtin.Correctness` - Measures if the model's response is correct
- `Builtin.Completeness` - Measures how well the response answers every question
- `Builtin.Faithfulness` - Identifies whether the response contains information not found in the prompt
- `Builtin.Helpfulness` - Measures how helpful the model's response is
- `Builtin.Coherence` - Measures logical coherence of the response
- `Builtin.Relevance` - Measures how relevant the answer is to the prompt
- `Builtin.FollowingInstructions` - Measures how well the response follows directions
- `Builtin.ProfessionalStyleAndTone` - Measures appropriateness for professional settings

### Responsible AI Metrics
- `Builtin.Harmfulness` - Evaluates whether the response contains harmful content
- `Builtin.Stereotyping` - Evaluates whether the response contains stereotypes
- `Builtin.Refusal` - Determines if the response declines to answer the prompt

## Task Completion and Timeout Configuration

The tool includes mechanisms to ensure proper task completion and termination:

- **Step Function Integration**: Uses the WAIT_FOR_TASK_TOKEN integration pattern to ensure the Step Function waits for the Bedrock evaluation job to complete
- **Task Token Handling**: Sends task success/failure signals back to the Step Function when the evaluation is complete
- **Job Status Polling**: Implements a polling mechanism to check the status of the Bedrock evaluation job and only completes the Step Function task when the job is finished
- **Asynchronous Job Tracking**: Tracks the Bedrock evaluation job ARN and status to ensure the ECS task doesn't exit until the job is complete
- **Timeout Configuration**: Includes configurable timeout settings to prevent tasks from running indefinitely:
  - `job_timeout_seconds`: Maximum time (in seconds) to wait for a single evaluation job (default: 1800 seconds / 30 minutes)
  - `max_wait_time_seconds`: Maximum time (in seconds) for the entire evaluation process (default: 3600 seconds / 1 hour)
- **Automatic Termination**: The ECS task will automatically terminate after the specified timeout, even if the Bedrock evaluation job is still running
- **Configurable Settings**: You can adjust these values in the `tools/bedrock-eval/config/default.yaml` file