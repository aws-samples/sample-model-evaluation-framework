import yaml
import boto3
import os
import json
from datetime import datetime

def extract_prompts_from_json(prompts_file_path):
    """
    Extracts the list of prompts from a JSON file.

    :param prompts_file_path: The file path to the JSON file containing prompts.
    :return: A list of prompts.
    """
    prompts = []
    if os.path.exists(prompts_file_path):
        with open(prompts_file_path, 'r', encoding='utf-8') as json_file:
            prompts_data = json.load(json_file)
            # Extract only the "prompt" values from the JSON file
            prompts = [item["prompt"] for item in prompts_data.get("prompts", [])]
    else:
        print(f"Prompts file not found: {prompts_file_path}")
    return prompts

def create_default_promptfoo_yaml(api_base_url, app_base_url, provider_id, judge_provider_id, aws_bedrock_region, output_file_path, prompts):
    """
    Creates the default-promptfoo.yaml file with the provided values and includes the extracted prompts.

    :param api_base_url: The API base URL to replace <REPLACE-API_BASE_URL-LOAD_BALANCER>.
    :param app_base_url: The App base URL to replace <REPLACE-APP_BASE_URL-LOAD_BALANCER>.
    :param provider_id: The provider ID to replace <REPLACE-PROVIDER-ID>.
    :param judge_provider_id: The judge provider ID to replace <REPLACE-JUDGE-PROVIDER-ID>.
    :param aws_bedrock_region: The AWS Bedrock region to replace <REPLACE-AWS-BEDROCK-REGION>.
    :param output_file_path: The file path where the YAML file will be saved.
    :param prompts: A list of prompts to include in the YAML file.
    """
    # Base YAML structure
    data = {
        "description": "My eval April 2 2025",
        "sharing": {
            "apiBaseUrl": api_base_url,
            "appBaseUrl": app_base_url
        },
        "providers": [
            {
                "id": provider_id,
                "config": {
                    "region": aws_bedrock_region
                },
                "label": "Target Model:" + provider_id 
            },
            {
                "id": "file://provider.py",
                "label": "Ground Truth Model - Custom Python Provider",
            }
        ],
        "defaultTest": {
            "options": {
                "provider": judge_provider_id
            },
            "rubricPrompt": yaml.dump([
                {
                    "role": "system",
                    "content": "Evaluate the following output based on these criteria:\n1. Clarity of explanation\n2. Accuracy of information\n3. Relevance to the topic\n\nProvide a score out of 10 for each criterion and an overall assessment."
                },
                {
                    "role": "user",
                    "content": "Output to evaluate: {{output}}\n\nRubric: {{rubric}}"
                }
            ], default_flow_style=False).strip(),
        },
        "tests": []  # Initialize an empty list for tests
    }

    # Dynamically generate tests based on prompts
    for prompt in prompts:
        test = {
            "description": prompt,  # Use the prompt itself as the description
            "vars": {
                "prompt": [prompt]
            },
            "assert": [
                {
                    "type": "select-best",
                    "value": "Rate the answer to the question"
                }
            ]
        }
        data["tests"].append(test)  # Add the test to the tests list

    # Write the YAML file
    with open(output_file_path, 'w', encoding='utf-8') as yaml_file:
        yaml.dump(data, yaml_file, default_flow_style=False, sort_keys=False)
    print(f"YAML file created at {output_file_path}")
    return output_file_path

def download_file_from_s3(bucket_name, s3_key, local_file_path):
    """
    Downloads a file from an S3 bucket.

    :param bucket_name: The name of the S3 bucket.
    :param s3_key: The key (path) of the file in the S3 bucket.
    :param local_file_path: The local file path where the file will be saved.
    """
    s3 = boto3.client('s3')
    try:
        print(bucket_name, s3_key, local_file_path)
        s3.download_file(bucket_name, s3_key, local_file_path)
        print(f"File downloaded from S3: s3://{bucket_name}/{s3_key} to {local_file_path}")
        return True
    except Exception as e:
        print(f"Error downloading file from S3: {e}")
        return False

def upload_file_to_s3(local_file_path, bucket_name, s3_key):
    """
    Uploads a file to an S3 bucket.

    :param local_file_path: The local file path of the file to upload.
    :param bucket_name: The name of the S3 bucket.
    :param s3_key: The key (path) where the file will be stored in the S3 bucket.
    """
    s3 = boto3.client('s3')
    try:
        s3.upload_file(local_file_path, bucket_name, s3_key)
        print(f"File uploaded to S3: {local_file_path} -> s3://{bucket_name}/{s3_key}")
        return True
    except Exception as e:
        print(f"Error uploading file to S3: {e}")
        return False

def get_ssm_parameter(parameter_name):
    """
    Fetches a parameter value from AWS SSM Parameter Store.

    :param parameter_name: The name of the parameter to fetch.
    :return: The parameter value or None if an error occurs.
    """
    ssm = boto3.client('ssm')
    try:
        response = ssm.get_parameter(Name=parameter_name)
        return response['Parameter']['Value']
    except Exception as e:
        print(f"Error fetching SSM parameter {parameter_name}: {e}")
        return None

