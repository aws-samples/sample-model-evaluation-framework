import { Construct } from 'constructs';
import * as ec2 from 'aws-cdk-lib/aws-ec2';
import * as ecs from 'aws-cdk-lib/aws-ecs';
import * as s3 from 'aws-cdk-lib/aws-s3';
import * as iam from 'aws-cdk-lib/aws-iam';
import * as sfn from 'aws-cdk-lib/aws-stepfunctions';
import * as logs from 'aws-cdk-lib/aws-logs';

// Import tool constructs at the top level instead of using require() in functions
import { PromptfooConstruct } from '../promptfoo/construct';
import { BedrockEvalConstruct } from '../bedrock-eval/construct';

/**
 * Common properties for all tool constructs
 */
export interface ToolConstructProps {
  /**
   * The VPC to deploy resources into
   */
  vpc: ec2.IVpc;

  /**
   * The ECS cluster to run tasks in
   */
  cluster: ecs.ICluster;

  /**
   * The S3 bucket containing transformed prompt-response pairs
   */
  inputBucket: s3.IBucket;

  /**
   * The S3 bucket to store evaluation results
   */
  outputBucket: s3.IBucket;

  /**
   * The IAM role for the ECS task
   */
  taskRole: iam.IRole;

  /**
   * The IAM execution role for the ECS task
   */
  executionRole: iam.IRole;

  /**
   * Optional ALB DNS name for UI tools
   */
  alb?: string;

  /**
   * Optional judge model ID
   */
  judgeModel?: string;

  /**
   * Optional model ID to evaluate
   */
  modelToEvaluate?: string;

  /**
   * CloudWatch log group for logging
   */
  logGroup?: logs.ILogGroup;
}

/**
 * Interface for all tool constructs
 */
export interface IToolConstruct {
  /**
   * Returns the complete evaluation chain that can be used in a Step Functions state machine
   */
  getEvaluationChain(): sfn.IChainable;
  
  /**
   * Returns whether this tool has a UI component
   */
  hasUI(): boolean;
  
  /**
   * Creates and returns the UI service for this tool if it has one
   * Returns undefined if the tool doesn't have a UI
   */
  createUIService?(
    scope: Construct,
    id: string,
    props: ToolConstructProps
  ): ecs.FargateService | undefined;
}

/**
 * Factory function to create a tool construct based on the tool choice
 */
export function createToolConstruct(
  scope: Construct,
  id: string,
  toolChoice: string,
  props: ToolConstructProps
): IToolConstruct {
  try {
    // Use the modules imported at the top of the file
    if (toolChoice === 'promptfoo') {
      return new PromptfooConstruct(scope, id, props);
    }
    else if (toolChoice === 'bedrock-eval') {
      return new BedrockEvalConstruct(scope, id, props);
    }
    else {
      throw new Error(`Unsupported tool choice: ${toolChoice}`);
    }
  } catch (error) {
    throw new Error(`Failed to create tool construct for ${toolChoice}: ${error}`);
  }
}

/**
 * Factory function to create a UI service for a tool if it has one
 */
export function createToolUIService(
  scope: Construct,
  id: string,
  toolChoice: string,
  props: ToolConstructProps
): ecs.FargateService | undefined {
  const toolConstruct = createToolConstruct(scope, id, toolChoice, props);
  
  if (toolConstruct.hasUI() && toolConstruct.createUIService) {
    return toolConstruct.createUIService(scope, `${id}UI`, props);
  }
  
  return undefined;
}