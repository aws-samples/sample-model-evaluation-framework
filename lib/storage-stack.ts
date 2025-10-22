import {
  aws_s3 as s3,
  RemovalPolicy
} from 'aws-cdk-lib';
import { Construct } from 'constructs';
import { NagSuppressions } from 'cdk-nag';

export interface StorageStackProps {
  // No additional props needed for now
}

export class StorageStack extends Construct {
  public readonly accessLogsBucket: s3.Bucket;
  public readonly rawPairsBucket: s3.Bucket;
  public readonly transformedPairsBucket: s3.Bucket;
  public readonly comparisonOutputBucket: s3.Bucket;
  public readonly evalRegistryBucket: s3.Bucket;

  constructor(scope: Construct, id: string, props?: StorageStackProps) {
    super(scope, id);

    // Create access logs bucket first (Fix for AwsSolutions-S1 and AwsSolutions-S10)
    this.accessLogsBucket = new s3.Bucket(this, "AccessLogsBucket", {
      removalPolicy: RemovalPolicy.DESTROY,
      autoDeleteObjects: true,
      encryption: s3.BucketEncryption.S3_MANAGED,
      enforceSSL: true,
      blockPublicAccess: s3.BlockPublicAccess.BLOCK_ALL
    });

    this.rawPairsBucket = new s3.Bucket(this, "RawPromptResponsePairs", {
      removalPolicy: RemovalPolicy.DESTROY,
      autoDeleteObjects: true,
      eventBridgeEnabled: true,  // Enable EventBridge notifications
      serverAccessLogsBucket: this.accessLogsBucket,
      serverAccessLogsPrefix: "raw-pairs-logs/",
      encryption: s3.BucketEncryption.S3_MANAGED,
      enforceSSL: true,
      blockPublicAccess: s3.BlockPublicAccess.BLOCK_ALL
    });

    this.transformedPairsBucket = new s3.Bucket(this, "TransformedPromptResponsePairs", {
      removalPolicy: RemovalPolicy.DESTROY,
      autoDeleteObjects: true,
      serverAccessLogsBucket: this.accessLogsBucket,
      serverAccessLogsPrefix: "transformed-pairs-logs/",
      encryption: s3.BucketEncryption.S3_MANAGED,
      enforceSSL: true,
      blockPublicAccess: s3.BlockPublicAccess.BLOCK_ALL
    });

    this.comparisonOutputBucket = new s3.Bucket(this, "ComparisonOutput", {
      removalPolicy: RemovalPolicy.DESTROY,
      autoDeleteObjects: true,
      serverAccessLogsBucket: this.accessLogsBucket,
      serverAccessLogsPrefix: "comparison-output-logs/",
      encryption: s3.BucketEncryption.S3_MANAGED,
      enforceSSL: true,
      blockPublicAccess: s3.BlockPublicAccess.BLOCK_ALL
    });

    this.evalRegistryBucket = new s3.Bucket(this, "EvalToolRegistry", {
      removalPolicy: RemovalPolicy.DESTROY,
      autoDeleteObjects: true,
      serverAccessLogsBucket: this.accessLogsBucket,
      serverAccessLogsPrefix: "eval-registry-logs/",
      encryption: s3.BucketEncryption.S3_MANAGED,
      enforceSSL: true,
      blockPublicAccess: s3.BlockPublicAccess.BLOCK_ALL
    });

    // Add cdk-nag suppressions for bucket notifications handler (automatically created by CDK)
    // This handler is created when eventBridgeEnabled is set to true on S3 buckets
    // Note: Since this is now a Construct, we need to apply suppressions to the parent stack
    NagSuppressions.addResourceSuppressions(this, [
      {
        id: 'AwsSolutions-IAM4',
        reason: 'The BucketNotificationsHandler Lambda function uses the AWS managed policy AWSLambdaBasicExecutionRole which is the standard and recommended policy for Lambda execution. This is automatically created by CDK for S3 EventBridge integration.',
        appliesTo: ['Policy::arn:<AWS::Partition>:iam::aws:policy/service-role/AWSLambdaBasicExecutionRole']
      },
      {
        id: 'AwsSolutions-IAM5',
        reason: 'The BucketNotificationsHandler Lambda function requires wildcard permissions for S3 operations because it needs to manage bucket notifications for dynamically created buckets. This is automatically created by CDK and follows AWS best practices for S3 EventBridge integration.',
        appliesTo: ['Resource::*']
      }
    ]);
  }
}