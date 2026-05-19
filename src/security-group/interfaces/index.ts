export interface SecurityGroupConfig {
  id: string;
  description: string;
}

export interface EnvironmentConfig {
  region: string;
  description: string;
  securityGroups: Record<string, SecurityGroupConfig>;
}

export interface CidrConfig {
  cidr: string;
  description: string;
}

export interface EgressRule {
  port: number;
  protocol: string;
  description: string;
}

export interface RulesConfig {
  allowedCidrs: CidrConfig[];
  egressRules: Record<string, EgressRule[]>;
  sgRuleMappings: Record<string, string[]>;
}

export interface UpdateResult {
  sgId: string;
  sgName: string;
  success: boolean;
  rulesRemoved: number;
  rulesAdded: number;
  errors: string[];
}

export interface AuditEntry {
  timestamp: string;
  action: string;
  securityGroupId: string;
  success: boolean;
  details: Record<string, unknown>;
  error?: string;
}

export interface BackupData {
  environment: string;
  region: string;
  timestamp: string;
  securityGroups: Record<string, {
    id: string;
    description: string;
    egressRules: unknown[];
  }>;
}

export type EnvironmentName = 'qa' | 'cert' | 'production';
