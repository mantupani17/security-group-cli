import { Injectable } from '@nestjs/common';
import * as fs from 'fs';
import * as path from 'path';
import {
  EnvironmentConfig,
  RulesConfig,
  EgressRule,
  CidrConfig,
  SecurityGroupConfig,
} from './interfaces';

@Injectable()
export class ConfigLoaderService {
  private environments: Record<string, EnvironmentConfig> | null = null;
  private rules: RulesConfig | null = null;
  private configPath: string;

  constructor() {
    this.configPath = process.env.SG_CONFIG_PATH || './config';
  }

  private loadJsonFile<T>(filename: string): T {
    const filePath = path.join(this.configPath, filename);
    if (!fs.existsSync(filePath)) {
      throw new Error(`Config file not found: ${filePath}`);
    }
    const content = fs.readFileSync(filePath, 'utf-8');
    return JSON.parse(content) as T;
  }

  loadEnvironments(): Record<string, EnvironmentConfig> {
    if (!this.environments) {
      this.environments = this.loadJsonFile<Record<string, EnvironmentConfig>>(
        'environments.json',
      );
    }
    return this.environments;
  }

  loadRules(): RulesConfig {
    if (!this.rules) {
      this.rules = this.loadJsonFile<RulesConfig>('rules.json');
    }
    return this.rules;
  }

  getEnvironment(envName: string): EnvironmentConfig {
    const envs = this.loadEnvironments();
    if (!(envName in envs)) {
      const available = Object.keys(envs).join(', ');
      throw new Error(
        `Environment '${envName}' not found. Available: ${available}`,
      );
    }
    return envs[envName];
  }

  getSecurityGroup(envName: string, sgName: string): SecurityGroupConfig {
    const env = this.getEnvironment(envName);
    if (!(sgName in env.securityGroups)) {
      const available = Object.keys(env.securityGroups).join(', ');
      throw new Error(
        `Security group '${sgName}' not found. Available: ${available}`,
      );
    }
    return env.securityGroups[sgName];
  }

  getRulesForSg(sgName: string): EgressRule[] {
    const rules = this.loadRules();
    const ruleGroups = rules.sgRuleMappings[sgName] || ['common'];

    const allRules: EgressRule[] = [];
    for (const groupName of ruleGroups) {
      if (groupName in rules.egressRules) {
        allRules.push(...rules.egressRules[groupName]);
      }
    }
    return allRules;
  }

  getCidrs(): CidrConfig[] {
    const rules = this.loadRules();
    return rules.allowedCidrs;
  }

  listEnvironments(): string[] {
    return Object.keys(this.loadEnvironments());
  }

  listSecurityGroups(envName: string): string[] {
    const env = this.getEnvironment(envName);
    return Object.keys(env.securityGroups);
  }
}
