import { Injectable } from '@nestjs/common';
import * as fs from 'fs';
import * as path from 'path';
import { AuditEntry } from './interfaces';

@Injectable()
export class AuditService {
  private entries: AuditEntry[] = [];
  private logDir: string;

  constructor() {
    this.logDir = process.env.SG_LOG_DIR || './logs';
  }

  private formatTimestamp(): string {
    const now = new Date();
    return now.toISOString().replace(/[:.]/g, '-').slice(0, 19);
  }

  private ensureDirectory(dirPath: string): void {
    if (!fs.existsSync(dirPath)) {
      fs.mkdirSync(dirPath, { recursive: true });
    }
  }

  log(
    action: string,
    sgId: string,
    details: Record<string, unknown> = {},
    success: boolean = true,
    error?: string,
  ): void {
    const entry: AuditEntry = {
      timestamp: new Date().toISOString(),
      action,
      securityGroupId: sgId,
      success,
      details,
    };

    if (error) {
      entry.error = error;
    }

    this.entries.push(entry);
  }

  save(): string {
    this.ensureDirectory(this.logDir);

    const timestamp = this.formatTimestamp();
    const logFile = path.join(this.logDir, `audit_${timestamp}.json`);

    fs.writeFileSync(
      logFile,
      JSON.stringify({ auditLog: this.entries }, null, 2),
    );

    return logFile;
  }

  clear(): void {
    this.entries = [];
  }

  getEntries(): AuditEntry[] {
    return [...this.entries];
  }
}
