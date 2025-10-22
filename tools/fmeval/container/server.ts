import * as AWS from 'aws-sdk';
import * as fs from 'fs';
import * as path from 'path';
import { spawn } from 'child_process';

// Import the evaluation function
import { evaluate } from './evaluate';

// Environment variables
const INPUT_BUCKET = process.env.INPUT_BUCKET || '';
const INPUT_KEY = process.env.INPUT_KEY || '';
const OUTPUT_BUCKET = process.env.OUTPUT_BUCKET || '';

const s3 = new AWS.S3();

/**
 * Main function to run the evaluation task
 */
async function runEvaluation(): Promise<void> {
  try {
    console.log(`Starting evaluation task for ${INPUT_BUCKET}/${INPUT_KEY}`);
    
    if (!INPUT_BUCKET || !INPUT_KEY || !OUTPUT_BUCKET) {
      console.error('Missing required environment variables: INPUT_BUCKET, INPUT_KEY, or OUTPUT_BUCKET');
      process.exit(1);
    }
    
    // Get the input data from S3
    const inputData = await s3.getObject({
      Bucket: INPUT_BUCKET,
      Key: INPUT_KEY
    }).promise();
    
    const promptData = JSON.parse(inputData.Body?.toString('utf-8') || '{}');
    
    // Run the evaluation
    console.log('Running evaluation...');
    const results = await evaluate(promptData);
    
    // Upload results to S3
    const outputKey = `results/${Date.now()}-fmeval-results.json`;
    await s3.putObject({
      Bucket: OUTPUT_BUCKET,
      Key: outputKey,
      Body: JSON.stringify(results, null, 2),
      ContentType: 'application/json'
    }).promise();
    
    console.log(`Evaluation completed successfully. Results saved to ${OUTPUT_BUCKET}/${outputKey}`);
    process.exit(0);
  } catch (error) {
    console.error('Error in evaluation:', error);
    process.exit(1);
  }
}

// Run the evaluation task
runEvaluation();