def lambda_handler(event, context):
    """
    AWS Lambda handler function.
    
    :param event: The event dict containing input parameters
    :param context: Lambda context object
    :return: Response dict with status and details
    """
    try:
        print("Received event: " + json.dumps(event, indent=2))

        # Extract parameters from the event
        api_base_url = "http://" + event.get('apiBaseUrl', "")  # Use the ALB DNS name as the API base URL
        app_base_url = "http://" + event.get('apiBaseUrl', "")
        provider_id = "bedrock:" + event.get('modelToEvaluate', "bedrock:us.anthropic.claude-3-5-sonnet-20241022-v2:0")
        judge_provider_id = "bedrock:" +event.get('modelJudge', "bedrock:us.anthropic.claude-3-5-sonnet-20241022-v2:0")
        aws_bedrock_region = event.get('aws_bedrock_region', "us-east-1")
        
        # S3 parameters
        source_bucket = event.get('sourceBucket')
        source_key = event.get('sourceKey')
        destination_bucket = event.get('destinationBucket')

        timestamp = datetime.now().strftime('%Y%m%d%H%M%S')  # Format: YYYYMMDDHHMMSS
        destination_key = f"{event.get('destinationKey')}-{timestamp}.yaml"

        # Set up temporary file paths in Lambda's /tmp directory with secure random names
        import tempfile
        import uuid
        
        tmp_dir = tempfile.gettempdir()
        random_suffix = str(uuid.uuid4())
        prompts_file_path = os.path.join(tmp_dir, f"prompts_{random_suffix}_{os.path.basename(source_key)}")
        output_file_path = os.path.join(tmp_dir, f"default-promptfoo-created_{random_suffix}.yaml")
        
        # Download the prompts file from S3
        if not download_file_from_s3(source_bucket, source_key, prompts_file_path):
            return {
                'statusCode': 500,
                'body': json.dumps({'error': f'Failed to download prompts file from S3: s3://{source_bucket}/{source_key}'})
            }
        
        # Extract prompts from the JSON file
        prompts = extract_prompts_from_json(prompts_file_path)
        if not prompts:
            return {
                'statusCode': 400,
                'body': json.dumps({'error': 'No prompts found in the input file'})
            }
        
        # Create the YAML file
        yaml_path = create_default_promptfoo_yaml(
            api_base_url, 
            app_base_url, 
            provider_id, 
            judge_provider_id, 
            aws_bedrock_region, 
            output_file_path, 
            prompts
        )
        
        # Upload the YAML file to S3
        if destination_bucket:
            if not upload_file_to_s3(output_file_path, destination_bucket, destination_key):
                return {
                    'statusCode': 500,
                    'body': json.dumps({'error': f'Failed to upload YAML file to S3: s3://{destination_bucket}/{destination_key}'})
                }
            
            # Clean up temporary files
            try:
                if os.path.exists(prompts_file_path):
                    os.remove(prompts_file_path)
                if os.path.exists(output_file_path):
                    os.remove(output_file_path)
            except Exception as cleanup_error:
                print(f"Warning: Failed to clean up temporary files: {cleanup_error}")
            
            return {
            'statusCode': 200,
            'body': {
                'message': 'Successfully created and uploaded promptfoo YAML file',
                'source': f's3://{source_bucket}/{source_key}',
                'destination': f's3://{destination_bucket}/{destination_key}',
                'destination_key': destination_key
                }
        }
        else:
            # If no destination bucket is provided, return the YAML content
            with open(output_file_path, 'r', encoding='utf-8') as file:
                yaml_content = file.read()
            
            # Clean up temporary files
            try:
                if os.path.exists(prompts_file_path):
                    os.remove(prompts_file_path)
                if os.path.exists(output_file_path):
                    os.remove(output_file_path)
            except Exception as cleanup_error:
                print(f"Warning: Failed to clean up temporary files: {cleanup_error}")
            
            return {
            'statusCode': 200,
            'body': {
                'message': 'Successfully created and uploaded promptfoo YAML file',
                'source': f's3://{source_bucket}/{source_key}',
                'destination': f's3://{destination_bucket}/{destination_key}',
                'destination_key': destination_key
            }
        }
            
    except Exception as e:
        return {
            'statusCode': 500,
            'body': json.dumps({'error': str(e)})
        }

# if __name__ == "__main__":
#     # Simulate an event object
#     event = {
#         "sourceBucket": "modelevalstack-promptfoo--transformedpromptrespons-vrvkqvdfoe6s",
#         "sourceKey": "transformed/1749520710-openai-output-small.json",
#         "destinationBucket": "modelevalstack-promptfoo--comparisonoutput6e4eda74-zo2osucotzbv",
#         "destinationKey": "promptfoo/default-promptfoo.yaml",
#         "modelToEvaluate": "bedrock:amazon.nova-pro-v1:0",
#         "modelJudge": "bedrock:us.anthropic.claude-3-5-sonnet-20241022-v2:0",
#         "aws_bedrock_region": "us-east-1"
#     }

#     # Simulate a context object (can be empty for local testing)
#     class Context:
#         def __init__(self):
#             self.function_name = "test-function"
#             self.memory_limit_in_mb = 128
#             self.invoked_function_arn = "arn:aws:lambda:us-east-1:123456789012:function:test-function"
#             self.aws_request_id = "test-request-id"

#     context = Context()

#     # Call the lambda_handler function
#     response = lambda_handler(event, context)

#     # Print the response
#     print("Lambda Response:")
#     print(response)
