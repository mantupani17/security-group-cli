import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { SecurityGroupModule } from './security-group/security-group.module';
import { CliModule } from './cli/cli.module';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      envFilePath: ['.env.local', '.env'],
    }),
    SecurityGroupModule,
    CliModule,
  ],
})
export class AppModule {}
