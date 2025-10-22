import {
  Stack,
  StackProps,
  CfnOutput,
  aws_logs as logs,
  RemovalPolicy
} from 'aws-cdk-lib';
import { Construct } from 'constructs';
import * as fs from 'fs';
import * as yaml from 'yaml';
import { createToolConstruct, IToolConstruct } from '../tools/common/tool-construct';
import { NagSuppressions } from 'cdk-nag';

// Import nested stacks
import { NetworkStack } from './network-stack';
import { StorageStack } from './storage-stack';
import { IamStack } from './iam-stack';
import { ComputeStack } from './compute-stack';
import { LoadBalancerStack } from './load-balancer-stack';
import { WorkflowStack } from './workflow-stack';

export class ModelEvalStack extends Stack {
  constructor(scope: Construct, id: string, props?: StackProps) {
    super(scope, id, props);

    // Get tool choice, default LLM provider, judge model, and model to evaluate from context
    const toolChoice = this.node.tryGetContext('tool') || 'promptfoo';
    const defaultLlmProvider = this.node.tryGetContext('llm_provider') || 'openai';
    const judgeModel = this.node.tryGetContext('judge_model') || 'anthropic.claude-3-5-sonnet-20240620-v1:0';
    const modelToEvaluate = this.node.tryGetContext('model_to_evaluate') || 'anthropic.claude-3-sonnet-20240229-v1:0';
    
    console.log(`Deploying with evaluation tool: ${toolChoice}, default LLM provider: ${defaultLlmProvider}`);
    if (toolChoice === 'bedrock-eval') {
      console.log(`Using judge model: ${judgeModel}`);
      console.log(`Using model to evaluate: ${modelToEvaluate}`);
    }
    
    // Load tool configuration
    const toolConfig = this.loadToolConfig(toolChoice);

    // Create Network Stack
    const networkStack = new NetworkStack(this, 'NetworkStack', {});

    // Create Storage Stack
    const storageStack = new StorageStack(this, 'StorageStack', {});

    // Create centralized log groups (no dependencies)
    const ecsLogGroup = new logs.LogGroup(this, "ModelEvalLogs", {
      removalPolicy: RemovalPolicy.DESTROY
    });

    const workflowLogGroup = new logs.LogGroup(this, "WorkflowLogs", {
      removalPolicy: RemovalPolicy.DESTROY
    });

    // Create IAM Stack (depends on storage for bucket references)
    const iamStack = new IamStack(this, 'IamStack', {
      rawPairsBucket: storageStack.rawPairsBucket,
      transformedPairsBucket: storageStack.transformedPairsBucket,
      comparisonOutputBucket: storageStack.comparisonOutputBucket,
      evalRegistryBucket: storageStack.evalRegistryBucket
    });

    // Create Compute Stack (depends on network and IAM)
    const computeStack = new ComputeStack(this, 'ComputeStack', {
      vpc: networkStack.vpc,
      containerSecurityGroup: networkStack.containerSecurityGroup,
      taskRole: iamStack.taskRole,
      executionRole: iamStack.executionRole,
      evalRegistryBucket: storageStack.evalRegistryBucket,
      comparisonOutputBucket: storageStack.comparisonOutputBucket,
      toolChoice: toolChoice,
      logGroup: ecsLogGroup
    });

    // Create Load Balancer Stack (depends on network, storage, and compute)
    const loadBalancerStack = new LoadBalancerStack(this, 'LoadBalancerStack', {
      vpc: networkStack.vpc,
      albSecurityGroup: networkStack.albSecurityGroup,
      accessLogsBucket: storageStack.accessLogsBucket,
      toolChoice: toolChoice,
      defaultLlmProvider: defaultLlmProvider,
      toolHasUI: toolConfig?.has_ui || false,
      toolService: computeStack.toolService
    });


    // Create the tool-specific construct (missing from refactored version)
    const toolConstruct = createToolConstruct(this, `${this.capitalizeFirstLetter(toolChoice)}Resources`, toolChoice, {
      vpc: networkStack.vpc,
      cluster: computeStack.cluster,
      inputBucket: storageStack.transformedPairsBucket,
      outputBucket: storageStack.comparisonOutputBucket,
      taskRole: iamStack.taskRole,
      executionRole: iamStack.executionRole,
      alb: loadBalancerStack.alb?.loadBalancerDnsName || '',
      judgeModel: judgeModel,
      modelToEvaluate: modelToEvaluate
    });

    // Create Workflow Stack (depends on all other stacks)
    const workflowStack = new WorkflowStack(this, 'WorkflowStack', {
      vpc: networkStack.vpc,
      cluster: computeStack.cluster,
      promptTransformer: computeStack.promptTransformer,
      toolContainerTask: computeStack.toolContainerTask,
      rawPairsBucket: storageStack.rawPairsBucket,
      transformedPairsBucket: storageStack.transformedPairsBucket,
      comparisonOutputBucket: storageStack.comparisonOutputBucket,
      evalRegistryBucket: storageStack.evalRegistryBucket,
      taskRole: iamStack.taskRole,
      executionRole: iamStack.executionRole,
      toolChoice: toolChoice,
      defaultLlmProvider: defaultLlmProvider,
      judgeModel: judgeModel,
      modelToEvaluate: modelToEvaluate,
      albDnsName: loadBalancerStack.alb?.loadBalancerDnsName || '',
      toolHasUI: toolConfig?.has_ui || false,
      targetGroup: loadBalancerStack.targetGroup,
      logGroup: workflowLogGroup,
      toolConstruct: toolConstruct
    });

    // Create UI service if the tool has one (missing functionality from backup)
    if (toolConstruct.hasUI() && toolConstruct.createUIService) {
      const toolUIService = toolConstruct.createUIService(this, `${this.capitalizeFirstLetter(toolChoice)}UIResources`, {
        vpc: networkStack.vpc,
        cluster: computeStack.cluster,
        inputBucket: storageStack.transformedPairsBucket,
        outputBucket: storageStack.comparisonOutputBucket,
        taskRole: iamStack.taskRole,
        executionRole: iamStack.executionRole,
        alb: loadBalancerStack.alb?.loadBalancerDnsName || ''
      });
      
      // Add the service to the target group if it exists
      if (toolUIService && loadBalancerStack.targetGroup) {
        loadBalancerStack.targetGroup.addTarget(toolUIService);
      }
    }

    // Add stack-level suppressions that were moved from nested constructs
    // These suppressions handle cases where the nested constructs need stack-level suppressions
    NagSuppressions.addStackSuppressions(this, [
      {
        id: 'AwsSolutions-IAM5',
        reason: 'Step Functions ECS integration requires wildcard permissions for dynamic task ARN patterns that are generated by CDK at synthesis time.',
        appliesTo: ['Resource::*']
      }
    ]);

    // Upload tool configurations to S3
    this.uploadToolConfigs(toolChoice, storageStack.evalRegistryBucket);

    // Output the bucket names for testing
    new CfnOutput(this, "RawPromptResponsePairsBucket", {
      value: storageStack.rawPairsBucket.bucketName,
      description: "Name of the raw prompt-response pairs S3 bucket"
    });
    
    new CfnOutput(this, "TransformedPromptResponsePairsBucket", {
      value: storageStack.transformedPairsBucket.bucketName,
      description: "Name of the transformed prompt-response pairs S3 bucket"
    });
    
    new CfnOutput(this, "ComparisonOutputBucket", {
      value: storageStack.comparisonOutputBucket.bucketName,
      description: "Name of the comparison output S3 bucket"
    });
    
    // Output the default LLM provider
    new CfnOutput(this, "DefaultLLMProvider", {
      value: defaultLlmProvider,
      description: "Default LLM provider for prompt-response pairs"
    });
    
    // Output the workflow ARN for testing (moved from WorkflowStack to maintain consistent output key)
    new CfnOutput(this, "ModelEvalWorkflowArn", {
      value: workflowStack.workflow.stateMachineArn,
      description: "ARN of the Step Functions workflow"
    });
  }

