import * as AWSsdk from 'aws-sdk';
import * as fs from 'fs';
import * as path from 'path';
// Import yaml for loading tool-specific configurations
import * as yaml from 'yaml';

// Define StepFunctions type since it's missing in @types/aws-sdk
declare module 'aws-sdk' {
  export class StepFunctions {
    sendTaskSuccess(params: {
      taskToken: string;
      output: string;
    }): { promise(): Promise<any> };
    
    sendTaskFailure(params: {
      taskToken: string;
      error: string;
      cause: string;
    }): { promise(): Promise<any> };
  }
}

const s3 = new AWSsdk.S3();
const stepfunctions = new AWSsdk.StepFunctions();

// Environment variables
const INPUT_BUCKET = process.env.INPUT_BUCKET || '';
const INPUT_KEY = process.env.INPUT_KEY || '';
const OUTPUT_BUCKET = process.env.OUTPUT_BUCKET || '';
const TOOL_CHOICE = process.env.TOOL_CHOICE || 'promptfoo';
const LLM_PROVIDER = process.env.LLM_PROVIDER || 'openai';
const TASK_TOKEN = process.env.TASK_TOKEN || '';

// Common intermediate format
interface PromptResponsePair {
  prompt: string;
  response: string;
}

interface IntermediateFormat {
  prompts: PromptResponsePair[];
}

// OpenAI specific interfaces
interface OpenAIMessage {
  author: {
    role: string;
  };
  content: {
    parts: string[];
  };
}

interface OpenAIMessageMapping {
  [messageId: string]: {
    message: OpenAIMessage;
  };
}

interface OpenAIInputItem {
  mapping: OpenAIMessageMapping;
}

// Gemini specific interfaces
interface GeminiPart {
  text: string;
}

interface GeminiContent {
  role: string;
  parts: GeminiPart[];
}

interface GeminiCandidate {
  content: GeminiContent;
  finishReason: string;
  citationMetadata?: {
    citations: Array<{
      startIndex: number;
      endIndex: number;
      uri: string;
    }>;
  };
  avgLogprobs: number;
}

interface GeminiRequest {
  contents: GeminiContent[];
}

interface GeminiResponse {
  candidates: GeminiCandidate[];
  usageMetadata: {
    promptTokenCount: number;
    candidatesTokenCount: number;
    totalTokenCount: number;
    trafficType: string;
    promptTokensDetails: Array<{
      modality: string;
      tokenCount: number;
    }>;
    candidatesTokensDetails: Array<{
      modality: string;
      tokenCount: number;
    }>;
    thoughtsTokenCount: number;
  };
  modelVersion: string;
  createTime: string;
  responseId: string;
}

interface GeminiInputItem {
  logging_time: string;
  request_id: string;
  model: string;
  api_method: string;
  full_request: GeminiRequest;
  full_response: GeminiResponse;
  endpoint: string;
}

/**
 * Decode OpenAI format to intermediate format
 */
function decodeOpenAIFormat(data: OpenAIInputItem[]): IntermediateFormat {
  const prompts: PromptResponsePair[] = [];
  
  for (const item of data) {
    if (item.mapping) {
      const messageIds = Object.keys(item.mapping);
      let userPrompt = '';
      let assistantResponse = '';
      
      for (const messageId of messageIds) {
        const messageObj = item.mapping[messageId];
        // Check if message exists and has required properties
        if (messageObj && messageObj.message && messageObj.message.author && messageObj.message.content) {
          const message = messageObj.message;
          
          // Check if author.role exists
          if (message.author.role === 'user' && message.content.parts) {
            userPrompt = message.content.parts.join('\n');
          } else if (message.author.role === 'assistant' && message.content.parts) {
            assistantResponse = message.content.parts.join('\n');
          }
        }
      }
      
      if (userPrompt && assistantResponse) {
        prompts.push({
          prompt: userPrompt,
          response: assistantResponse
        });
      }
    }
  }
  
  console.log(`Decoded ${prompts.length} OpenAI prompt-response pairs`);
  return { prompts };
}

/**
 * Decode Gemini format to intermediate format
 */
