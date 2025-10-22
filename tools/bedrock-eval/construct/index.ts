import {
  aws_s3 as s3,
  aws_ecs as ecs,
  aws_ec2 as ec2,
  aws_iam as iam,
  aws_stepfunctions as sfn,
  aws_stepfunctions_tasks as sfn_tasks,
  aws_logs as logs,
  Duration,
  RemovalPolicy,
} from 'aws-cdk-lib';
import { Platform } from 'aws-cdk-lib/aws-ecr-assets';
import { Construct } from 'constructs';
import { IToolConstruct } from '../../common/tool-construct';

/**
 * Properties for the BedrockEvalConstruct
 */
export interface BedrockEvalConstructProps {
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
   * The judge model ID to use for evaluation (optional)
   * Default: anthropic.claude-3-5-sonnet-20240620-v1:0
   */
  judgeModel?: string;
  
  /**
   * The model ID to evaluate (optional)
   * Default: anthropic.claude-3-sonnet-20240229-v1:0
   */
  modelToEvaluate?: string;
}

/**
 * A CDK construct that creates resources for the Bedrock evaluation tool
 */
export class BedrockEvalConstruct extends Construct implements IToolConstruct {
  /**
   * The Step Functions task for running the Bedrock evaluation
   */
  public readonly evaluationTask: sfn_tasks.EcsRunTask;
  
  /**
   * Returns the complete evaluation chain that can be used in a Step Functions state machine
   */
  public getEvaluationChain(): sfn.IChainable {
    return this.evaluationTask;
  }
  
  /**
   * Returns whether this tool has a UI component
   */
  public hasUI(): boolean {
    return false;
  }
  
  /**
   * Creates and returns the UI service for this tool
   * Always returns undefined for BedrockEvalConstruct since it doesn't have a UI
   */
  public createUIService(
    scope: Construct,
    id: string,
    props: any
  ): ecs.FargateService | undefined {
    return undefined;
  }

  constructor(scope: Construct, id: string, props: BedrockEvalConstructProps) {
    super(scope, id);
    
    // Create security group for ECS
    const ecsSecurityGroup = new ec2.SecurityGroup(this, 'EcsSecurityGroup', {
      vpc: props.vpc,
      description: 'Security group for ECS tasks',
      allowAllOutbound: true,
    });
    
    // Create the task definition for Bedrock evaluation
    const bedrockEvalTaskDefinition = new ecs.FargateTaskDefinition(this, 'BedrockEvalEvaluationTask', {
      memoryLimitMiB: 4096,
      cpu: 2048,
      taskRole: props.taskRole,
      executionRole: props.executionRole,
    });
    
    // Add container to the task definition
    const bedrockEvalContainer = bedrockEvalTaskDefinition.addContainer('BedrockEvalEvaluationContainer', {
      image: ecs.ContainerImage.fromAsset('./tools/bedrock-eval/container', {
        platform: Platform.LINUX_AMD64,
        buildArgs: {
          // Add a timestamp to force rebuild
          CACHE_BUST: new Date().getTime().toString()
        }
      }),
      logging: ecs.LogDrivers.awsLogs({
        streamPrefix: 'bedrock-eval-evaluation',
        logGroup: new logs.LogGroup(this, 'BedrockEvalEvaluationLogs', {
          retention: logs.RetentionDays.ONE_WEEK,
          removalPolicy: RemovalPolicy.DESTROY,
        }),
      }),
      environment: {
        'TOOL_CHOICE': 'bedrock-eval',
        'JUDGE_MODEL': props.judgeModel || 'anthropic.claude-3-5-sonnet-20240620-v1:0',
        'MODEL_TO_EVALUATE': props.modelToEvaluate || 'anthropic.claude-3-sonnet-20240229-v1:0',
        'AWS_REGION': process.env.CDK_DEFAULT_REGION || 'us-east-1',
        'AWS_EXECUTION_ROLE': props.taskRole.roleArn,
      },
    });
    
    // Create the Step Functions task for running the Bedrock evaluation
    this.evaluationTask = new sfn_tasks.EcsRunTask(this, 'BedrockEvalEvaluationStep', {
      cluster: props.cluster,
      taskDefinition: bedrockEvalTaskDefinition,
      launchTarget: new sfn_tasks.EcsFargateLaunchTarget({
        platformVersion: ecs.FargatePlatformVersion.LATEST,
      }),
      securityGroups: [ecsSecurityGroup],
      integrationPattern: sfn.IntegrationPattern.RUN_JOB,
      containerOverrides: [
        {
          containerDefinition: bedrockEvalContainer,
          environment: [
            {
              name: 'INPUT_BUCKET',
              value: props.inputBucket.bucketName,
            },
            {
              name: 'INPUT_KEY',
              value: sfn.JsonPath.stringAt('$.taskResult.outputPath'),
            },
            {
              name: 'OUTPUT_BUCKET',
              value: props.outputBucket.bucketName,
            },
            {
              name: 'JUDGE_MODEL',
              value: props.judgeModel || 'anthropic.claude-3-5-sonnet-20240620-v1:0',
            },
            {
              name: 'AWS_REGION',
              value: process.env.CDK_DEFAULT_REGION || 'us-east-1',
            },
            {
              name: 'AWS_EXECUTION_ROLE',
              value: props.taskRole.roleArn,
            },
            {
              name: 'MODEL_TO_EVALUATE',
              value: props.modelToEvaluate || 'anthropic.claude-3-sonnet-20240229-v1:0',
            },
            {
              name: 'RUNTIME_JUDGE_MODEL',
              value: sfn.JsonPath.stringAt('$.judge_model'),
            },
            {
              name: 'RUNTIME_MODEL_TO_EVALUATE',
              value: sfn.JsonPath.stringAt('$.model_to_evaluate'),
            },
            // Removed TASK_TOKEN environment variable since we're using RUN_JOB integration pattern
          ],
        },
      ],
      resultPath: '$.evaluationResult',
      timeout: Duration.minutes(60),
      assignPublicIp: true,
      subnets: props.vpc.selectSubnets({
        subnetType: ec2.SubnetType.PUBLIC,
      }),
    });
  }
}