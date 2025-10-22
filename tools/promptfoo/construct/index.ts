import {
  aws_s3 as s3,
  aws_ecs as ecs,
  aws_ec2 as ec2,
  aws_iam as iam,
  aws_stepfunctions as sfn,
  aws_stepfunctions_tasks as sfn_tasks,
  aws_efs as efs,
  aws_logs as logs,
  Duration,
  RemovalPolicy,
  aws_lambda as lambda
} from 'aws-cdk-lib';
import { Platform } from 'aws-cdk-lib/aws-ecr-assets';
import { Runtime } from 'aws-cdk-lib/aws-lambda';
import { Construct } from 'constructs';
import { IToolConstruct } from '../../common/tool-construct';
import {PromptfooConstructUI} from './promptfoo-ui';

/**
 * Properties for the PromptfooConstruct
 */
export interface PromptfooConstructProps {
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

  alb?: string; // Replace with the correct type or interface for the load balancer DNS name

  /**
   * CloudWatch log group for logging
   */
  logGroup?: logs.ILogGroup;
}

/**
 * A CDK construct that creates resources for the promptfoo evaluation tool
 */
export class PromptfooConstruct extends Construct implements IToolConstruct {
  /**
   * The Step Functions task for running the promptfoo evaluation
   */
  public readonly evaluationTask: sfn_tasks.EcsRunTask;

  public readonly evaluationLambda: sfn_tasks.LambdaInvoke;
  
  /**
   * Returns the complete evaluation chain that can be used in a Step Functions state machine
   */
  public getEvaluationChain(): sfn.IChainable {
    return sfn.Chain.start(this.evaluationLambda).next(this.evaluationTask);
  }

  /**
   * The EFS access point
   */
  public readonly accessPoint: efs.AccessPoint;

  /**
   * The Fargate service running the promptfoo container
   */
  public readonly service: ecs.FargateService;
  
  /**
   * Returns whether this tool has a UI component
   */
  public hasUI(): boolean {
    return true;
  }
  
  /**
   * Creates and returns the UI service for this tool
   */
  public createUIService(
    scope: Construct,
    id: string,
    props: PromptfooConstructProps
  ): ecs.FargateService {
    // Create a new instance of PromptfooConstructUI
    const uiConstruct = new PromptfooConstructUI(scope, id, {
      vpc: props.vpc,
      cluster: props.cluster,
      inputBucket: props.inputBucket,
      outputBucket: props.outputBucket,
      taskRole: props.taskRole,
      executionRole: props.executionRole,
      alb: props.alb,
      logGroup: props.logGroup
    });
    return uiConstruct.service;
  }