function decodeGeminiFormat(data: GeminiInputItem[]): IntermediateFormat {
  const prompts: PromptResponsePair[] = [];
  
  for (const item of data) {
    let userPrompt = '';
    let assistantResponse = '';
    
    // Extract user prompt from full_request
    if (item.full_request && item.full_request.contents) {
      for (const content of item.full_request.contents) {
        if (content.role === 'user' && content.parts && content.parts.length > 0) {
          userPrompt = content.parts.map((part: GeminiPart) => part.text).join('\n');
        }
      }
    }
    
    // Extract assistant response from full_response
    if (item.full_response &&
        item.full_response.candidates &&
        item.full_response.candidates.length > 0) {
      
      const candidate = item.full_response.candidates[0];
      if (candidate.content &&
          candidate.content.role === 'model' &&
          candidate.content.parts &&
          candidate.content.parts.length > 0) {
        
        assistantResponse = candidate.content.parts.map((part: GeminiPart) => part.text).join('\n');
      }
    }
    
    if (userPrompt && assistantResponse) {
      prompts.push({
        prompt: userPrompt,
        response: assistantResponse
      });
    }
  }
  
  console.log(`Decoded ${prompts.length} Gemini prompt-response pairs`);
  return { prompts };
}

/**
 * Default decoder for unknown formats
 */
function defaultDecode(data: any[]): IntermediateFormat {
  console.log('Using default decoder for unknown format');
  const prompts: PromptResponsePair[] = [];
  
  // Try to extract prompt-response pairs from generic format
  for (const item of data) {
    if (item.prompt && item.response) {
      prompts.push({
        prompt: item.prompt,
        response: item.response
      });
    }
  }
  
  return { prompts };
}

/**
 * Load tool-specific configuration from YAML file
 * @param toolChoice The tool to load configuration for
 * @returns Tool configuration object or null if not found
 */
// Valid tool choices - centralized to prevent path traversal
const VALID_TOOL_CHOICES = ['promptfoo', 'bedrock-eval', 'fmeval'];

function loadToolConfig(toolChoice: string): any | null {
  try {
    // Validate toolChoice to prevent path traversal
    const sanitizedToolChoice = toolChoice.toLowerCase();
    if (!VALID_TOOL_CHOICES.includes(sanitizedToolChoice)) {
      console.error(`Invalid tool choice: ${toolChoice}`);
      return null;
    }
    
    // Use hardcoded paths based on validated tool choice to prevent path traversal
    let configPath: string;
    switch (sanitizedToolChoice) {
      case 'promptfoo':
        configPath = path.join(__dirname, '..', 'tools', 'promptfoo', 'config', 'default.yaml');
        break;
      case 'bedrock-eval':
        configPath = path.join(__dirname, '..', 'tools', 'bedrock-eval', 'config', 'default.yaml');
        break;
      case 'fmeval':
        configPath = path.join(__dirname, '..', 'tools', 'fmeval', 'config', 'default.yaml');
        break;
      default:
        console.error(`Invalid tool choice: ${toolChoice}`);
        return null;
    }
    
    if (fs.existsSync(configPath)) {
      console.log(`Loading tool-specific configuration from ${configPath}`);
      const fileContents = fs.readFileSync(configPath, 'utf8');
      return yaml.parse(fileContents);
    }
    return null;
  } catch (error) {
    console.error(`Error loading tool-specific configuration: ${error}`);
    return null;
  }
}

// Pre-load transformers to avoid dynamic require
const transformers: { [key: string]: ((data: IntermediateFormat) => any) | null } = {};

// Initialize transformers at module load time
try {
  for (const tool of VALID_TOOL_CHOICES) {
    try {
      const transformerPath = path.join(__dirname, '..', 'tools', tool, 'format', 'transform.js');
      if (fs.existsSync(transformerPath)) {
        const transformer = require(transformerPath);
        if (transformer && typeof transformer.transform === 'function') {
          transformers[tool] = transformer.transform;
        }
      }
    } catch (error) {
      console.warn(`Could not load transformer for ${tool}: ${error}`);
      transformers[tool] = null;
    }
  }
} catch (error) {
  console.error(`Error initializing transformers: ${error}`);
}

/**
 * Try to load a tool-specific transformer
 * If not found, fall back to default transformer
 */
function loadToolTransformer(toolChoice: string): ((data: IntermediateFormat) => any) | null {
  try {
    // Validate toolChoice to prevent path traversal
    const sanitizedToolChoice = toolChoice.toLowerCase();
    if (!VALID_TOOL_CHOICES.includes(sanitizedToolChoice)) {
      console.error(`Invalid tool choice: ${toolChoice}`);
      return null;
    }
    
    return transformers[sanitizedToolChoice] || null;
  } catch (error) {
    console.error(`Error loading tool-specific transformer: ${error}`);
    return null;
  }
}

/**
 * Default transformer for tool-specific formats
 * Used as a fallback when a tool-specific transformer is not available
 */
