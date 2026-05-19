import { Test, TestingModule } from '@nestjs/testing';
import { SecurityGroupService } from './security-group.service';
import { ConfigLoaderService } from './config-loader.service';
import { AwsService } from './aws.service';
import { AuditService } from './audit.service';

describe('SecurityGroupService', () => {
  let service: SecurityGroupService;
  let configLoader: jest.Mocked<ConfigLoaderService>;
  let awsService: jest.Mocked<AwsService>;
  let auditService: jest.Mocked<AuditService>;

  beforeEach(async () => {
    const mockConfigLoader = {
      getEnvironment: jest.fn().mockReturnValue({
        region: 'us-west-2',
        description: 'QA',
        securityGroups: {
          alb: { id: 'sg-123', description: 'ALB' },
        },
      }),
      getSecurityGroup: jest.fn().mockReturnValue({
        id: 'sg-123',
        description: 'ALB',
      }),
      getCidrs: jest.fn().mockReturnValue([
        { cidr: '10.0.0.0/8', description: 'Internal' },
      ]),
      getRulesForSg: jest.fn().mockReturnValue([
        { port: 443, protocol: 'tcp', description: 'HTTPS' },
      ]),
      listSecurityGroups: jest.fn().mockReturnValue(['alb']),
    };

    const mockAwsService = {
      setRegion: jest.fn(),
      validateCredentials: jest.fn().mockResolvedValue({ valid: true, identity: 'test' }),
      getSecurityGroup: jest.fn().mockResolvedValue({
        groupId: 'sg-123',
        egressRules: [],
      }),
      revokeEgressRules: jest.fn().mockResolvedValue(true),
      authorizeEgressRule: jest.fn().mockResolvedValue({ success: true }),
    };

    const mockAuditService = {
      log: jest.fn(),
      save: jest.fn().mockReturnValue('./logs/audit.json'),
      clear: jest.fn(),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        SecurityGroupService,
        { provide: ConfigLoaderService, useValue: mockConfigLoader },
        { provide: AwsService, useValue: mockAwsService },
        { provide: AuditService, useValue: mockAuditService },
      ],
    }).compile();

    service = module.get<SecurityGroupService>(SecurityGroupService);
    configLoader = module.get(ConfigLoaderService);
    awsService = module.get(AwsService);
    auditService = module.get(AuditService);
  });

  describe('getCurrentRules', () => {
    it('should return current egress rules', async () => {
      const rules = await service.getCurrentRules('qa', 'alb');
      expect(rules).toEqual([]);
      expect(awsService.setRegion).toHaveBeenCalledWith('us-west-2');
    });
  });

  describe('updateSecurityGroup', () => {
    it('should update security group with dry run', async () => {
      const result = await service.updateSecurityGroup('qa', 'alb', true);

      expect(result.sgId).toBe('sg-123');
      expect(result.sgName).toBe('alb');
      expect(result.success).toBe(true);
      // In dry run, no actual AWS calls
      expect(awsService.revokeEgressRules).not.toHaveBeenCalled();
      expect(awsService.authorizeEgressRule).not.toHaveBeenCalled();
    });

    it('should update security group without dry run', async () => {
      const result = await service.updateSecurityGroup('qa', 'alb', false);

      expect(result.success).toBe(true);
      expect(result.rulesAdded).toBe(1); // 1 CIDR × 1 rule
      expect(auditService.log).toHaveBeenCalled();
    });

    it('should handle security group not found', async () => {
      awsService.getSecurityGroup.mockResolvedValueOnce(null);

      const result = await service.updateSecurityGroup('qa', 'alb', false);

      expect(result.success).toBe(false);
      expect(result.errors).toContain('Security group not found');
    });
  });

  describe('updateAll', () => {
    it('should update all security groups', async () => {
      const results = await service.updateAll({
        env: 'qa',
        dryRun: false,
      });

      expect(results.size).toBe(1);
      expect(results.get('alb')?.success).toBe(true);
      expect(auditService.save).toHaveBeenCalled();
    });

    it('should not save audit log in dry run', async () => {
      await service.updateAll({
        env: 'qa',
        dryRun: true,
      });

      expect(auditService.save).not.toHaveBeenCalled();
    });
  });
});
