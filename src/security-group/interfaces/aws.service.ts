import { Injectable } from '@nestjs/common';
import {
  EC2Client,
  DescribeSecurityGroupsCommand,
  AuthorizeSecurityGroupEgressCommand,
  RevokeSecurityGroupEgressCommand,
  IpPermission,
} from '@aws-sdk/client-ec2';
import { STSClient, GetCallerIdentityCommand } from '@aws-sdk/client-sts';

export interface SecurityGroupDetails {
  groupId: string;
  groupName: string;
  description: string;
  vpcId: string;
  egressRules: IpPermission[];
}

@Injectable()
export class AwsService {
  private ec2Client: EC2Client | null = null;
  private stsClient: STSClient | null = null;
  private currentRegion: string = 'us-west-2';

  setRegion(region: string): void {
    if (this.currentRegion !== region) {
      this.currentRegion = region;
      this.ec2Client = null; // Reset client for new region
    }
  }

  private getEc2Client(): EC2Client {
    if (!this.ec2Client) {
      this.ec2Client = new EC2Client({ region: this.currentRegion });
    }
    return this.ec2Client;
  }

  private getStsClient(): STSClient {
    if (!this.stsClient) {
      this.stsClient = new STSClient({ region: this.currentRegion });
    }
    return this.stsClient;
  }

  async validateCredentials(): Promise<{ valid: boolean; identity?: string; error?: string }> {
    try {
      const command = new GetCallerIdentityCommand({});
      const response = await this.getStsClient().send(command);
      return { valid: true, identity: response.Arn };
    } catch (error) {
      return { valid: false, error: (error as Error).message };
    }
  }

  async getSecurityGroup(sgId: string): Promise<SecurityGroupDetails | null> {
    try {
      const command = new DescribeSecurityGroupsCommand({
        GroupIds: [sgId],
      });
      const response = await this.getEc2Client().send(command);

      if (!response.SecurityGroups || response.SecurityGroups.length === 0) {
        return null;
      }

      const sg = response.SecurityGroups[0];
      return {
        groupId: sg.GroupId || '',
        groupName: sg.GroupName || '',
        description: sg.Description || '',
        vpcId: sg.VpcId || '',
        egressRules: sg.IpPermissionsEgress || [],
      };
    } catch (error) {
      const errorCode = (error as any).name;
      if (errorCode === 'InvalidGroup.NotFound') {
        return null;
      }
      throw error;
    }
  }

  async revokeEgressRules(sgId: string, rules: IpPermission[]): Promise<boolean> {
    if (rules.length === 0) return true;

    try {
      const command = new RevokeSecurityGroupEgressCommand({
        GroupId: sgId,
        IpPermissions: rules,
      });
      await this.getEc2Client().send(command);
      return true;
    } catch (error) {
      console.error(`Error revoking rules for ${sgId}:`, (error as Error).message);
      return false;
    }
  }

  async authorizeEgressRule(
    sgId: string,
    cidr: string,
    port: number,
    protocol: string,
    description: string,
  ): Promise<{ success: boolean; duplicate?: boolean; error?: string }> {
    try {
      const ipPermission: IpPermission = {
        IpProtocol: protocol,
        FromPort: port,
        ToPort: port,
        IpRanges: [{ CidrIp: cidr, Description: description }],
      };

      const command = new AuthorizeSecurityGroupEgressCommand({
        GroupId: sgId,
        IpPermissions: [ipPermission],
      });

      await this.getEc2Client().send(command);
      return { success: true };
    } catch (error) {
      const errorMessage = (error as Error).message;
      if (errorMessage.includes('InvalidPermission.Duplicate')) {
        return { success: true, duplicate: true };
      }
      return { success: false, error: errorMessage };
    }
  }
}