function defaultTransform(data: IntermediateFormat, toolChoice: string): any {
  console.log(`Using default transformer for ${toolChoice}`);
  
  // For promptfoo, the intermediate format is already compatible
  if (toolChoice.toLowerCase() === 'promptfoo') {
    return data;
  }
  
  // For fmeval, convert to fmeval format
  if (toolChoice.toLowerCase() === 'fmeval') {
    const fmevalData = data.prompts.map(pair => ({
      prompt: pair.prompt,
      response: pair.response,
      category: "general" // Example of fmeval-specific field
    }));
    
    return { data: fmevalData };
  }
  
  // For deepeval, convert to deepeval format
  if (toolChoice.toLowerCase() === 'deepeval') {
    const deepevalData = data.prompts.map(pair => ({
      input: pair.prompt,
      actual_output: pair.response
    }));
    
    return { tests: deepevalData };
  }
  
  // For bedrock-eval, convert to bedrock-eval format
  if (toolChoice.toLowerCase() === 'bedrock-eval') {
    const bedrockEvalData = data.prompts.map(pair => ({
      prompt: pair.prompt,
      response: pair.response,
      category: "general", // Default category
      referenceResponse: pair.response // Set referenceResponse to the response for LLM-as-a-judge evaluation
    }));
    
    return { data: bedrockEvalData };
  }

  // Default fallback
  return {
    data: data.prompts
  };
}

/**
 * Transform prompt-response pairs
 */
async function transformPromptResponsePairs(): Promise<void> {
  try {
    console.log(`Starting transformation for ${INPUT_KEY} using ${TOOL_CHOICE} with LLM provider ${LLM_PROVIDER}`);
    
    // Load tool-specific configuration if available
    const toolConfig = loadToolConfig(TOOL_CHOICE);
    if (toolConfig) {
      console.log(`Loaded configuration for ${TOOL_CHOICE}`);
    } else {
      console.log(`No configuration found for ${TOOL_CHOICE}, using defaults`);
    }
    
    // Download the input file from S3
    const inputParams = {
      Bucket: INPUT_BUCKET,
      Key: INPUT_KEY
    };
    
    const inputData = await s3.getObject(inputParams).promise();
    const rawData = inputData.Body?.toString('utf-8') || '[]';
    
    // Parse the input data
    const parsedData = JSON.parse(rawData);
    
    // Step 1: Decode from LLM-specific format to intermediate format
    let intermediateData: IntermediateFormat;
    
    switch (LLM_PROVIDER.toLowerCase()) {
      case 'openai':
        intermediateData = decodeOpenAIFormat(parsedData);
        break;
      case 'gemini':
        intermediateData = decodeGeminiFormat(parsedData);
        break;
      default:
        console.log(`Unknown LLM provider: ${LLM_PROVIDER}, using default decoder`);
        intermediateData = defaultDecode(parsedData);
    }
    
    // Step 2: Transform from intermediate format to tool-specific format
    let transformedData;
    const outputKey = `transformed/${path.basename(INPUT_KEY)}`;
    
    // Try to load a tool-specific transformer
    const toolTransformer = loadToolTransformer(TOOL_CHOICE);
    
    // Transform the intermediate data to the tool-specific format
    if (toolTransformer) {
      console.log(`Using tool-specific transformer for ${TOOL_CHOICE}`);
      transformedData = toolTransformer(intermediateData);
    } else {
      console.log(`No tool-specific transformer found for ${TOOL_CHOICE}, using default`);
      transformedData = defaultTransform(intermediateData, TOOL_CHOICE);
    }
    
    // Upload the transformed data to S3
    const outputParams = {
      Bucket: OUTPUT_BUCKET,
      Key: outputKey,
      Body: JSON.stringify(transformedData, null, 2),
      ContentType: 'application/json'
    };
    
    await s3.putObject(outputParams).promise();
    
    // Signal success to Step Functions
    if (TASK_TOKEN) {
      await stepfunctions.sendTaskSuccess({
        taskToken: TASK_TOKEN,
        output: JSON.stringify({
          status: 'SUCCESS',
          outputPath: outputKey
        })
      }).promise();
    }
    
    console.log('Transformation completed successfully');
  } catch (error) {
    console.error('Error in transformation:', error);
    
    // Signal failure to Step Functions
    if (TASK_TOKEN) {
      await stepfunctions.sendTaskFailure({
        taskToken: TASK_TOKEN,
        error: 'TransformationError',
        cause: JSON.stringify(error)
      }).promise();
    }
  }
}

// Start the transformation process
transformPromptResponsePairs();