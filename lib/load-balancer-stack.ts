import {
  aws_elasticloadbalancingv2 as elbv2,
  aws_ec2 as ec2,
  aws_s3 as s3,
  aws_ecs as ecs,
  Duration,
  CfnOutput
} from 'aws-cdk-lib';
import { Construct } from 'constructs';
import { StringParameter } from 'aws-cdk-lib/aws-ssm';
import { NagSuppressions } from 'cdk-nag';

export interface LoadBalancerStackProps {
  vpc: ec2.Vpc;
  albSecurityGroup: ec2.SecurityGroup;
  accessLogsBucket: s3.Bucket;
  toolChoice: string;
  defaultLlmProvider: string;
  toolHasUI: boolean;
  toolService?: ecs.FargateService;
}

export class LoadBalancerStack extends Construct {
  public readonly alb?: elbv2.ApplicationLoadBalancer;
  public readonly targetGroup?: elbv2.ApplicationTargetGroup;
  public readonly albDNS?: StringParameter;

  constructor(scope: Construct, id: string, props: LoadBalancerStackProps) {
    super(scope, id);

    // Create ALB only if the tool has a UI
    if (props.toolHasUI) {
      // Create ALB with access logs enabled (Fix for AwsSolutions-ELB2)
      this.alb = new elbv2.ApplicationLoadBalancer(this, "ModelEvalALB", {
        vpc: props.vpc,
        internetFacing: true,
        securityGroup: props.albSecurityGroup  // Use the provided security group instead of creating a new one
      });

      // Enable access logs for the ALB (Fix for AwsSolutions-ELB2)
      this.alb.logAccessLogs(props.accessLogsBucket, "alb-logs");

      // Add cdk-nag suppression for ALB security group allowing 0.0.0.0/0 access
      // The suppression needs to be on the ALB itself since it references the security group
      NagSuppressions.addResourceSuppressions(this.alb, [
        {
          id: 'AwsSolutions-EC23',
          reason: 'ALB needs to accept traffic from internet for public web application access. This is a demo/development environment where public access is required for testing and demonstration purposes.'
        }
      ]);

      // Create target group
      this.targetGroup = new elbv2.ApplicationTargetGroup(this, `${this.capitalizeFirstLetter(props.toolChoice)}TargetGroup`, {
        vpc: props.vpc,
        port: 3000,
        protocol: elbv2.ApplicationProtocol.HTTP,
        targetType: elbv2.TargetType.IP,
        healthCheck: {
          path: "/",
          interval: Duration.seconds(30),
          timeout: Duration.seconds(5),
          healthyHttpCodes: "200-499"
        }
      });

      // Create listener
      const listener = this.alb.addListener("Listener", {
        port: 80,
        defaultAction: elbv2.ListenerAction.forward([this.targetGroup])
      });

      // Add the service to the target group if it exists
      if (props.toolService && this.targetGroup) {
        this.targetGroup.addTarget(props.toolService);
      }

      // Store the ALB DNS in SSM Parameter Store
      this.albDNS = new StringParameter(this, "ALBDNS", {
        parameterName: `/model-eval/${props.toolChoice}/${props.defaultLlmProvider}/alb-dns`,
        stringValue: this.alb.loadBalancerDnsName
      });

      // Output the ALB DNS name
      new CfnOutput(this, "LoadBalancerDNS", {
        value: this.alb.loadBalancerDnsName,
        description: `DNS name of the ALB for ${props.toolChoice} UI`
      });
    }
  }

  // Helper method to capitalize the first letter of a string
  private capitalizeFirstLetter(str: string): string {
    return str.charAt(0).toUpperCase() + str.slice(1);
  }
}