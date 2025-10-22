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

/**
 * Properties for the FMEvalConstruct
 */
export interface FMEvalConstructProps {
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
   * The model ID to evaluate (optional)
   * Default: anthropic.claude-3-5-sonnet-20240620-v1:0
   */
  modelId?: string;
}

/**
 * A CDK construct that creates resources for the fmeval evaluation tool
 */
export class FMEvalConstruct extends Construct {
  /**
   * The Step Functions task for running the fmeval evaluation
   */
  public readonly evaluationTask: sfn_tasks.EcsRunTask;

  constructor(scope: Construct, id: string, props: FMEvalConstructProps) {
    super(scope, id);
    
    // Create security group for ECS
    const ecsSecurityGroup = new ec2.SecurityGroup(this, 'EcsSecurityGroup', {
      vpc: props.vpc,
      description: 'Security group for ECS tasks',
      allowAllOutbound: true,
    });
    
    // Create the task definition for fmeval evaluation
    const fmevalTaskDefinition = new ecs.FargateTaskDefinition(this, 'FMEvalEvaluationTask', {
      memoryLimitMiB: 4096,
      cpu: 2048,
      taskRole: props.taskRole,
      executionRole: props.executionRole,
    });
    
    // Add container to the task definition
    const fmevalContainer = fmevalTaskDefinition.addContainer('FMEvalEvaluationContainer', {
      image: ecs.ContainerImage.fromAsset('./tools/fmeval/container', {
        platform: Platform.LINUX_AMD64,
        buildArgs: {
          // Add a timestamp to force rebuild
          CACHE_BUST: new Date().getTime().toString()
        }
      }),
      logging: ecs.LogDrivers.awsLogs({
        streamPrefix: 'fmeval-evaluation',
        logGroup: new logs.LogGroup(this, 'FMEvalEvaluationLogs', {
          retention: logs.RetentionDays.ONE_WEEK,
          removalPolicy: RemovalPolicy.DESTROY,
        }),
      }),
      environment: {
        'TOOL_CHOICE': 'fmeval',
        'MODEL_ID': props.modelId || 'anthropic.claude-3-5-sonnet-20240620-v1:0',
        'AWS_REGION': process.env.CDK_DEFAULT_REGION || 'us-east-1',
      },
    });
    
    // Create the Step Functions task for running the fmeval evaluation
    this.evaluationTask = new sfn_tasks.EcsRunTask(this, 'FMEvalEvaluationStep', {
      cluster: props.cluster,
      taskDefinition: fmevalTaskDefinition,
      launchTarget: new sfn_tasks.EcsFargateLaunchTarget({
        platformVersion: ecs.FargatePlatformVersion.LATEST,
      }),
      securityGroups: [ecsSecurityGroup],
      integrationPattern: sfn.IntegrationPattern.RUN_JOB,
      containerOverrides: [
        {
          containerDefinition: fmevalContainer,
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
              name: 'MODEL_ID',
              value: props.modelId || 'anthropic.claude-3-5-sonnet-20240620-v1:0',
            },
            {
              name: 'AWS_REGION',
              value: process.env.CDK_DEFAULT_REGION || 'us-east-1',
            },
          ],
        },
      ],
      resultPath: '$.evaluationResult',
      timeout: Duration.hours(1),
      assignPublicIp: true,
      subnets: props.vpc.selectSubnets({
        subnetType: ec2.SubnetType.PUBLIC,
      }),
    });
  }
}