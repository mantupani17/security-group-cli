import { Injectable } from '@nestjs/common';
import * as fs from 'fs';
import * as path from 'path';
import { ConfigLoaderService } from './config-loader.service';
import { AwsService } from './aws.service';
import { AuditService } from './audit.service';
import { UpdateResult, BackupData } from './interfaces';

export interface ShowRulesOptions {
  env: string;
  sgName?: string;
}

export interface UpdateOptions {
  env: string;
  sgName?: string;
  dryRun: boolean;
}

@Injectable()
export class SecurityGroupService {
  constructor(
    private readonly config: ConfigLoaderService,
    private readonly aws: AwsService,
    private readonly audit: AuditService,
  ) {}

  private formatTimestamp(): string {
    const now = new Date();
    return now.toISOString().replace(/[:.]/g, '-').slice(0, 19);
  }

  private ensureDirectory(dirPath: string): void {
    if (!fs.existsSync(dirPath)) {
      fs.mkdirSync(dirPath, { recursive: true });
    }
  }

  async getCurrentRules(env: string, sgName: string): Promise<unknown[]> {
    const envConfig = this.config.getEnvironment(env);
    this.aws.setRegion(envConfig.region);

    const sgConfig = this.config.getSecurityGroup(env, sgName);
    const sg = await this.aws.getSecurityGroup(sgConfig.id);

    return sg?.egressRules || [];
  }

  async showRules(options: ShowRulesOptions): Promise<void> {
    const { env, sgName } = options;
    const envConfig = this.config.getEnvironment(env);
    this.aws.setRegion(envConfig.region);

    const sgNames = sgName
      ? [sgName]
      : this.config.listSecurityGroups(env);

    console.log(`\nEnvironment: ${env}`);
    console.log(`Region: ${envConfig.region}\n`);

    for (const name of sgNames) {
      const sgConfig = this.config.getSecurityGroup(env, name);
      const sg = await this.aws.getSecurityGroup(sgConfig.id);

      console.log(`\n=== Security Group: ${name} ===`);
      console.log(`ID: ${sgConfig.id}`);
      console.log(`Description: ${sgConfig.description}`);

      if (!sg) {
        console.log('  Status: NOT FOUND');
        continue;
      }

      const rules = sg.egressRules;
      if (rules.length === 0) {
        console.log('  Egress Rules: (none)');
        continue;
      }

      console.log('\n  Egress Rules:');
      for (const rule of rules) {
        const protocol = rule.IpProtocol || 'all';
        const fromPort = rule.FromPort ?? 'all';
        const toPort = rule.ToPort ?? 'all';
        const portStr = fromPort === toPort ? `${fromPort}` : `${fromPort}-${toPort}`;

        for (const ipRange of rule.IpRanges || []) {
          const cidr = ipRange.CidrIp || 'N/A';
          const desc = ipRange.Description || '';
          console.log(`    • ${cidr}:${portStr}/${protocol} (${desc})`);
        }
      }
    }
  }

  async removeAllEgressRules(
    sgId: string,
    dryRun: boolean,
  ): Promise<number> {
    const sg = await this.aws.getSecurityGroup(sgId);
    if (!sg) return 0;

    const rules = sg.egressRules;
    if (rules.length === 0) {
      console.log('  ℹ No existing egress rules to remove');
      return 0;
    }

    console.log(`  🗑  Removing ${rules.length} existing egress rules...`);

    if (dryRun) {
      console.log(`  [DRY-RUN] Would remove ${rules.length} rules`);
      return rules.length;
    }

    const success = await this.aws.revokeEgressRules(sgId, rules);
    if (success) {
      this.audit.log('remove_egress_rules', sgId, { rulesRemoved: rules.length });
      console.log(`  ✓ Removed ${rules.length} rules`);
    }

    return success ? rules.length : 0;
  }

  async addEgressRule(
    sgId: string,
    cidr: string,
    port: number,
    protocol: string,
    description: string,
    dryRun: boolean,
  ): Promise<boolean> {
    if (dryRun) {
      console.log(`    [DRY-RUN] Would add: ${cidr}:${port}/${protocol}`);
      return true;
    }

    const result = await this.aws.authorizeEgressRule(
      sgId,
      cidr,
      port,
      protocol,
      description,
    );

    if (result.success) {
      if (result.duplicate) {
        console.log(`    ℹ Already exists: ${cidr}:${port}/${protocol}`);
      } else {
        this.audit.log('add_egress_rule', sgId, { cidr, port, protocol, description });
        console.log(`    ✓ Added: ${cidr}:${port}/${protocol}`);
      }
      return true;
    }

    this.audit.log(
      'add_egress_rule',
      sgId,
      { cidr, port, protocol, error: result.error },
      false,
      result.error,
    );
    console.log(`    ✗ Error: ${result.error}`);
    return false;
  }

