import { Module } from '@nestjs/common';
import { CommandRunner } from './command-runner';
import { SecurityGroupModule } from '../security-group/security-group.module';

@Module({
  imports: [SecurityGroupModule],
  providers: [CommandRunner],
  exports: [CommandRunner],
})
export class CliModule {}
