import { Injectable } from '@nestjs/common';
import { Command } from 'commander';
import * as readline from 'readline';
// eslint-disable-next-line @typescript-eslint/no-var-requires
const chalk = require('chalk');
// eslint-disable-next-line @typescript-eslint/no-var-requires
const Table = require('cli-table3');
import { SecurityGroupService } from '../security-group/security-group.service';
import { ConfigLoaderService } from '../security-group/config-loader.service';
import { AwsService } from '../security-group/aws.service';
import { UpdateResult } from '../security-group';

@Injectable()
export class CommandRunner {
  private program: Command;

  constructor(
    private readonly securityGroupService: SecurityGroupService,
    private readonly configLoader: ConfigLoaderService,
    private readonly awsService: AwsService,
  ) {
    this.program = new Command();
    this.setupCommands();
  }

  private setupCommands(): void {
    this.program
      .name('sg-egress')
      .description('AWS Security Group Egress Rules Manager')
      .version('1.0.0');

    // Show command
    this.program
      .command('show')
      .description('Show current egress rules for security groups')
      .requiredOption('-e, --env <env>', 'Environment (qa, cert, production)')
      .option('-s, --sg-name <name>', 'Specific security group name')
      .action(async (options) => {
        await this.showCommand(options);
      });

    // Update command
    this.program
      .command('update')
      .description('Update egress rules for security groups')
      .requiredOption('-e, --env <env>', 'Environment (qa, cert, production)')
      .option('-s, --sg-name <name>', 'Specific security group name')
      .option('-n, --dry-run', 'Show what would be done without making changes', false)
      .option('-y, --yes', 'Skip confirmation prompt', false)
      .action(async (options) => {
        await this.updateCommand(options);
      });

    // Backup command
    this.program
      .command('backup')
      .description('Backup current egress rules to JSON file')
      .requiredOption('-e, --env <env>', 'Environment (qa, cert, production)')
      .option('-o, --output-dir <dir>', 'Output directory for backups', './backups')
      .action(async (options) => {
        await this.backupCommand(options);
      });

    // Restore command
    this.program
      .command('restore')
      .description('Restore egress rules from a backup file')
      .requiredOption('-e, --env <env>', 'Environment (qa, cert, production)')
      .requiredOption('-f, --backup-file <file>', 'Path to backup JSON file')
      .option('-n, --dry-run', 'Show what would be done without making changes', false)
      .option('-y, --yes', 'Skip confirmation prompt', false)
      .action(async (options) => {
        await this.restoreCommand(options);
      });

    // List environments command
    this.program
      .command('list')
      .description('List available environments and security groups')
      .action(async () => {
        await this.listCommand();
      });
  }

  async run(argv: string[]): Promise<void> {
    try {
      await this.program.parseAsync(argv);
    } catch (error) {
      console.error(chalk.red(`Error: ${(error as Error).message}`));
      process.exit(1);
    }
  }

  private printHeader(title: string, env: string, dryRun: boolean = false): void {
    const mode = dryRun
      ? chalk.yellow('DRY-RUN')
      : chalk.green('LIVE');

    console.log(chalk.blue('\n╔══════════════════════════════════════════════════════════╗'));
    console.log(chalk.blue('║') + chalk.white.bold(`  Security Group Egress Manager                           `) + chalk.blue('║'));
    console.log(chalk.blue('╠══════════════════════════════════════════════════════════╣'));
    console.log(chalk.blue('║') + chalk.white(`  ${title.padEnd(56)}`) + chalk.blue('║'));
    console.log(chalk.blue('║') + chalk.white(`  Environment: ${chalk.cyan(env.padEnd(41))}`) + chalk.blue('║'));
    console.log(chalk.blue('║') + chalk.white(`  Mode: ${mode.padEnd(49)}`) + chalk.blue('║'));
    console.log(chalk.blue('╚══════════════════════════════════════════════════════════╝'));
  }

  private printResults(results: Map<string, UpdateResult>): void {
    const table = new Table({
      head: [
        chalk.white('Security Group'),
        chalk.white('Status'),
        chalk.white('Removed'),
        chalk.white('Added'),
        chalk.white('Errors'),
      ],
      style: { head: [], border: [] },
    });

    for (const [sgName, result] of results) {
      const status = result.success
        ? chalk.green('✓ Success')
        : chalk.red('✗ Failed');
      
      const errors = result.errors.slice(0, 2).join(', ');
      const errorDisplay = result.errors.length > 2
        ? `${errors} (+${result.errors.length - 2} more)`
        : errors;

      table.push([
        chalk.cyan(sgName),
        status,
        String(result.rulesRemoved),
        String(result.rulesAdded),
        chalk.red(errorDisplay),
      ]);
    }

    console.log('\n' + chalk.bold('Results Summary:'));
    console.log(table.toString());
  }

