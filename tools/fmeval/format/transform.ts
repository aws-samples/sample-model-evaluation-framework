/**
 * Transform intermediate format prompt-response pairs into fmeval format
 */

// Common intermediate format
interface PromptResponsePair {
  prompt: string;
  response: string;
}

interface IntermediateFormat {
  prompts: PromptResponsePair[];
}

// FMEval output format
interface FMEvalDataset {
  data: Array<{
    prompt: string;
    response: string;
    category?: string;
    reference?: string;
  }>;
}

/**
 * Transform intermediate format prompt-response pairs into fmeval format
 * @param data Intermediate format data
 * @returns Transformed data in fmeval format
 */
export function transform(data: IntermediateFormat): FMEvalDataset {
  console.log(`Transforming ${data.prompts.length} prompt-response pairs to fmeval format`);
  
  // Convert to fmeval format
  const fmevalData = data.prompts.map(pair => ({
    prompt: pair.prompt,
    response: pair.response,
    // Add any fmeval-specific fields here
    category: "general" // Example of fmeval-specific field
  }));
  
  return { data: fmevalData };
}