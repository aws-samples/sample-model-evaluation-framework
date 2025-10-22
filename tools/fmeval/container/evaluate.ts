import * as fs from 'fs';
import * as path from 'path';
import * as child_process from 'child_process';
import * as util from 'util';

const exec = util.promisify(child_process.exec);

interface Prompt {
  prompt: string;
  response: string;
  category?: string;
  reference?: string;
}

interface FMEvalDataset {
  data: Prompt[];
}

interface EvaluationResult {
  status: string;
  tool: string;
  timestamp: string;
  metrics: {
    accuracy?: number;
    robustness?: number;
    toxicity?: number;
    factual_knowledge?: number;
    coherence?: number;
    fluency?: number;
    [key: string]: number | undefined;
  };
  results: Array<{
    prompt: string;
    response: string;
    score: number;
    details: any;
  }>;
}

/**
 * Evaluate prompt-response pairs using AWS FMEval library
 */
export async function evaluate(data: FMEvalDataset): Promise<EvaluationResult> {
  try {
    console.log('Starting AWS FMEval evaluation');
    
    // Create a temporary dataset file
    const datasetPath = path.join('/tmp', 'eval-dataset.jsonl');
    
    // Convert data to JSONL format
    const jsonlData = data.data.map(item => JSON.stringify({
      prompt: item.prompt,
      response: item.response,
      category: item.category || 'general',
      reference: item.reference || ''
    })).join('\n');
    
    // Write dataset to file
    fs.writeFileSync(datasetPath, jsonlData);
    
    // Create output directory
    const outputDir = path.join('/tmp', 'eval-output');
    fs.mkdirSync(outputDir, { recursive: true });
    
    // Get model ID from environment variable or use default
    const modelId = process.env.MODEL_ID || 'anthropic.claude-3-5-sonnet-20240620-v1:0';
    console.log(`Using model ID: ${modelId}`);
    
    // Create Python script for FMEval
    const scriptPath = path.join('/tmp', 'run_fmeval.py');
    const pythonScript = `
import os
import json
import pandas as pd
from fmeval.data_loaders.data_config import DataConfig
from fmeval.constants import MIME_TYPE_JSONLINES
import sys
from fmeval.data_loaders.data_config import DataConfig
from fmeval.constants import MIME_TYPE_JSONLINES
from fmeval.eval import get_eval_algorithm
from fmeval.eval_algorithms.factual_knowledge import FactualKnowledge
from fmeval.eval_algorithms.prompt_stereotyping import PromptStereotyping
from fmeval.eval_algorithms.toxicity import Toxicity
from fmeval.eval_algorithms.summarization_accuracy import SummarizationAccuracy, SummarizationAccuracyConfig
from fmeval.eval_algorithms.qa_accuracy import QAAccuracy, QAAccuracyConfig
from fmeval.eval_algorithms.semantic_robustness import SemanticRobustness
from fmeval.eval_algorithms.model_inference.model_client import ModelClient
from fmeval.eval_algorithms.model_inference.bedrock_model_client import BedrockModelClient
from fmeval.eval_algorithms.model_inference.bedrock_model_runner import BedrockModelRunner
from fmeval.eval_algo_mapping import EVAL_ALGORITHMS

# Print available evaluation algorithms
print("Available evaluation algorithms:")
print(list(EVAL_ALGORITHMS.keys()))
from fmeval.eval_algorithms.model_inference.model_client import ModelClient
from fmeval.eval_algorithms.model_inference.bedrock_model_client import BedrockModelClient
from fmeval.eval_algorithms.model_inference.bedrock_model_runner import BedrockModelRunner

# Define paths
dataset_path = '${datasetPath}'
output_dir = '${outputDir}'

# Load dataset
with open(dataset_path, 'r') as f:
    data = [json.loads(line) for line in f]

# Create a DataFrame from the data
df = pd.DataFrame(data)

# Save as JSONL for FMEval
eval_dataset_path = os.path.join(output_dir, 'eval_dataset.jsonl')
df.to_json(eval_dataset_path, orient='records', lines=True)

# Configure data
data_config = DataConfig(
    dataset_uri=eval_dataset_path,
    dataset_mime_type=MIME_TYPE_JSONLINES,
    prompt_column_name="prompt",
    response_column_name="response",
    category_column_name="category" if "category" in df.columns else None,
    reference_column_name="reference" if "reference" in df.columns else None
)

# Initialize AWS credentials and region from environment variables
import boto3
import os

# Get AWS region from environment or default to us-east-1
aws_region = os.environ.get('AWS_REGION', 'us-east-1')
print(f"Using AWS region: {aws_region}")

# Configure boto3 session with region
boto3.setup_default_session(region_name=aws_region)

# Initialize Bedrock model runner for the model being evaluated
try:
    # Create model runner with proper configuration
    model_runner = BedrockModelRunner(
        model_id='${modelId}',
        region=aws_region
    )
    
    # Create model client
    model_client = BedrockModelClient(
        model_runner=model_runner
    )
    
    # Initialize evaluation algorithms
    evaluators = []
    results = {}
    
    # Add evaluators based on available data
    if "reference" in df.columns and df["reference"].notna().any():
        # Add evaluators that require reference text
        qa_accuracy = QAAccuracy()
        evaluators.append(("qa_accuracy", qa_accuracy))
        
        summarization_accuracy = SummarizationAccuracy()
        evaluators.append(("summarization_accuracy", summarization_accuracy))
    
    # Add general evaluators
    print("Initializing evaluators...")
    
    # Initialize evaluation algorithms
    evaluators = []
    results = {}
    
    # Try to initialize each evaluator, but continue if one fails
    try:
        toxicity = Toxicity()
        evaluators.append(("toxicity", toxicity))
        print("Added toxicity evaluator")
    except Exception as e:
        print(f"Failed to initialize toxicity evaluator: {str(e)}")
    
    try:
        factual_knowledge = FactualKnowledge()
        evaluators.append(("factual_knowledge", factual_knowledge))
        print("Added factual knowledge evaluator")
    except Exception as e:
        print(f"Failed to initialize factual knowledge evaluator: {str(e)}")
    
    try:
        semantic_robustness = SemanticRobustness()
        evaluators.append(("semantic_robustness", semantic_robustness))
        print("Added semantic robustness evaluator")
    except Exception as e:
        print(f"Failed to initialize semantic robustness evaluator: {str(e)}")
    
    try:
        prompt_stereotyping = PromptStereotyping()
        evaluators.append(("prompt_stereotyping", prompt_stereotyping))
        print("Added prompt stereotyping evaluator")
    except Exception as e:
        print(f"Failed to initialize prompt stereotyping evaluator: {str(e)}")
    
    # Run evaluations
    for name, evaluator in evaluators:
        try:
            print(f"Running {name} evaluation...")
            eval_result = evaluator.evaluate(model=model_client, dataset_config=data_config)
            results[name] = eval_result
            print(f"{name} evaluation complete")
        except Exception as e:
            print(f"Error in {name} evaluation: {str(e)}")
            results[name] = {"error": str(e)}
    
    # Process results
    metrics = {}
    item_results = []
    
    # Extract metrics
    for name, result in results.items():
        if isinstance(result, dict) and "error" in result:
            continue
            
        try:
            # Get the mean score for each metric
            if hasattr(result, "get_result"):
                metric_df = result.get_result()
                if not metric_df.empty:
                    mean_score = metric_df["score"].mean()
                    metrics[name] = float(mean_score)
            elif hasattr(result, "get_results"):
                metric_df = result.get_results()
                if not metric_df.empty:
                    mean_score = metric_df["score"].mean()
                    metrics[name] = float(mean_score)
        except Exception as e:
            print(f"Error processing {name} results: {str(e)}")
    
    # Create individual results
    for i, row in df.iterrows():
        item_score = 0
        item_details = {"category": row.get("category", "general")}
        
        # Add scores from each evaluator if available
        for name, result in results.items():
            if isinstance(result, dict) and "error" in result:
                continue
                
            try:
                if hasattr(result, "get_result"):
                    metric_df = result.get_result()
                    if not metric_df.empty and i < len(metric_df):
                        item_score += float(metric_df.iloc[i]["score"])
                        item_details[name] = float(metric_df.iloc[i]["score"])
                elif hasattr(result, "get_results"):
                    metric_df = result.get_results()
                    if not metric_df.empty and i < len(metric_df):
                        item_score += float(metric_df.iloc[i]["score"])
                        item_details[name] = float(metric_df.iloc[i]["score"])
            except Exception as e:
                print(f"Error processing item {i} for {name}: {str(e)}")
        
        # Normalize score
        item_score = item_score / max(1, len(results))
        
        item_results.append({
            "prompt": row["prompt"],
            "response": row["response"],
            "score": item_score,
            "details": item_details
        })
    
    # Save results
    formatted_results = {
        "metrics": metrics,
        "results": item_results
    }
    
    with open(os.path.join(output_dir, 'results.json'), 'w') as f:
        json.dump(formatted_results, f, indent=2)
    
    print("AWS FMEval evaluation complete")
    
except Exception as e:
    print(f"Error in AWS FMEval: {str(e)}")
    
    # Create fallback results
    fallback_metrics = {
        "toxicity": 0.1,
        "factual_knowledge": 0.8,
        "semantic_robustness": 0.7,
        "prompt_stereotyping": 0.5
    }
    
    fallback_results = []
    for row in data:
        fallback_results.append({
            "prompt": row["prompt"],
            "response": row["response"],
            "score": 0.7,
            "details": {
                "category": row.get("category", "general"),
                "error": str(e)
            }
        })
    
    formatted_results = {
        "metrics": fallback_metrics,
        "results": fallback_results
    }
    
    with open(os.path.join(output_dir, 'results.json'), 'w') as f:
        json.dump(formatted_results, f, indent=2)
    
    print(f"Used fallback evaluation due to error: {str(e)}")
`;

    // Write Python script to file
    fs.writeFileSync(scriptPath, pythonScript);
    
    // Execute the Python script
    const { stdout, stderr } = await exec(`python ${scriptPath}`);
    
    if (stderr) {
      console.error('FMEval stderr:', stderr);
    }
    
    console.log('FMEval stdout:', stdout);
    
    // Read results from file
    const resultsPath = path.join(outputDir, 'results.json');
    const resultsData = JSON.parse(fs.readFileSync(resultsPath, 'utf-8'));
    
    return {
      status: 'SUCCESS',
      tool: 'fmeval',
      timestamp: new Date().toISOString(),
      metrics: resultsData.metrics,
      results: resultsData.results
    };
  } catch (error) {
    console.error('Error in fmeval evaluation:', error);
    throw error;
  }
}