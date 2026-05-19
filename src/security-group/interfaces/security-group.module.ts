import { Module } from '@nestjs/common';
import { SecurityGroupService } from './security-group.service';
import { ConfigLoaderService } from './config-loader.service';
import { AwsService } from './aws.service';
import { AuditService } from './audit.service';

@Module({
  providers: [
    SecurityGroupService,
    ConfigLoaderService,
    AwsService,
    AuditService,
  ],
  exports: [
    SecurityGroupService,
    ConfigLoaderService,
    AwsService,
    AuditService,
  ],
})
export class SecurityGroupModule {}
