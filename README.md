# AWS Security Group Egress Manager (NestJS)

A NestJS-based CLI tool for managing and updating AWS Security Group egress rules across multiple environments.

## Features

- **Multi-environment support**: Configure separate rules for QA, Cert, and Production
- **Dry-run mode**: Preview changes before applying them
- **Audit logging**: Track all changes with timestamps
- **Backup & restore**: Backup rules before modification and restore if needed
- **TypeScript**: Full type safety with modern TypeScript features
- **Modular design**: Clean NestJS architecture with dependency injection

## Project Structure

```
sg-egress-manager-nestjs/
├── package.json
├── tsconfig.json
├── nest-cli.json
├── README.md
├── config/
│   ├── environments.json     # Environment-specific SG configurations
│   └── rules.json            # Egress rule definitions
├── src/
│   ├── main.ts               # Application entry point
│   ├── app.module.ts         # Root module
│   ├── cli/
│   │   ├── cli.module.ts
│   │   └── command-runner.ts # CLI commands using Commander.js
│   └── security-group/
│       ├── security-group.module.ts
│       ├── security-group.service.ts  # Core business logic
│       ├── config-loader.service.ts   # Configuration management
│       ├── aws.service.ts            # AWS SDK interactions
│       ├── audit.service.ts          # Audit logging
│       └── interfaces/               # TypeScript interfaces
├── logs/                     # Audit logs (gitignored)
└── backups/                  # Rule backups (gitignored)
```

## Installation

```bash
# Clone and enter directory
cd sg-egress-manager-nestjs

# Install dependencies
npm install

# Build the project
npm run build
```

## Configuration

### 1. Set up AWS credentials

```bash
export AWS_PROFILE=your-profile
# or
export AWS_ACCESS_KEY_ID=xxx
export AWS_SECRET_ACCESS_KEY=xxx
export AWS_REGION=us-west-2
```

### 2. Configure environments

Edit `config/environments.json` with your security group IDs:
```json
{
  "qa": {
    "region": "us-west-2",
    "securityGroups": {
      "alb": {
        "id": "sg-0abc123def456789",
        "description": "ALB Security Group"
      }
    }
  }
}
```

### 3. Define egress rules

Edit `config/rules.json` to specify allowed egress rules.

## Usage

### Show current rules
```bash
npm run cli -- show -e qa
npm run cli -- show -e qa -s alb
```

### Dry-run (preview changes)
```bash
npm run cli -- update -e qa --dry-run
npm run cli -- update -e qa -s alb -n
```

### Apply changes
```bash
npm run cli -- update -e qa
npm run cli -- update -e qa -y     # Skip confirmation
```

### Backup current rules
```bash
npm run cli -- backup -e qa
npm run cli -- backup -e qa -o ./my-backups
```

### Restore from backup
```bash
npm run cli -- restore -e qa -f ./backups/qa_2024-01-15.json
npm run cli -- restore -e qa -f ./backups/qa_2024-01-15.json --dry-run
```

### List environments
```bash
npm run cli -- list
```

## CLI Options

### Common Options
- `-e, --env <env>`: Environment (qa, cert, production) **Required**
- `-s, --sg-name <name>`: Specific security group name
- `-n, --dry-run`: Show what would be done without making changes
- `-y, --yes`: Skip confirmation prompt

### Commands

| Command | Description |
|---------|-------------|
| `show` | Display current egress rules |
| `update` | Update egress rules |
| `backup` | Backup current rules to JSON |
| `restore` | Restore rules from backup |
| `list` | List available environments |

## Development

```bash
# Run tests
npm test

# Run tests with coverage
npm run test:cov

# Run in watch mode
npm run test:watch

# Lint code
npm run lint

# Format code
npm run format
```

## Environment Variables

| Variable | Description | Default |
|----------|-------------|---------|
| `AWS_PROFILE` | AWS profile to use | default |
| `AWS_REGION` | AWS region | us-west-2 |
| `SG_CONFIG_PATH` | Path to config directory | ./config |
| `SG_LOG_DIR` | Path to log directory | ./logs |

## AWS Permissions Required

```json
{
  "Version": "2012-10-17",
  "Statement": [
    {
      "Effect": "Allow",
      "Action": [
        "ec2:DescribeSecurityGroups",
        "ec2:AuthorizeSecurityGroupEgress",
        "ec2:RevokeSecurityGroupEgress",
        "sts:GetCallerIdentity"
      ],
      "Resource": "*"
    }
  ]
}
```

## Architecture

The application follows NestJS best practices with proper separation of concerns:

- **CliModule**: Handles command-line interface using Commander.js
- **SecurityGroupModule**: Contains all business logic
  - `SecurityGroupService`: Orchestrates operations
  - `AwsService`: Wraps AWS SDK calls
  - `ConfigLoaderService`: Manages configuration files
  - `AuditService`: Handles audit logging

## License

Internal use only - Blackhawk Network
