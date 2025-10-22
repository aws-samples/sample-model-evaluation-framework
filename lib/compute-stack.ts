import {
  aws_ecs as ecs,
  aws_ec2 as ec2,
  aws_iam as iam,
  aws_logs as logs,
  aws_s3 as s3,
  RemovalPolicy
} from 'aws-cdk-lib';
import { Construct } from 'constructs';
import { Platform } from 'aws-cdk-lib/aws-ecr-assets';

export interface ComputeStackProps {
  vpc: ec2.Vpc;
  containerSecurityGroup: ec2.SecurityGroup;
  taskRole: iam.Role;
  executionRole: iam.Role;
  evalRegistryBucket: s3.Bucket;
  comparisonOutputBucket: s3.Bucket;
  toolChoice: string;
  logGroup: logs.LogGroup;
}

export class ComputeStack extends Construct {
  public readonly cluster: ecs.Cluster;
  public readonly promptTransformer: ecs.FargateTaskDefinition;
  public readonly toolContainerTask?: ecs.FargateTaskDefinition;
  public readonly toolService?: ecs.FargateService;
  public readonly logGroup: logs.LogGroup;

  constructor(scope: Construct, id: string, props: ComputeStackProps) {
    super(scope, id);

    // Use the passed log group
    this.logGroup = props.logGroup;

    // Create ECS Cluster with Container Insights enabled (Fix for AwsSolutions-ECS4)
    this.cluster = new ecs.Cluster(this, "ModelEvalCluster", {
      vpc: props.vpc,
      containerInsights: true
    });

    // Create ECS Task Definition for prompt transformer
    this.promptTransformer = new ecs.FargateTaskDefinition(this, "PromptTransformerTask", {
      memoryLimitMiB: 2048,
      cpu: 1024,
      taskRole: props.taskRole,
      executionRole: props.executionRole,
      runtimePlatform: {
        cpuArchitecture: ecs.CpuArchitecture.X86_64,
        operatingSystemFamily: ecs.OperatingSystemFamily.LINUX
      }
    });

    // Use Docker image from asset
    this.promptTransformer.addContainer("PromptTransformer", {
      image: ecs.ContainerImage.fromAsset("./prompt-transformer", {
        platform: Platform.LINUX_AMD64,
        buildArgs: {
          // Add a timestamp to force rebuild
          CACHE_BUST: new Date().getTime().toString()
        }
      }),
      logging: ecs.LogDrivers.awsLogs({
        streamPrefix: "prompt-transformer",
        logGroup: this.logGroup
      })
    });

    // Create tool-specific container task and service based on tool choice
    if (props.toolChoice === "bedrock-eval") {
      // For bedrock-eval, create a minimal service with 0 desired count (won't actually run)
      this.toolContainerTask = new ecs.FargateTaskDefinition(this, `${this.capitalizeFirstLetter(props.toolChoice)}DummyTask`, {
        memoryLimitMiB: 512,
        cpu: 256,
        taskRole: props.taskRole,
        executionRole: props.executionRole
      });

      // Add a minimal container to the task definition
      const toolContainer = this.toolContainerTask.addContainer(`${this.capitalizeFirstLetter(props.toolChoice)}DummyContainer`, {
        image: ecs.ContainerImage.fromRegistry('amazon/amazon-ecs-sample'),
        logging: ecs.LogDrivers.awsLogs({
          streamPrefix: `${props.toolChoice}-dummy`,
          logGroup: this.logGroup
        }),
        essential: true
      });

      // Create a minimal service with 0 desired count (won't actually run)
      this.toolService = new ecs.FargateService(this, `${this.capitalizeFirstLetter(props.toolChoice)}DummyService`, {
        cluster: this.cluster,
        taskDefinition: this.toolContainerTask,
        desiredCount: 0,  // No instances running
        securityGroups: [props.containerSecurityGroup],
        assignPublicIp: true
      });
    } else if (props.toolChoice !== "promptfoo") {
      // For other tools, create a standard container task
      this.toolContainerTask = new ecs.FargateTaskDefinition(this, `${this.capitalizeFirstLetter(props.toolChoice)}ContainerTask`, {
        memoryLimitMiB: 2048,
        cpu: 1024,
        taskRole: props.taskRole,
        executionRole: props.executionRole
      });

      // Add the container to the task definition using Docker image from asset
      const toolContainer = this.toolContainerTask.addContainer(`${this.capitalizeFirstLetter(props.toolChoice)}Container`, {
        image: ecs.ContainerImage.fromAsset(`./tools/${props.toolChoice}/container`, {
          buildArgs: {
            // Add a timestamp to force rebuild
            CACHE_BUST: new Date().getTime().toString()
          }
        }),
        logging: ecs.LogDrivers.awsLogs({
          streamPrefix: `${props.toolChoice}-container`,
          logGroup: this.logGroup
        }),
        environment: {
          "TOOL_CHOICE": props.toolChoice,
          "CONFIG_BUCKET": props.evalRegistryBucket.bucketName,
          "OUTPUT_BUCKET": props.comparisonOutputBucket.bucketName
        },
        portMappings: [{ containerPort: 3000 }]
      });

      // Create a service for the tool container (always running)
      this.toolService = new ecs.FargateService(this, `${this.capitalizeFirstLetter(props.toolChoice)}Service`, {
        cluster: this.cluster,
        taskDefinition: this.toolContainerTask,
        desiredCount: 1,
        securityGroups: [props.containerSecurityGroup],
        assignPublicIp: true
      });
    }
  }

  // Helper method to capitalize the first letter of a string
  private capitalizeFirstLetter(str: string): string {
    return str.charAt(0).toUpperCase() + str.slice(1);
  }
}