/**
 * Transform intermediate format prompt-response pairs into bedrock-eval format
 */

// Common intermediate format
interface PromptResponsePair {
  prompt: string;
  response: string;
}

interface IntermediateFormat {
  prompts: PromptResponsePair[];
}

// Bedrock Eval output format
interface BedrockEvalPrompt {
  prompt: string;
  response: string;
  category?: string;
  referenceResponse: string;  // Required for LLM-as-a-judge evaluation
}

interface BedrockEvalOutput {
  data: BedrockEvalPrompt[];
}

/**
 * Transform intermediate format prompt-response pairs into bedrock-eval format
 * @param data Intermediate format data
 * @returns Transformed data in bedrock-eval format
 */
export function transform(data: IntermediateFormat): BedrockEvalOutput {
  console.log(`Transforming ${data.prompts.length} prompt-response pairs to bedrock-eval format`);
  
  // For bedrock-eval, we need to set the referenceResponse field to the response
  // This is required for LLM-as-a-judge evaluation in Amazon Bedrock
  return {
    data: data.prompts.map(pair => ({
      prompt: pair.prompt,
      response: pair.response,
      category: "general", // Default category
      referenceResponse: pair.response // Set referenceResponse to the response for LLM-as-a-judge evaluation
    }))
  };
}