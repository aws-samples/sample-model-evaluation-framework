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
import { Stack } from 'aws-cdk-lib';

/**
 * Properties for the PromptfooConstruct
 */
export interface PromptfooConstructUIProps {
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
export class PromptfooConstructUI extends Construct {
  /**
   * The Step Functions task for running the promptfoo evaluation
   */
  /**
   * The Step Functions task for running the promptfoo evaluation
   */  
  
  /**
   * The EFS file system for persistent storage
   */
  public readonly fileSystem: efs.FileSystem;
  
  /**
   * The EFS access point
   */
  public readonly accessPoint: efs.AccessPoint;
  
  /**
   * The Fargate service running the promptfoo container
   */
  public readonly service: ecs.FargateService;

  constructor(scope: Construct, id: string, props: PromptfooConstructUIProps) {
    super(scope, id);
    
    // Create security groups for EFS and ECS
    const efsSecurityGroup = new ec2.SecurityGroup(this, 'EfsSecurityGroup', {
      vpc: props.vpc,
      description: 'Allow EFS access from ECS tasks',
      allowAllOutbound: true,
    });
    
    const ecsSecurityGroup = new ec2.SecurityGroup(this, 'EcsSecurityGroup', {
      vpc: props.vpc,
      description: 'Security group for ECS tasks',
      allowAllOutbound: true,
    });
    
    // Allow ECS security group to access EFS
    efsSecurityGroup.addIngressRule(
      ecsSecurityGroup,
      ec2.Port.tcp(2049),
      'Allow ECS tasks to access EFS'
    );
    
    // Create an EFS file system
    this.fileSystem = new efs.FileSystem(this, 'PromptfooFileSystem-UI', {
      vpc: props.vpc,
      performanceMode: efs.PerformanceMode.GENERAL_PURPOSE,
      securityGroup: efsSecurityGroup,
      removalPolicy: RemovalPolicy.DESTROY,
      // Remove vpcSubnets to let CDK create mount targets in all subnets
    });
    
    // Create an access point for the EFS file system
    this.accessPoint = this.fileSystem.addAccessPoint('PromptfooEfsAccessPoint', {
      path: '/',
      createAcl: {
        ownerGid: '1000',
        ownerUid: '1000',
        permissions: '755',
      },
      posixUser: {
        gid: '1000',
        uid: '1000',
      },
    });
    
    // Create a policy for EFS access
    const efsPolicy = new iam.PolicyStatement({
      actions: [
        'elasticfilesystem:ClientMount',
        'elasticfilesystem:ClientWrite',
        'elasticfilesystem:ClientRootAccess',
      ],
      resources: [this.fileSystem.fileSystemArn],
    });
    
    // Create a policy document with the EFS policy
    const policyDocument = new iam.PolicyDocument({
      statements: [efsPolicy],
    });
    
    // Attach the policy to the task role
    new iam.ManagedPolicy(this, 'EFSAccessPolicy', {
      document: policyDocument,
      roles: [props.taskRole as iam.Role],
    });

    // Add EFS volume to task definition
    const volumeName = 'promptfoo-ui-volume';

    // Create a task definition for the promptfoo UI service
    const uiTaskDefinition = new ecs.FargateTaskDefinition(this, 'PromptfooUITask', {
      memoryLimitMiB: 2048,
      cpu: 1024,
      taskRole: props.taskRole,
      executionRole: props.executionRole,
    });
    
    // Add EFS volume to UI task definition
    uiTaskDefinition.addVolume({
      name: volumeName,
      efsVolumeConfiguration: {
        fileSystemId: this.fileSystem.fileSystemId,
        transitEncryption: 'ENABLED',
        authorizationConfig: {
          accessPointId: this.accessPoint.accessPointId,
          iam: 'ENABLED',
        },
      },
    });
    
    // Add container to the UI task definition
    const uiContainer = uiTaskDefinition.addContainer('PromptfooUIContainer', {
      image: ecs.ContainerImage.fromAsset('./tools/promptfoo/container', {
        platform: Platform.LINUX_AMD64,
      }),
      logging: ecs.LogDrivers.awsLogs({
        streamPrefix: 'promptfoo-ui',
        logGroup: props.logGroup,
      }),
      environment: {
        'TOOL_CHOICE': 'promptfoo',
        'CONFIG_BUCKET': props.outputBucket.bucketName,
      },
      portMappings: [{ containerPort: 3000 }],
      user: '1000:1000', // Run the container as uid 1000 and gid 1000
    });
    
    // Mount EFS volume to UI container
    uiContainer.addMountPoints({
      containerPath: '/home/promptfoo/.promptfoo',
      sourceVolume: volumeName,
      readOnly: false,
    });
    
    // Create a service for the promptfoo UI
    this.service = new ecs.FargateService(this, 'PromptfooUIService', {
      cluster: props.cluster,
      taskDefinition: uiTaskDefinition,
      desiredCount: 1,
      securityGroups: [ecsSecurityGroup],
      assignPublicIp: true,
      vpcSubnets: {
        subnetType: ec2.SubnetType.PUBLIC,
      },
    });
  }
}