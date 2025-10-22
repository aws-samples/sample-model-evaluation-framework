import { S3Client, GetObjectCommand, PutObjectCommand } from "@aws-sdk/client-s3";
import { BedrockClient, GetEvaluationJobCommand } from "@aws-sdk/client-bedrock";
import * as fs from "fs";
import * as path from "path";
import * as yaml from "yaml";

// Import the evaluation function
import { evaluate } from "./evaluate";

// Load configuration
function loadConfig(): any {
  try {
    const configPath = path.join(__dirname, "..", "config", "default.yaml");
    if (fs.existsSync(configPath)) {
      const fileContents = fs.readFileSync(configPath, "utf8");
      return yaml.parse(fileContents);
    } else {
      console.log(`Warning: Configuration file not found at ${configPath}`);
      return {
        parameters: {
          job_config: {
            max_wait_time_seconds: 3600, // Default 1 hour
          },
        },
      };
    }
  } catch (error) {
    console.error(`Error loading config: ${error}`);
    return {
      parameters: {
        job_config: {
          max_wait_time_seconds: 3600,
        },
      },
    };
  }
}

// Load configuration
const config = loadConfig();

// Environment variables
const INPUT_BUCKET = process.env.INPUT_BUCKET || "";
const INPUT_KEY = process.env.INPUT_KEY || "";
const OUTPUT_BUCKET = process.env.OUTPUT_BUCKET || "";
const AWS_REGION = process.env.AWS_REGION || "us-east-1";

const s3 = new S3Client({ region: AWS_REGION });

async function getS3ObjectText(bucket: string, key: string): Promise<string> {
  const command = new GetObjectCommand({ Bucket: bucket, Key: key });
  const response = await s3.send(command);
  if (!response.Body) throw new Error("No body in S3 object response");
  // @ts-ignore
  return await response.Body.transformToString();
}

async function putS3Object(bucket: string, key: string, body: string, contentType = "application/json") {
  const command = new PutObjectCommand({
    Bucket: bucket,
    Key: key,
    Body: body,
    ContentType: contentType,
  });
  await s3.send(command);
}

/**
 * Polls the Bedrock evaluation job until completion or failure.
 */
async function pollBedrockJobStatus(jobArn: string, region: string, intervalMs = 30000): Promise<{completed: boolean, success: boolean}> {
  const client = new BedrockClient({ region });
  const maxAttempts = 120; // Maximum polling attempts (e.g., 120 attempts * 30 seconds = 1 hour)
  let attempts = 0;

  while (attempts < maxAttempts) {
    try {
      console.log(`BedrockEvalEvaluationContainer - Polling attempt ${attempts + 1}/${maxAttempts} for job ${jobArn}`);
      const command = new GetEvaluationJobCommand({ jobIdentifier: jobArn });
      const response = await client.send(command);
      const status = response.status || "";

      console.log(`BedrockEvalEvaluationContainer - Job status: ${status}`);

      if (status as string === "Completed") {
        console.log("BedrockEvalEvaluationContainer - Job completed successfully");
        console.log("BedrockEvalEvaluationContainer - Task status: SUCCESS");
        console.log("BedrockEvalEvaluationContainer - Job ARN:", jobArn);
        return { completed: true, success: true };
      } else if ((status as string) === "Failed" || (status as string) === "Stopped") {
        console.error(`BedrockEvalEvaluationContainer - Job ${status}: ${response.failureMessages?.[0] || "No failure message"}`);
        return { completed: true, success: false };
      }

      attempts++;
      await new Promise((res) => setTimeout(res, intervalMs));
    } catch (error) {
      console.error("BedrockEvalEvaluationContainer - Error polling job status:", error);
      return { completed: true, success: false };
    }
  }

  console.log(`BedrockEvalEvaluationContainer - Polling timed out after ${maxAttempts} attempts`);
  return { completed: false, success: false };
}

/**
 * Main function to run the evaluation task
 */
async function runEvaluation(): Promise<void> {
  try {
    console.log(`Starting evaluation task for ${INPUT_BUCKET}/${INPUT_KEY}`);

    if (!INPUT_BUCKET || !INPUT_KEY || !OUTPUT_BUCKET) {
      console.error("Missing required environment variables: INPUT_BUCKET, INPUT_KEY, or OUTPUT_BUCKET");
      process.exit(1);
    }

    // Set a global timeout for the entire process
    const maxWaitTime = config?.parameters?.job_config?.max_wait_time_seconds || 3600;
    console.log(`Setting global timeout: ${maxWaitTime} seconds`);

    const timeoutId = setTimeout(() => {
      console.error(`Global timeout of ${maxWaitTime} seconds reached. Forcing exit.`);
      process.exit(2); // Exit code 2 indicates timeout
    }, maxWaitTime * 1000);

    process.on("exit", () => clearTimeout(timeoutId));

    // Get the input data from S3
    const inputText = await getS3ObjectText(INPUT_BUCKET, INPUT_KEY);
    const promptData = JSON.parse(inputText);

    // Run the evaluation
    console.log("Running evaluation...");
    const results = await evaluate(promptData);

    // Upload results to S3
    const outputKey = `results/${Date.now()}-bedrock-eval-results.json`;
    await putS3Object(OUTPUT_BUCKET, outputKey, JSON.stringify(results, null, 2));

    console.log(`Evaluation completed. Results saved to ${OUTPUT_BUCKET}/${outputKey}`);

    // Check if the Bedrock evaluation job is completed
    if (results.completed && results.jobArn) {
      console.log("Bedrock evaluation job is completed");
      console.log("Task status: SUCCESS");
      console.log("Job ARN:", results.jobArn);
      process.exit(0);
    } else if (!results.jobArn) {
      // If there's no job ARN, the job creation failed
      console.error("Missing job ARN, job creation failed");
      process.exit(1);
    } else {
      // The job is still running, set up a polling mechanism
      console.log(`BedrockEvalEvaluationContainer - Bedrock evaluation job ${results.jobArn} is still running`);
      console.log("BedrockEvalEvaluationContainer - Polling for job completion...");

      const pollResult = await pollBedrockJobStatus(results.jobArn, AWS_REGION);
      
      if (pollResult.completed) {
        if (pollResult.success) {
          console.log("BedrockEvalEvaluationContainer - Job completed successfully via polling");
          process.exit(0);
        } else {
          console.error("BedrockEvalEvaluationContainer - Job failed or was stopped during polling");
          process.exit(1);
        }
      } else {
        console.error("BedrockEvalEvaluationContainer - Job polling timed out, job may still be running");
        process.exit(2); // Exit code 2 indicates timeout
      }
    }
  } catch (error) {
    console.error("Error in evaluation:", error);
    process.exit(1);
  }
}

// Run the evaluation task
runEvaluation();