  private async confirm(prompt: string, defaultValue: boolean = false): Promise<boolean> {
    const rl = readline.createInterface({
      input: process.stdin,
      output: process.stdout,
    });

    const suffix = defaultValue ? ' [Y/n]: ' : ' [y/N]: ';

    return new Promise((resolve) => {
      rl.question(prompt + suffix, (answer) => {
        rl.close();
        if (!answer.trim()) {
          resolve(defaultValue);
        } else {
          resolve(answer.toLowerCase() === 'y' || answer.toLowerCase() === 'yes');
        }
      });
    });
  }

  private async validateCredentials(): Promise<boolean> {
    const result = await this.awsService.validateCredentials();
    if (result.valid) {
      console.log(chalk.dim(`AWS Identity: ${result.identity}`));
      return true;
    }
    console.error(chalk.red(`AWS credentials error: ${result.error}`));
    return false;
  }

  // Commands

  private async showCommand(options: { env: string; sgName?: string }): Promise<void> {
    this.printHeader('Show Egress Rules', options.env);

    if (!(await this.validateCredentials())) {
      process.exit(1);
    }

    await this.securityGroupService.showRules({
      env: options.env,
      sgName: options.sgName,
    });
  }

  private async updateCommand(options: {
    env: string;
    sgName?: string;
    dryRun: boolean;
    yes: boolean;
  }): Promise<void> {
    this.printHeader('Update Egress Rules', options.env, options.dryRun);

    if (!(await this.validateCredentials())) {
      process.exit(1);
    }

    // Show current state
    console.log(chalk.bold('\nCurrent Rules (Before Update):'));
    await this.securityGroupService.showRules({
      env: options.env,
      sgName: options.sgName,
    });

    // Confirmation
    if (!options.dryRun && !options.yes) {
      const prompt = options.env === 'production'
        ? chalk.red('\n⚠️  PRODUCTION: Are you SURE you want to proceed?')
        : `\nProceed with updating ${options.env} egress rules?`;

      const confirmed = await this.confirm(prompt);
      if (!confirmed) {
        console.log(chalk.yellow('Aborted.'));
        process.exit(0);
      }
    }

    // Perform update
    const results = await this.securityGroupService.updateAll({
      env: options.env,
      sgName: options.sgName,
      dryRun: options.dryRun,
    });

    // Show results
    this.printResults(results);

    // Show final state
    if (!options.dryRun) {
      console.log(chalk.bold('\nCurrent Rules (After Update):'));
      await this.securityGroupService.showRules({
        env: options.env,
        sgName: options.sgName,
      });
    }

    // Exit code
    const allSuccess = Array.from(results.values()).every((r) => r.success);
    if (allSuccess) {
      console.log(chalk.green('\n✓ All updates completed successfully!'));
    } else {
      console.log(chalk.red('\n⚠ Some updates failed. Check logs above.'));
      process.exit(1);
    }
  }

  private async backupCommand(options: {
    env: string;
    outputDir: string;
  }): Promise<void> {
    this.printHeader('Backup Egress Rules', options.env);

    if (!(await this.validateCredentials())) {
      process.exit(1);
    }

    const backupPath = await this.securityGroupService.backup(
      options.env,
      options.outputDir,
    );

    console.log(chalk.green(`\n✓ Backup completed: ${backupPath}`));
  }

  private async restoreCommand(options: {
    env: string;
    backupFile: string;
    dryRun: boolean;
    yes: boolean;
  }): Promise<void> {
    this.printHeader('Restore Egress Rules', options.env, options.dryRun);

    if (!(await this.validateCredentials())) {
      process.exit(1);
    }

    console.log(chalk.cyan(`Backup file: ${options.backupFile}`));

    // Confirmation
    if (!options.dryRun && !options.yes) {
      const confirmed = await this.confirm('\nRestore egress rules from backup?');
      if (!confirmed) {
        console.log(chalk.yellow('Aborted.'));
        process.exit(0);
      }
    }

    const results = await this.securityGroupService.restore(
      options.env,
      options.backupFile,
      options.dryRun,
    );

    this.printResults(results);

    const allSuccess = Array.from(results.values()).every((r) => r.success);
    if (allSuccess) {
      console.log(chalk.green('\n✓ Restore completed successfully!'));
    } else {
      console.log(chalk.red('\n⚠ Some restores failed. Check logs above.'));
      process.exit(1);
    }
  }

  private async listCommand(): Promise<void> {
    console.log(chalk.bold('\nAvailable Environments:\n'));

    const table = new Table({
      head: [
        chalk.white('Environment'),
        chalk.white('Region'),
        chalk.white('Security Groups'),
      ],
      style: { head: [], border: [] },
    });

    for (const envName of this.configLoader.listEnvironments()) {
      const envConfig = this.configLoader.getEnvironment(envName);
      const sgNames = this.configLoader.listSecurityGroups(envName).join(', ');

      table.push([
        chalk.cyan(envName),
        envConfig.region,
        sgNames,
      ]);
    }

    console.log(table.toString());
  }
}
