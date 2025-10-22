#!/usr/bin/env node
import 'source-map-support/register';
import * as cdk from 'aws-cdk-lib';
// Import the refactored stack instead of the original
import { ModelEvalStack } from '../lib/model-eval-stack-main';
import { AwsSolutionsChecks, NagSuppressions, NagReportFormat } from 'cdk-nag';

const app = new cdk.App();

// Get tool and provider from context
const tool = app.node.tryGetContext('tool') || 'promptfoo';
const llmProvider = app.node.tryGetContext('llm_provider') || 'openai';

// Create stack name with parameters
const stackName = `modelevalstack-${tool.toLowerCase()}-${llmProvider.toLowerCase()}`;

// Create the stack
const stack = new ModelEvalStack(app, stackName, {
  env: {
    account: app.node.tryGetContext('account') || process.env.CDK_DEFAULT_ACCOUNT,
    region: app.node.tryGetContext('region') || process.env.CDK_DEFAULT_REGION
  }
});

// Add CDK Nag to check for security issues and best practices
cdk.Aspects.of(app).add(new AwsSolutionsChecks({
  verbose: true,
  reports: true,
  reportFormats: [NagReportFormat.CSV]
}));

// Add any specific suppressions if needed
// Add specific suppressions for issues that cannot be fixed or are acceptable risks
NagSuppressions.addStackSuppressions(stack, [
  { id: 'AwsSolutions-IAM4', reason: 'Managed policies are used for service integration with AWS services' },
  { id: 'AwsSolutions-IAM5', reason: 'IAM roles require wildcard permissions for specific service actions' },
  { id: 'AwsSolutions-L1', reason: 'Lambda functions use the latest available runtime at time of development' },
  { id: 'AwsSolutions-ECS2', reason: 'Environment variables are required for container configuration and do not contain sensitive data' },
  { id: 'CdkNagValidationFailure', reason: 'Suppressing validation failures due to intrinsic functions' },
  { id: 'AwsSolutions-EC23', reason: 'Security groups need public access for demo purposes' },
]);

// Note: We're using stack-level suppressions instead of resource-specific suppressions
// because the resource paths are not known until after synthesis

app.synth();