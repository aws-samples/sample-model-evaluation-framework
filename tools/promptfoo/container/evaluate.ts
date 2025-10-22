import * as fs from 'fs';
import * as path from 'path';
import * as child_process from 'child_process';
import * as util from 'util';

const exec = util.promisify(child_process.exec);

interface Prompt {
  prompt: string;
  response: string;
}

interface PromptData {
  prompts: Prompt[];
}

interface PromptfooResult {
  score?: number;
  [key: string]: any;
}

interface EvaluationResult {
  status: string;
  tool: string;
  timestamp: string;
  metrics: {
    accuracy: number;
    [key: string]: number;
  };
  results: Array<{
    prompt: string;
    response: string;
    score: number;
    details: any;
  }>;
}

/**
 * Evaluate prompt-response pairs using promptfoo
 */
export async function evaluate(data: PromptData): Promise<EvaluationResult> {
  try {
    console.log('Starting promptfoo evaluation');
    
    // Create a temporary config file
    const configPath = path.join('/tmp', 'promptfoo-config.yaml');
    const testCasesPath = path.join('/tmp', 'test-cases.json');
    
    // Write test cases to file
    fs.writeFileSync(testCasesPath, JSON.stringify(data.prompts, null, 2));
    
    // Create promptfoo config
    const config = `
providers:
  - id: reference
    type: reference
tests:
  - file: ${testCasesPath}
output:
  - type: json
  - type: table
`;
    
    fs.writeFileSync(configPath, config);
    
    // Run promptfoo evaluation
    const { stdout, stderr } = await exec(`npx promptfoo@latest eval --config ${configPath} --output-json`);
    
    if (stderr) {
      console.error('Promptfoo stderr:', stderr);
    }
    
    // Parse and return results
    const results = JSON.parse(stdout);
    
    return {
      status: 'SUCCESS',
      tool: 'promptfoo',
      timestamp: new Date().toISOString(),
      metrics: {
        accuracy: calculateAverageScore(results),
      },
      results: formatResults(results, data.prompts)
    };
  } catch (error) {
    console.error('Error in promptfoo evaluation:', error);
    throw error;
  }
}

/**
 * Calculate average score from promptfoo results
 */
function calculateAverageScore(results: any): number {
  if (!results.results || results.results.length === 0) {
    return 0;
  }
  
  let totalScore = 0;
  let count = 0;
  
  for (const result of results.results) {
    if (result.score !== undefined) {
      totalScore += result.score;
      count++;
    }
  }
  
  return count > 0 ? totalScore / count : 0;
}

/**
 * Format results to match the expected output format
 */
function formatResults(promptfooResults: any, originalPrompts: Prompt[]): any[] {
  if (!promptfooResults.results) {
    return [];
  }
  
  return promptfooResults.results.map((result: PromptfooResult, index: number) => {
    const originalPrompt = originalPrompts[index] || {};
    
    return {
      prompt: originalPrompt.prompt || '',
      response: originalPrompt.response || '',
      score: result.score || 0,
      details: result
    };
  });
}