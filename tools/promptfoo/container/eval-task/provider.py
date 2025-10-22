# Learn more about building a Python provider: https://promptfoo.dev/docs/providers/python/
import json
import os

def load_prompt_responses():
    """
    Load the parsed prompt-response pairs from a JSON file.
    The file name is read from the TRANSFORMED_OUTPUT_FILE environment variable.
    """
    # Get the file name from the environment variable or use a default
    file_name = os.getenv('TRANSFORMED_OUTPUT_FILE', 'transformed_output.json')  # Default if not set

    # Construct the full path to the file
    json_path = os.path.join(os.path.dirname(__file__), file_name)
    
    try:
        with open(json_path, 'r', encoding='utf-8') as file:
            data = json.load(file)
            # Create a dictionary for faster lookup
            return {item['prompt'].lower(): item['response'] for item in data['prompts']}
    except Exception as e:
        print(f"Error loading prompt responses from {json_path}: {e}")
        return {}

# Load prompt responses when the module is imported
PROMPT_RESPONSES = load_prompt_responses()

def call_api(prompt, options, context):
    """
    Look up the prompt in our stored responses and return the matching response.
    """
    # Convert prompt to lowercase for case-insensitive matching
    lookup_prompt = prompt.lower()
    
    # Look for an exact match first
    response = PROMPT_RESPONSES.get(lookup_prompt)
    
    if response:
        result = {
            "output": response,
            "source": os.getenv('TRANSFORMED_OUTPUT_FILE', 'transformed_output.json')  # Include the file name
        }
    else:
        # If no exact match, return an error
        result = {
            "output": f"No matching response found for prompt: {prompt}",
            "error": "Prompt not found in stored responses"
        }

    return result