  constructor(scope: Construct, id: string, props: PromptfooConstructProps) {
    super(scope, id);

    const ecsSecurityGroup = new ec2.SecurityGroup(this, 'EcsSecurityGroup', {
      vpc: props.vpc,
      description: 'Security group for ECS tasks',
      allowAllOutbound: true,
    });

    // Create the task definition for promptfoo evaluation
    const promptfooTaskDefinition = new ecs.FargateTaskDefinition(this, 'PromptfooEvaluationTask', {
      memoryLimitMiB: 4096,
      cpu: 2048,
      taskRole: props.taskRole,
      executionRole: props.executionRole,
    });

    // Add EFS volume to task definition
    const volumeName = 'promptfoo-data';

    // Add container to the task definition
    const promptfooContainer = promptfooTaskDefinition.addContainer('PromptfooEvaluationContainer', {
      image: ecs.ContainerImage.fromAsset('./tools/promptfoo/container/eval-task', {
        platform: Platform.LINUX_AMD64,
      }),
      logging: ecs.LogDrivers.awsLogs({
        streamPrefix: 'promptfoo-evaluation',
        logGroup: props.logGroup,
      }),
      environment: {
        'TOOL_CHOICE': 'promptfoo',
        'SCRIPT_PATH': '/home/promptfoo/.promptfoo/default-promptfoo.yaml',
      },
      linuxParameters: new ecs.LinuxParameters(this, 'LinuxParameters', {
        initProcessEnabled: true,
      }),
      user: '1000:1000', // Run the container as uid 1000 and gid 1000
    });

    props.inputBucket.grantRead(promptfooTaskDefinition.taskRole);
    props.outputBucket.grantWrite(promptfooTaskDefinition.taskRole);

    // Lambda layer for PyYAML
    const layer = new lambda.LayerVersion(this, 'PyYAMLLayer', {
      code: lambda.Code.fromAsset('tools/promptfoo/construct/pyyaml-layer.zip'),
      compatibleRuntimes: [lambda.Runtime.PYTHON_3_8],
    });

    // Lambda function to create the promptfoo.yml file
    const fn = new lambda.Function(this, 'CreatePromptfooYml', {
      runtime: Runtime.PYTHON_3_8, // Specify the Python runtime
      handler: 'create-default-promptfoo.lambda_handler', // Specify the handler function in the Python file
      code: lambda.Code.fromAsset('./tools/promptfoo/container'), // Path to the directory containing the Python script
      layers: [layer], // Add the layer here
      timeout: Duration.minutes(5), // Set an appropriate timeout
      memorySize: 256, // Set memory size
    });

    // Grant the Lambda function permissions to access the S3 buckets
    props.inputBucket.grantRead(fn);
    props.outputBucket.grantWrite(fn);

    console.log("printing props.alb" + props.alb);

    // Add the Lambda function as a Step Functions task
    this.evaluationLambda = new sfn_tasks.LambdaInvoke(this, 'CreatePromptfooYmlTask', {
      lambdaFunction: fn,
      payload: sfn.TaskInput.fromObject({
        sourceBucket: props.inputBucket.bucketName,
        sourceKey: sfn.JsonPath.stringAt('$.taskResult.outputPath'), // Pass the resolved key dynamically
        destinationBucket: props.outputBucket.bucketName,
        destinationKey: 'promptfoo/default-promptfoo.yaml',
        apiBaseUrl: props.alb ?? '',
        appBaseUrl: props.alb ?? '',
        modelToEvaluate: sfn.JsonPath.stringAt('$.model_to_evaluate'),
        modelJudge: sfn.JsonPath.stringAt('$.judge_model'),
      }),
      resultPath: '$.evaluationResult',
      resultSelector: {
        // Changed this part to directly assign the parsed values
        "destination_key.$": "$.Payload.body.destination_key",
        "message.$": "$.Payload.body.message",
        "source.$": "$.Payload.body.source",
        "destination.$": "$.Payload.body.destination"
      },
    });

    // Create the Step Functions task for running the promptfoo evaluation
    this.evaluationTask = new sfn_tasks.EcsRunTask(this, 'PromptfooEvaluationStep', {
      cluster: props.cluster,
      taskDefinition: promptfooTaskDefinition,
      launchTarget: new sfn_tasks.EcsFargateLaunchTarget({
        platformVersion: ecs.FargatePlatformVersion.LATEST,
      }),
      securityGroups: [ecsSecurityGroup],
      integrationPattern: sfn.IntegrationPattern.RUN_JOB,
      containerOverrides: [
        {
          containerDefinition: promptfooContainer,
          environment: [
            {
              name: 'INPUT_BUCKET',
              value: props.inputBucket.bucketName,
            },
            {
              name: 'PROMPTFOO_FILE_KEY',
              value: sfn.JsonPath.stringAt('$.evaluationResult.destination_key'),
            },
            {
              name: 'OUTPUT_BUCKET',
              value: props.outputBucket.bucketName,
            },
            {
              name: 'S3_TRANSFORMED_PROMPT_RESPONSE',
              value: sfn.JsonPath.stringAt('$.evaluationResult.source'),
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