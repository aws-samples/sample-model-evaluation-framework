/**
 * Transform intermediate format prompt-response pairs into promptfoo format
 */

// Common intermediate format
interface PromptResponsePair {
  prompt: string;
  response: string;
}

interface IntermediateFormat {
  prompts: PromptResponsePair[];
}

// Promptfoo output format (same as intermediate in this case)
interface PromptfooOutput {
  prompts: PromptResponsePair[];
}

/**
 * Transform intermediate format prompt-response pairs into promptfoo format
 * @param data Intermediate format data
 * @returns Transformed data in promptfoo format
 */
export function transform(data: IntermediateFormat): PromptfooOutput {
  // For promptfoo, the intermediate format is already compatible
  // We just need to ensure the structure is correct
  
  console.log(`Transforming ${data.prompts.length} prompt-response pairs to promptfoo format`);
  
  return {
    prompts: data.prompts.map(pair => ({
      prompt: pair.prompt,
      response: pair.response
    }))
  };
}