  // Helper method to capitalize the first letter of a string
  private capitalizeFirstLetter(str: string): string {
    return str.charAt(0).toUpperCase() + str.slice(1);
  }

  // Load tool configuration from YAML file
  private loadToolConfig(toolChoice: string): any {
    // Validate toolChoice to prevent path traversal
    const validToolChoices = ['promptfoo', 'bedrock-eval', 'fmeval'];
    const sanitizedToolChoice = toolChoice.toLowerCase();
    if (!validToolChoices.includes(sanitizedToolChoice)) {
      console.error(`Invalid tool choice: ${toolChoice}`);
      return {
        has_ui: false
      };
    }
    
    // Use hardcoded paths based on validated tool choice to prevent path traversal
    let configPath: string;
    switch (sanitizedToolChoice) {
      case 'promptfoo':
        configPath = './tools/promptfoo/config/default.yaml';
        break;
      case 'bedrock-eval':
        configPath = './tools/bedrock-eval/config/default.yaml';
        break;
      case 'fmeval':
        configPath = './tools/fmeval/config/default.yaml';
        break;
      default:
        console.error(`Invalid tool choice: ${toolChoice}`);
        return {
          has_ui: false
        };
    }
    
    try {
      if (fs.existsSync(configPath)) {
        const fileContents = fs.readFileSync(configPath, 'utf8');
        return yaml.parse(fileContents);
      } else {
        console.log(`Warning: Configuration file not found at ${configPath}`);
        return {
          has_ui: toolChoice === "promptfoo"  // Default: promptfoo has UI
        };
      }
    } catch (error) {
      console.error(`Error loading tool config: ${error}`);
      return {
        has_ui: toolChoice === "promptfoo"  // Default: promptfoo has UI
      };
    }
  }
  
  /**
   * Upload tool configurations to S3
   * This is a placeholder method that would be implemented in a real deployment
   */
  private uploadToolConfigs(toolChoice: string, evalRegistryBucket: any): void {
    // This would be implemented in a real deployment
    // For now, we'll just print a message
    console.log(`Tool configurations for ${toolChoice} would be uploaded to ${evalRegistryBucket.bucketName}`);
  }
}