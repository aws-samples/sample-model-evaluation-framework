import {
  aws_iam as iam,
  aws_s3 as s3
} from 'aws-cdk-lib';
import { Construct } from 'constructs';
import { NagSuppressions } from 'cdk-nag';

export interface IamStackProps {
  rawPairsBucket: s3.Bucket;
  transformedPairsBucket: s3.Bucket;
  comparisonOutputBucket: s3.Bucket;
  evalRegistryBucket: s3.Bucket;
}

export class IamStack extends Construct {
  public readonly executionRole: iam.Role;
  public readonly taskRole: iam.Role;
  public readonly albRole: iam.Role;

  constructor(scope: Construct, id: string, props: IamStackProps) {
    super(scope, id);

    // Create ECS Execution Role (needed for pulling images, etc.)
    this.executionRole = new iam.Role(this, "ECSExecutionRole", {
      assumedBy: new iam.ServicePrincipal("ecs-tasks.amazonaws.com"),
      managedPolicies: [
        iam.ManagedPolicy.fromAwsManagedPolicyName("service-role/AmazonECSTaskExecutionRolePolicy")
      ]
    });

    // Add cdk-nag suppression for AWS managed policy usage
    // The AmazonECSTaskExecutionRolePolicy is the standard AWS-recommended managed policy
    // for ECS task execution roles and provides the minimum required permissions
    NagSuppressions.addResourceSuppressions(this.executionRole, [
      {
        id: 'AwsSolutions-IAM4',
        reason: 'Using AWS managed policy AmazonECSTaskExecutionRolePolicy which is the standard and recommended policy for ECS task execution. This policy provides the minimum required permissions for ECS tasks to pull container images from ECR and write logs to CloudWatch.',
        appliesTo: ['Policy::arn:<AWS::Partition>:iam::aws:policy/service-role/AmazonECSTaskExecutionRolePolicy']
      }
    ]);

    // Add CloudWatch logging permissions to execution role
    this.executionRole.addToPolicy(new iam.PolicyStatement({
      actions: [
        "logs:CreateLogGroup",
        "logs:CreateLogStream",
        "logs:PutLogEvents",
        "logs:DescribeLogGroups",
        "logs:DescribeLogStreams"
      ],
      resources: ["*"]
    }));

    // Add cdk-nag suppression for ECS execution role DefaultPolicy
    const executionRoleDefaultPolicy = this.executionRole.node.findChild('DefaultPolicy');
    if (executionRoleDefaultPolicy) {
      NagSuppressions.addResourceSuppressions(executionRoleDefaultPolicy, [
        {
          id: 'AwsSolutions-IAM5',
          reason: 'CloudWatch logging permissions require wildcard resources because log group and stream names are dynamically generated at runtime. This is the standard pattern for ECS task logging and cannot be restricted to specific resource ARNs.',
          appliesTo: ['Resource::*']
        }
      ]);
    }

    // Create ECS Task Role with necessary permissions
    this.taskRole = new iam.Role(this, "ECSTaskRole", {
      assumedBy: new iam.CompositePrincipal(
        new iam.ServicePrincipal("ecs-tasks.amazonaws.com"),
        new iam.ServicePrincipal("bedrock.amazonaws.com")
      )
    });

    // Add Step Functions permissions to task role
    this.taskRole.addToPolicy(new iam.PolicyStatement({
      actions: [
        "states:SendTaskSuccess",
        "states:SendTaskFailure",
        "states:SendTaskHeartbeat"
      ],
      resources: ["*"]
    }));


    // Add S3 permissions to task role
    this.taskRole.addToPolicy(new iam.PolicyStatement({
      actions: [
        "s3:GetObject",
        "s3:PutObject",
        "s3:ListBucket"
      ],
      resources: [
        props.rawPairsBucket.arnForObjects("*"),
        props.rawPairsBucket.bucketArn,
        props.transformedPairsBucket.arnForObjects("*"),
        props.transformedPairsBucket.bucketArn,
        props.comparisonOutputBucket.arnForObjects("*"),
        props.comparisonOutputBucket.bucketArn,
        props.evalRegistryBucket.arnForObjects("*"),
        props.evalRegistryBucket.bucketArn
      ]
    }));

    // Add Bedrock permissions for model invocation and evaluation jobs
    this.taskRole.addToPolicy(new iam.PolicyStatement({
      actions: [
        "bedrock:InvokeModel",
        "bedrock:InvokeModelWithResponseStream",
        "bedrock:ListFoundationModels",
        "bedrock:GetFoundationModel",
        "bedrock:ListCustomModels",
        "bedrock:GetCustomModel",
        "bedrock:CreateEvaluationJob",
        "bedrock:GetEvaluationJob",
        "bedrock:ListEvaluationJobs",
        "bedrock:StopEvaluationJob",
        "bedrock:TagResource"
      ],
      resources: ["*"]
    }));

    // Add IAM permissions for passing roles to Bedrock
    this.taskRole.addToPolicy(new iam.PolicyStatement({
      actions: [
        "iam:PassRole"
      ],
      resources: ["*"],
      conditions: {
        "StringEquals": {
          "iam:PassedToService": "bedrock.amazonaws.com"
        }
      }
    }));

    // Add EC2 permissions for ECS tasks
    this.taskRole.addToPolicy(new iam.PolicyStatement({
      actions: [
        "ec2:DescribeSubnets",
        "ec2:DescribeSecurityGroups",
        "elasticloadbalancing:DescribeTargetGroups",
        "elasticloadbalancing:DescribeLoadBalancers"
      ],
      resources: ["*"]
    }));

    // Add CloudWatch logging permissions to task role
    this.taskRole.addToPolicy(new iam.PolicyStatement({
      actions: [
        "logs:CreateLogGroup",
        "logs:CreateLogStream",
        "logs:PutLogEvents",
        "logs:DescribeLogGroups",
        "logs:DescribeLogStreams"
      ],
      resources: ["*"]
    }));

    // Grant bucket permissions to task role
    for (const bucket of [props.rawPairsBucket, props.transformedPairsBucket, props.comparisonOutputBucket, props.evalRegistryBucket]) {
      bucket.grantReadWrite(this.taskRole);
    }

    // Add comprehensive cdk-nag suppressions for task role DefaultPolicy
    const taskRoleDefaultPolicy = this.taskRole.node.findChild('DefaultPolicy');
    if (taskRoleDefaultPolicy) {
      NagSuppressions.addResourceSuppressions(taskRoleDefaultPolicy, [
        {
          id: 'AwsSolutions-IAM5',
          reason: 'Bedrock model invocation requires wildcard resources because model ARNs vary by region and model type, and new models are frequently added. This is the standard pattern recommended by AWS for Bedrock access.',
          appliesTo: ['Resource::*']
        },
        {
          id: 'AwsSolutions-IAM5',
          reason: 'S3 wildcard actions (Abort*, DeleteObject*, GetBucket*, GetObject*, List*) are required for dynamic S3 operations where object keys are generated at runtime during evaluation workflows.',
          appliesTo: [
            'Action::s3:Abort*',
            'Action::s3:DeleteObject*',
            'Action::s3:GetBucket*',
            'Action::s3:GetObject*',
            'Action::s3:List*'
          ]
        },
        {
          id: 'AwsSolutions-IAM5',
          reason: 'S3 bucket object wildcard permissions are required because evaluation data files have dynamic names and paths that cannot be predicted at deployment time. The bucket.grantReadWrite() method automatically creates these permissions with specific bucket ARN patterns.',
          appliesTo: [
            'Resource::<ComparisonOutput6E4EDA74.Arn>/*',
            'Resource::<EvalToolRegistry05903D09.Arn>/*',
            'Resource::<RawPromptResponsePairsF0D4ADD7.Arn>/*',
            'Resource::<TransformedPromptResponsePairs12BC309F.Arn>/*'
          ]
        }
      ]);
    }


    // Create ALB Role
    this.albRole = new iam.Role(this, "ALBRole", {
      assumedBy: new iam.ServicePrincipal("elasticloadbalancing.amazonaws.com")
    });

    this.albRole.addToPolicy(new iam.PolicyStatement({
      actions: [
        "ec2:DescribeInstances",
        "ec2:DescribeSubnets",
        "ec2:DescribeSecurityGroups",
        "ec2:DescribeTags"
      ],
      resources: ["*"]
    }));

    // Add cdk-nag suppression for ALB role DefaultPolicy
    const albRoleDefaultPolicy = this.albRole.node.findChild('DefaultPolicy');
    if (albRoleDefaultPolicy) {
      NagSuppressions.addResourceSuppressions(albRoleDefaultPolicy, [
        {
          id: 'AwsSolutions-IAM5',
          reason: 'ALB service role requires wildcard permissions for EC2 describe operations because it needs to discover and describe EC2 resources across the VPC dynamically. These are read-only operations required for ALB functionality.',
          appliesTo: ['Resource::*']
        }
      ]);
    }
  }
}