  async updateSecurityGroup(
    env: string,
    sgName: string,
    dryRun: boolean,
  ): Promise<UpdateResult> {
    const envConfig = this.config.getEnvironment(env);
    this.aws.setRegion(envConfig.region);

    const sgConfig = this.config.getSecurityGroup(env, sgName);
    const sgId = sgConfig.id;

    console.log(`\n${'='.repeat(60)}`);
    console.log(`🔐 Updating: ${sgName} (${sgId})`);
    console.log(`${'='.repeat(60)}`);

    const errors: string[] = [];

    // Verify SG exists
    const sg = await this.aws.getSecurityGroup(sgId);
    if (!sg) {
      return {
        sgId,
        sgName,
        success: false,
        rulesRemoved: 0,
        rulesAdded: 0,
        errors: ['Security group not found'],
      };
    }

    // Remove existing rules
    const rulesRemoved = await this.removeAllEgressRules(sgId, dryRun);

    // Get CIDRs and rules
    const cidrs = this.config.getCidrs();
    const rules = this.config.getRulesForSg(sgName);
    const totalRules = cidrs.length * rules.length;

    console.log(`\n  📝 Adding ${cidrs.length} CIDRs × ${rules.length} rules = ${totalRules} total`);

    // Add new rules
    let rulesAdded = 0;
    for (const cidrConfig of cidrs) {
      for (const rule of rules) {
        const description = `${rule.description} to ${cidrConfig.description}`;
        const success = await this.addEgressRule(
          sgId,
          cidrConfig.cidr,
          rule.port,
          rule.protocol,
          description,
          dryRun,
        );
        if (success) {
          rulesAdded++;
        } else {
          errors.push(`Failed to add ${cidrConfig.cidr}:${rule.port}/${rule.protocol}`);
        }
      }
    }

    const success = rulesAdded === totalRules;
    console.log(`\n  📊 Result: ${rulesAdded}/${totalRules} rules applied`);

    return {
      sgId,
      sgName,
      success,
      rulesRemoved,
      rulesAdded,
      errors,
    };
  }

  async updateAll(options: UpdateOptions): Promise<Map<string, UpdateResult>> {
    const { env, sgName, dryRun } = options;
    const results = new Map<string, UpdateResult>();

    const sgNames = sgName
      ? [sgName]
      : this.config.listSecurityGroups(env);

    for (const name of sgNames) {
      const result = await this.updateSecurityGroup(env, name, dryRun);
      results.set(name, result);
    }

    // Save audit log
    if (!dryRun) {
      const logPath = this.audit.save();
      console.log(`\nAudit log saved: ${logPath}`);
    }

    return results;
  }

  async backup(env: string, outputDir?: string): Promise<string> {
    const backupDir = outputDir || './backups';
    this.ensureDirectory(backupDir);

    const envConfig = this.config.getEnvironment(env);
    this.aws.setRegion(envConfig.region);

    const timestamp = this.formatTimestamp();
    const backupFile = path.join(backupDir, `${env}_${timestamp}.json`);

    const backupData: BackupData = {
      environment: env,
      region: envConfig.region,
      timestamp,
      securityGroups: {},
    };

    const sgNames = this.config.listSecurityGroups(env);

    for (const sgName of sgNames) {
      const sgConfig = this.config.getSecurityGroup(env, sgName);
      const sg = await this.aws.getSecurityGroup(sgConfig.id);

      backupData.securityGroups[sgName] = {
        id: sgConfig.id,
        description: sgConfig.description,
        egressRules: sg?.egressRules || [],
      };
    }

    fs.writeFileSync(backupFile, JSON.stringify(backupData, null, 2));
    console.log(`✓ Backup saved: ${backupFile}`);

    return backupFile;
  }

  async restore(
    env: string,
    backupFile: string,
    dryRun: boolean,
  ): Promise<Map<string, UpdateResult>> {
    const results = new Map<string, UpdateResult>();

    const backupContent = fs.readFileSync(backupFile, 'utf-8');
    const backupData = JSON.parse(backupContent) as BackupData;

    const envConfig = this.config.getEnvironment(env);
    this.aws.setRegion(envConfig.region);

    for (const [sgName, sgData] of Object.entries(backupData.securityGroups)) {
      const sgId = sgData.id;
      const rules = sgData.egressRules;

      console.log(`\n🔐 Restoring: ${sgName} (${sgId})`);

      // Remove current rules
      await this.removeAllEgressRules(sgId, dryRun);

      if (dryRun) {
        console.log(`  [DRY-RUN] Would restore ${rules.length} rules`);
        results.set(sgName, {
          sgId,
          sgName,
          success: true,
          rulesRemoved: 0,
          rulesAdded: rules.length,
          errors: [],
        });
        continue;
      }

      try {
        if (rules.length > 0) {
          // Need to convert back to AWS SDK format and restore
          // For now, using authorizeEgressRule for each rule
          let restored = 0;
          for (const rule of rules) {
            const ipRanges = (rule as any).IpRanges || [];
            for (const ipRange of ipRanges) {
              const result = await this.aws.authorizeEgressRule(
                sgId,
                ipRange.CidrIp,
                (rule as any).FromPort,
                (rule as any).IpProtocol,
                ipRange.Description || '',
              );
              if (result.success) restored++;
            }
          }
          console.log(`  ✓ Restored ${restored} rules`);
        }

        results.set(sgName, {
          sgId,
          sgName,
          success: true,
          rulesRemoved: 0,
          rulesAdded: rules.length,
          errors: [],
        });
      } catch (error) {
        console.log(`  ✗ Error: ${(error as Error).message}`);
        results.set(sgName, {
          sgId,
          sgName,
          success: false,
          rulesRemoved: 0,
          rulesAdded: 0,
          errors: [(error as Error).message],
        });
      }
    }

    return results;
  }
}
