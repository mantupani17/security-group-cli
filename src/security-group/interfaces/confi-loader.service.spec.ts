import { Test, TestingModule } from '@nestjs/testing';
import { ConfigLoaderService } from './config-loader.service';
import * as fs from 'fs';
import * as path from 'path';

jest.mock('fs');

describe('ConfigLoaderService', () => {
  let service: ConfigLoaderService;
  const mockFs = fs as jest.Mocked<typeof fs>;

  const mockEnvironments = {
    qa: {
      region: 'us-west-2',
      description: 'QA Environment',
      securityGroups: {
        alb: {
          id: 'sg-12345678901234567',
          description: 'ALB security group',
        },
      },
    },
  };

  const mockRules = {
    allowedCidrs: [{ cidr: '10.0.0.0/8', description: 'Internal' }],
    egressRules: {
      common: [{ port: 443, protocol: 'tcp', description: 'HTTPS' }],
      alb: [{ port: 8080, protocol: 'tcp', description: 'App' }],
    },
    sgRuleMappings: {
      alb: ['common', 'alb'],
    },
  };

  beforeEach(async () => {
    mockFs.existsSync.mockReturnValue(true);
    mockFs.readFileSync.mockImplementation((filePath: any) => {
      if (filePath.includes('environments.json')) {
        return JSON.stringify(mockEnvironments);
      }
      if (filePath.includes('rules.json')) {
        return JSON.stringify(mockRules);
      }
      throw new Error('File not found');
    });

    const module: TestingModule = await Test.createTestingModule({
      providers: [ConfigLoaderService],
    }).compile();

    service = module.get<ConfigLoaderService>(ConfigLoaderService);
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  describe('loadEnvironments', () => {
    it('should load environments from JSON file', () => {
      const envs = service.loadEnvironments();
      expect(envs).toHaveProperty('qa');
      expect(envs.qa.region).toBe('us-west-2');
    });
  });

  describe('getEnvironment', () => {
    it('should return specific environment', () => {
      const env = service.getEnvironment('qa');
      expect(env.region).toBe('us-west-2');
      expect(env.securityGroups).toHaveProperty('alb');
    });

    it('should throw error for non-existent environment', () => {
      expect(() => service.getEnvironment('nonexistent')).toThrow(
        /not found/,
      );
    });
  });

  describe('getSecurityGroup', () => {
    it('should return security group config', () => {
      const sg = service.getSecurityGroup('qa', 'alb');
      expect(sg.id).toBe('sg-12345678901234567');
    });

    it('should throw error for non-existent security group', () => {
      expect(() => service.getSecurityGroup('qa', 'nonexistent')).toThrow(
        /not found/,
      );
    });
  });

  describe('getRulesForSg', () => {
    it('should return combined rules for security group', () => {
      const rules = service.getRulesForSg('alb');
      expect(rules).toHaveLength(2); // common + alb
      expect(rules.some((r) => r.port === 443)).toBe(true);
      expect(rules.some((r) => r.port === 8080)).toBe(true);
    });

    it('should return only common rules for unmapped security group', () => {
      const rules = service.getRulesForSg('unknown');
      expect(rules).toHaveLength(1);
      expect(rules[0].port).toBe(443);
    });
  });

  describe('listEnvironments', () => {
    it('should list all environment names', () => {
      const envs = service.listEnvironments();
      expect(envs).toContain('qa');
    });
  });

  describe('listSecurityGroups', () => {
    it('should list security groups for environment', () => {
      const sgs = service.listSecurityGroups('qa');
      expect(sgs).toContain('alb');
    });
  });
});
