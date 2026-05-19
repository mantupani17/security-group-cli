import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';
import { CommandRunner } from './cli/command-runner';

async function bootstrap() {
  const app = await NestFactory.createApplicationContext(AppModule, {
    logger: ['error', 'warn'],
  });

  const commandRunner = app.get(CommandRunner);
  await commandRunner.run(process.argv);

  await app.close();
}

bootstrap().catch((error) => {
  console.error('Fatal error:', error.message);
  process.exit(1);
});
