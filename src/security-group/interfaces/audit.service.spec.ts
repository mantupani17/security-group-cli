import { Test, TestingModule } from '@nestjs/testing';
import { AuditService } from './audit.service';
import * as fs from 'fs';

jest.mock('fs');

describe('AuditService', () => {
  let service: AuditService;
  const mockFs = fs as jest.Mocked<typeof fs>;

  beforeEach(async () => {
    mockFs.existsSync.mockReturnValue(true);
    mockFs.mkdirSync.mockReturnValue(undefined);
    mockFs.writeFileSync.mockReturnValue();

    const module: TestingModule = await Test.createTestingModule({
      providers: [AuditService],
    }).compile();

    service = module.get<AuditService>(AuditService);
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  describe('log', () => {
    it('should add audit entry', () => {
      service.log('add_rule', 'sg-123', { port: 443 });

      const entries = service.getEntries();
      expect(entries).toHaveLength(1);
      expect(entries[0].action).toBe('add_rule');
      expect(entries[0].securityGroupId).toBe('sg-123');
      expect(entries[0].success).toBe(true);
    });

    it('should add failed entry with error', () => {
      service.log('add_rule', 'sg-123', {}, false, 'Permission denied');

      const entries = service.getEntries();
      expect(entries[0].success).toBe(false);
      expect(entries[0].error).toBe('Permission denied');
    });
  });

  describe('save', () => {
    it('should save audit log to file', () => {
      service.log('test_action', 'sg-123');
      const logPath = service.save();

      expect(logPath).toContain('audit_');
      expect(mockFs.writeFileSync).toHaveBeenCalled();
    });
  });

  describe('clear', () => {
    it('should clear all entries', () => {
      service.log('action1', 'sg-1');
      service.log('action2', 'sg-2');
      expect(service.getEntries()).toHaveLength(2);

      service.clear();
      expect(service.getEntries()).toHaveLength(0);
    });
  });
});
