import { delegatedPermissionsFromFlags } from '../lib/delegated-permissions';
import os from 'os';
import path from 'path';
import { Args, Flags } from '@oclif/core';
import prompts from 'prompts';
import { BaseCommand } from '../base-command';
import { ProgressReporter } from '../lib/progress';
import { readConfig, registerCreatedInstance } from '../lib/config';
import { detectProject, hasIosTarget, hasMacosTarget, type ProjectDetection } from '../lib/project-detection';
import {
  applyProjectEnvApiKey,
  DEFAULT_SAMPLE_KIND,
  ensureLoggedIn,
  ensureProjectEnvApiKey,
  ensureSampleRepo,
  installProjectSkills,
  SAMPLE_APPS,
  type SampleApp,
  type SampleKind,
  type SkillInstallResult,
} from '../lib/onboarding';
import { captureTelemetry, telemetryErrorCategory, type TelemetryProperties } from '../lib/telemetry';
import { snapshotFlags } from '../lib/cache-flags';
import { wantsRestore } from '../lib/cache';
import type { MacosInstance } from '@limrun/api/resources/macos-instances';

const VERSION = require('../../package.json').version;

const XCODE_SKILL = 'limrun-xcode';
const IOS_SIMULATOR_SKILL = 'limrun-ios-simulator';
const EXPO_SKILL = 'limrun-expo-development';
const MACOS_SKILL = 'limrun-macos';
type DetectedProject = Extract<ProjectDetection, { kind: 'native-ios' | 'expo' }>;
type RunFlow = 'existing_project' | 'sample' | 'unknown';
const RUN_PLATFORMS = ['ios', 'macos'] as const;
type RunPlatform = (typeof RUN_PLATFORMS)[number];
type RunFailureStage =
  | 'initialization'
  | 'project_detection'
  | 'project_selection'
  | 'authentication'
  | 'access_check'
  | 'skills_install'
  | 'env_setup'
  | 'sample_selection'
  | 'sample_setup'
  | 'instance_create'
  | 'sync'
  | 'build'
  | 'simulator_attach'
  | 'macos_attach'
  | 'stream_url'
  | 'unknown';
type BuildAndLaunchOptions = {
  projectRoot: string;
  displayName: string;
  labels: Record<string, string>;
  progressLabel: string;
  failureLabel: string;
  recoveryPath: string;
  recoveryFromDir: string;
};

export default class Run extends BaseCommand {
  static baseFlags = {
    'api-key': BaseCommand.baseFlags['api-key'],
    quiet: BaseCommand.baseFlags.quiet,
  } as unknown as typeof BaseCommand.baseFlags;
  static args = {
    platform: Args.string({
      description:
        'Platform to run on. Defaults to the one the project in this folder targets, or ios when it targets several or there is no project.',
      options: [...RUN_PLATFORMS],
      required: false,
    }),
  };
  static flags = {
    ...BaseCommand.permissionFlags,
    ...snapshotFlags,
    id: Flags.string({
      description:
        'Existing instance to run the app on, such as the one open in the console: an iOS simulator or a macOS instance. Without it, one is created.',
    }),
    // Kept for the console's onboarding prompt and older docs: lim run ios --id <id>.
    'ios-id': Flags.string({
      description: 'Same as `lim run ios --id <id>`.',
      hidden: true,
      exclusive: ['id'],
    }),
  };
  static hiddenAliases = ['go'];
  static summary = 'Get started with Limrun';
  static description =
    'Build your app, or a working sample when the folder has no project, and run it on a Limrun iOS simulator or macOS instance. Installs the Limrun agent skills for the platform.';
  static examples = [
    '<%= config.bin %> run',
    '<%= config.bin %> run ios --id ios_abc123',
    '<%= config.bin %> run macos --id macos_abc123',
    '<%= config.bin %> run macos',
  ];
  private reporter = new ProgressReporter(() => this.shouldSuppressInfo());
  private runFailureStage: RunFailureStage = 'initialization';
  private platform: RunPlatform = 'ios';
  private iosInstanceId: string | undefined;
  private macosInstanceId: string | undefined;

  async run(): Promise<void> {
    const startedAt = Date.now();
    let projectKind: ProjectDetection['kind'] | 'unknown' = 'unknown';
    let flow: RunFlow = 'unknown';
    let quiet = false;
    try {
      const { args, flags } = await this.parse(Run);
      this.setParsedFlags(flags);
      quiet = Boolean(flags.quiet);

      this.runFailureStage = 'project_detection';
      const detection = detectProject(process.cwd());
      projectKind = detection.kind;
      const instanceId = flags.id ?? flags['ios-id'];
      this.platform = this.resolvePlatform({
        requested: (args.platform as RunPlatform | undefined) ?? (flags['ios-id'] ? 'ios' : undefined),
        instanceId,
        detection,
      });
      if (this.platform === 'macos') this.macosInstanceId = instanceId;
      else this.iosInstanceId = instanceId;
      await captureTelemetry('cli_run_started', {
        project_kind: projectKind,
        platform: this.platform,
        quiet,
        explicit_simulator: Boolean(this.iosInstanceId),
        explicit_macos: Boolean(this.macosInstanceId),
      });

      this.runFailureStage = 'project_selection';
      if (detection.kind !== 'sample') {
        this.ensureProjectTargetsPlatform(detection);
      }
      const useDetectedProject =
        detection.kind !== 'sample' ? await this.shouldUseDetectedProject(detection) : false;
      flow = detection.kind !== 'sample' && useDetectedProject ? 'existing_project' : 'sample';
      const envRoot =
        detection.kind !== 'sample' && useDetectedProject ? detection.projectDir : process.cwd();
      const projectEnvApiKey = flags['api-key'] ? undefined : applyProjectEnvApiKey(envRoot).apiKey;

      this.runFailureStage = 'authentication';
      await ensureLoggedIn({
        version: VERSION,
        apiKey: flags['api-key'],
        log: (message) => this.info(message),
      });

      const apiKey = flags['api-key'] || readConfig().apiKey;
      const allowAuthRetry = !flags['api-key'] && !projectEnvApiKey && !process.env['LIM_API_KEY'];
      if (this.platform === 'macos' && detection.kind === 'native-ios' && useDetectedProject) {
        await this.setupExistingProject(detection, [XCODE_SKILL, MACOS_SKILL], apiKey, allowAuthRetry);
      } else if (detection.kind === 'native-ios' && useDetectedProject) {
        await this.setupExistingProject(
          detection,
          [XCODE_SKILL, IOS_SIMULATOR_SKILL],
          apiKey,
          allowAuthRetry,
        );
      } else if (detection.kind === 'expo' && useDetectedProject) {
        await this.setupExistingProject(
          detection,
          [XCODE_SKILL, IOS_SIMULATOR_SKILL, EXPO_SKILL],
          apiKey,
          allowAuthRetry,
        );
      } else {
        await this.runSampleFlow(apiKey, allowAuthRetry);
      }

      await captureTelemetry(
        'cli_run_completed',
        this.runTelemetryProperties(startedAt, projectKind, flow, quiet),
      );
    } catch (err) {
      await captureTelemetry('cli_run_failed', {
        ...this.runTelemetryProperties(startedAt, projectKind, flow, quiet),
        failure_stage: this.runFailureStage,
        error_category: telemetryErrorCategory(err),
      });
      throw err;
    }
  }

  private runTelemetryProperties(
    startedAt: number,
    projectKind: ProjectDetection['kind'] | 'unknown',
    flow: RunFlow,
    quiet: boolean,
  ): TelemetryProperties {
    return {
      project_kind: projectKind,
      flow,
      quiet,
      duration_ms: Math.max(0, Date.now() - startedAt),
    };
  }

  private async setupExistingProject(
    detection: Extract<ProjectDetection, { kind: 'native-ios' | 'expo' }>,
    skillNames: string[],
    apiKey: string,
    allowAuthRetry: boolean,
  ): Promise<void> {
    const projectRoot = detection.projectDir;
    const projectPath = humanPath(projectRoot);
    this.runFailureStage = 'access_check';
    await this.reporter.withProgress('Checking Limrun access', () => this.validateAuth(allowAuthRetry));
    this.reporter.success(
      `Detected ${this.platform === 'macos' ? 'a Mac' : 'an iOS/Expo'} project at ${projectPath}`,
    );
    this.runFailureStage = 'skills_install';
    const results = await this.reporter.withProgress('Installing Limrun agent skills', () =>
      installProjectSkills({ projectRoot, skillNames }),
    );
    this.printSkillSummary(results);
    this.runFailureStage = 'env_setup';
    this.printEnvWarnings(ensureProjectEnvApiKey(projectRoot, apiKey).warnings);
    this.reporter.success('Configured .env for Limrun');

    const streamUrl = await this.buildAndLaunchProject({
      projectRoot,
      displayName: 'lim-run-project',
      labels: {
        name: 'lim-run-project',
        projectKind: detection.kind,
      },
      progressLabel: buildProgressLabel(detection.kind),
      failureLabel: 'Build failed',
      recoveryPath: projectRoot,
      recoveryFromDir: process.cwd(),
    });

    this.output('');
    this.output('✨ Click here to see your app:');
    this.output(streamUrl);
    this.outputNextSteps(projectRoot, 'Make a change and rebuild with Limrun skills.');
  }

  // The platform comes from the argument, the instance ID's prefix, or what the
  // project in this folder targets, in that order.
  private resolvePlatform({
    requested,
    instanceId,
    detection,
  }: {
    requested: RunPlatform | undefined;
    instanceId: string | undefined;
    detection: ProjectDetection;
  }): RunPlatform {
    const fromId = instanceId ? platformFromInstanceId(instanceId) : undefined;
    if (requested && fromId && requested !== fromId) {
      this.error(
        `${instanceId} is not ${platformLabel(requested)} instance. Pass its platform: lim run ${fromId}.`,
      );
    }
    if (requested) return requested;
    if (fromId) return fromId;
    if (instanceId) {
      this.error(`Can't tell the platform of ${instanceId}. Pass it: lim run ios|macos --id ${instanceId}.`);
    }
    if (
      detection.kind === 'native-ios' &&
      hasMacosTarget(detection.projectDir) &&
      !hasIosTarget(detection.projectDir)
    ) {
      return 'macos';
    }
    return 'ios';
  }

  // Stop before anything is created when the project can't be built for the
  // platform: cloning the Mac sample into someone's iOS or Expo project, or
  // building a Mac-only project for a simulator, is never what they meant.
  private ensureProjectTargetsPlatform(detection: DetectedProject): void {
    const projectPath = userFacingAbsolutePath(detection.projectDir);
    if (this.platform === 'macos') {
      if (detection.kind === 'native-ios' && hasMacosTarget(detection.projectDir)) return;
      const kind = detection.kind === 'expo' ? 'an Expo' : 'an iOS';
      this.error(
        `Found ${kind} project at ${projectPath} with no macOS target, so it can't be built with ` +
          '--sdk macosx. Add a macOS target to it, or run this command from an empty folder to clone ' +
          'the macOS sample app.',
      );
    }
    if (
      detection.kind === 'native-ios' &&
      hasMacosTarget(detection.projectDir) &&
      !hasIosTarget(detection.projectDir)
    ) {
      this.error(
        `Found a Mac project at ${projectPath} with no iOS target. Run it on a Mac with \`lim run macos\`.`,
      );
    }
  }

  private async shouldUseDetectedProject(detection: DetectedProject): Promise<boolean> {
    if (this.shouldSuppressInfo() || !process.stdin.isTTY || !process.stderr.isTTY) {
      return true;
    }
    const projectPath = interactivePathLabel(humanPath(detection.projectDir));
    const projectKind = this.platform === 'macos' ? 'a Mac' : 'an iOS/Expo';
    const response = await prompts(
      {
        type: 'select',
        name: 'choice',
        message: `Found ${projectKind} project at ${projectPath}. What do you want to use?`,
        choices: [
          { title: `Use ${projectPath}`, value: 'project' },
          { title: 'Clone and run the sample app', value: 'sample' },
        ],
        initial: 0,
      },
      {
        onCancel: () => {
          this.error('Cancelled.');
        },
      },
    );
    return response.choice !== 'sample';
  }

  private printSkillSummary(results: SkillInstallResult[]): void {
    const installed = results.filter((result) => result.status === 'installed').length;
    const unchanged = results.filter((result) => result.status === 'unchanged').length;
    const updated = results.filter((result) => result.status === 'updated');
    if (installed > 0 || updated.length > 0) {
      this.reporter.success('Limrun skills installed for Claude Code and Cursor/OpenCode-compatible agents');
    } else if (unchanged > 0) {
      this.reporter.success(
        'Limrun skills are already installed for Claude Code and Cursor/OpenCode-compatible agents',
      );
    }
    if (updated.length > 0) {
      this.info('Updated skill directories that had local changes:');
      for (const result of updated) {
        this.info(`  ${humanPath(result.path)}`);
      }
      this.info('Review the diff in version control and ask your agent to reconcile if needed.');
    }
  }

  private printEnvWarnings(warnings: string[]): void {
    for (const warning of warnings) {
      this.info(`Warning: ${warning}`);
    }
  }

  private async validateAuth(allowRetry: boolean): Promise<void> {
    const check = async () => {
      await this.client.iosInstances.list({ state: 'ready' } as any);
    };
    if (allowRetry) {
      await this.withAuth(check);
      return;
    }
    await check();
  }

  private async promptSampleKind(): Promise<SampleKind> {
    if (this.platform === 'macos') {
      return 'macos';
    }
    if (this.shouldSuppressInfo() || !process.stdin.isTTY || !process.stderr.isTTY) {
      return DEFAULT_SAMPLE_KIND;
    }
    const response = await prompts(
      {
        type: 'select',
        name: 'kind',
        message: 'Which sample project do you want to run?',
        choices: iosSampleApps().map((sample) => ({
          title: sample.displayName,
          value: sample.kind,
        })),
        initial: 0,
      },
      {
        onCancel: () => {
          this.error('Cancelled.');
        },
      },
    );
    return response.kind as SampleKind;
  }

  private async runSampleFlow(apiKey: string, allowAuthRetry: boolean): Promise<void> {
    const cwd = process.cwd();
    this.runFailureStage = 'sample_selection';
    const sampleApp = SAMPLE_APPS[await this.promptSampleKind()];
    this.runFailureStage = 'access_check';
    await this.reporter.withProgress('Checking Limrun access', () => this.validateAuth(allowAuthRetry));
    this.runFailureStage = 'sample_setup';
    const sample = await this.reporter.withProgress('Setting up sample app', () =>
      ensureSampleRepo({ cwd, sample: sampleApp }),
    );
    const samplePathFromStart = humanPath(sample.path, cwd);
    this.reporter.success(`${sample.reused ? 'Using existing' : 'Cloned'} ${samplePathFromStart}`);
    process.chdir(sample.path);
    if (sampleApp.platform === 'macos') {
      // The iOS samples ship their skills; refresh the Mac ones so the agent
      // that opens the sample next has the current build and macOS workflows.
      this.runFailureStage = 'skills_install';
      const results = await this.reporter.withProgress('Installing Limrun agent skills', () =>
        installProjectSkills({ projectRoot: sample.path, skillNames: [XCODE_SKILL, MACOS_SKILL] }),
      );
      this.printSkillSummary(results);
    }
    this.runFailureStage = 'env_setup';
    this.printEnvWarnings(ensureProjectEnvApiKey(sample.path, apiKey).warnings);
    this.reporter.success('Configured .env for Limrun');

    const streamUrl = await this.buildAndLaunchProject({
      projectRoot: process.cwd(),
      displayName: 'lim-run-sample',
      labels: {
        name: 'lim-go-sample',
        repo: sampleApp.dir,
      },
      progressLabel: buildProgressLabel(sampleApp.kind === 'expo56' ? 'expo' : 'native-ios'),
      failureLabel: 'Sample build failed',
      recoveryPath: sample.path,
      recoveryFromDir: cwd,
    });

    this.output('');
    this.output('✨ Click here to see your app:');
    this.output(streamUrl);
    this.outputNextSteps(sample.path, samplePrompt());
  }

  private async buildAndLaunchProject({
    projectRoot,
    displayName,
    labels,
    progressLabel,
    failureLabel,
    recoveryPath,
    recoveryFromDir,
  }: BuildAndLaunchOptions): Promise<string> {
    this.snapshotProjectPath = projectRoot;
    const cache = this.cacheConfigFromFlags();
    let recoveryPrinted = false;
    try {
      return await this.withAuth(async () => {
        // Resolve a supplied simulator before allocating a builder. New simulators
        // are still created after a successful build to avoid idle billed devices.
        this.runFailureStage = 'simulator_attach';
        let simulator =
          this.iosInstanceId ? await this.client.iosInstances.get(this.iosInstanceId) : undefined;
        this.runFailureStage = 'macos_attach';
        const macos =
          this.platform !== 'macos' ? undefined
          : this.macosInstanceId ? await this.readyMacosInstance(this.macosInstanceId)
          : await this.reporter.withProgress('Creating a Limrun macOS instance', () =>
              this.createMacosInstance(displayName, labels),
            );
        this.runFailureStage = 'instance_create';
        const sandbox = await this.reporter.withProgress('Preparing a Limrun Xcode build sandbox', () =>
          this.client.xcodeInstances.create({
            wait: true,
            reuseIfExists: true,
            spec: {
              role: { permissions: delegatedPermissionsFromFlags(this.parsedFlags ?? {}) ?? [] },
              ...(cache ? { cache } : {}),
            },
            metadata: {
              displayName,
              labels,
            },
          }),
        );
        registerCreatedInstance(sandbox);
        if (wantsRestore(cache)) {
          await this.awaitCacheRestore(sandbox.metadata.id);
        }

        const xcode = await this.client.xcodeInstances.createClient({ instance: sandbox });

        if (simulator) {
          this.runFailureStage = 'simulator_attach';
          await this.reporter.withProgress('Attaching your iOS simulator before building', () =>
            xcode.attachSimulator(simulator!),
          );
          // An installError here belongs to an older build on a reused sandbox.
          // The new build will install again; validate its result after building.
        }
        if (macos) {
          // Attached before building: every successful macosx build then
          // installs and launches the app on this Mac.
          this.runFailureStage = 'macos_attach';
          await this.reporter.withProgress('Attaching your macOS instance', () => xcode.attachMacOS(macos));
        }

        this.runFailureStage = 'sync';
        await this.reporter.withProgress('Syncing project to the sandbox', () =>
          xcode.sync(projectRoot, { watch: false }),
        );

        this.runFailureStage = 'build';
        const build = xcode.xcodebuild(macos ? { sdk: 'macosx' } : undefined);
        this.reporter.start(progressLabel);
        build.stdout.on('data', (line: string) => this.reporter.appendLog(line));
        build.stderr.on('data', (line: string) => this.reporter.appendLog(line));
        const buildStart = Date.now();
        let result: Awaited<typeof build>;
        try {
          result = await build;
        } catch (err) {
          this.reporter.stop('failure');
          throw err;
        }
        const snapshotTip = await this.buildSnapshotTip(sandbox.metadata.id);
        if (result.exitCode !== 0) {
          this.reporter.stop('failure');
          this.outputProjectRecovery(recoveryPath, recoveryFromDir);
          recoveryPrinted = true;
          this.error(`${failureLabel} with exit code ${result.exitCode}${snapshotTip}`, {
            exit: result.exitCode,
          });
        }
        this.reporter.stop('success', `Built in ${formatDurationMs(Date.now() - buildStart)}`);
        if (snapshotTip) this.info(snapshotTip.trim());

        if (macos) {
          // A macosx build installs and launches the app on the attached Mac
          // itself, so there is no separate launch step.
          this.runFailureStage = 'stream_url';
          return this.consoleStreamUrl(macos.metadata.id);
        }

        // Attaching the simulator makes the sandbox install and launch the
        // build it just produced.
        this.runFailureStage = 'simulator_attach';
        this.reporter.start('Launching app in a Limrun iOS simulator');
        const launchStart = Date.now();
        try {
          if (!simulator) {
            simulator = await this.client.iosInstances.create({
              spec: { role: { permissions: [] } },
              wait: true,
              reuseIfExists: true,
              metadata: {
                displayName,
                labels,
              },
            });
            registerCreatedInstance(simulator);
          }
          const attach = await xcode.attachSimulator(simulator);
          if (attach.installError) {
            throw new Error(`Failed to install the built app on the simulator: ${attach.installError}`);
          }
          if (
            !attach.installedLastBuild &&
            attach.latestBuild?.installState !== 'installedOnAttachedSimulator'
          ) {
            throw new Error('The simulator is attached, but the built app was not installed on it.');
          }
        } catch (err) {
          this.reporter.stop('failure');
          // Only clean up this workflow's simulator. A supplied device belongs
          // to the caller and must remain available for another build attempt.
          if (simulator && !this.iosInstanceId) {
            await this.client.iosInstances.delete(simulator.metadata.id).catch(() => {});
          }
          throw err;
        }
        this.reporter.stop('success', `Launched app in ${formatDurationMs(Date.now() - launchStart)}`);

        this.runFailureStage = 'stream_url';
        const streamUrl = this.signedStreamUrl(simulator!.status);
        if (!streamUrl) {
          this.error('The iOS instance is ready, but its signed stream URL is missing.');
        }
        return streamUrl;
      });
    } catch (err) {
      if (!recoveryPrinted) {
        this.outputProjectRecovery(recoveryPath, recoveryFromDir);
      }
      throw err;
    }
  }

  // Created before building, unlike a simulator: a Mac build installs only on
  // a Mac that is already attached.
  private async createMacosInstance(
    displayName: string,
    labels: Record<string, string>,
  ): Promise<MacosInstance> {
    const instance = await this.client.macosInstances.create({
      wait: true,
      reuseIfExists: true,
      metadata: { displayName, labels },
    });
    registerCreatedInstance(instance);
    return instance;
  }

  private async readyMacosInstance(id: string): Promise<MacosInstance> {
    const instance = await this.client.macosInstances.get(id);
    if (instance.status.state !== 'ready' || !instance.status.apiUrl) {
      this.error(
        `macOS instance ${id} is ${instance.status.state}, not ready. Create one with \`lim macos create\`, then rerun with its ID.`,
      );
    }
    registerCreatedInstance(instance);
    return instance;
  }

  private outputProjectRecovery(projectPath: string, fromDir = process.cwd()): void {
    this.output('');
    this.output(`Project is available at ${humanPath(projectPath, fromDir)}.`);
    this.output('Open it with your coding agent to continue.');
  }

  private outputNextSteps(projectPath: string, prompt: string): void {
    this.output('');
    this.output('Next steps:');
    this.output('');
    this.output(`- Open ${bold(userFacingAbsolutePath(projectPath))} in your coding agent`);
    this.output('');
    this.output(`- Prompt it: "${prompt}"`);
  }
}

function platformFromInstanceId(id: string): RunPlatform | undefined {
  return RUN_PLATFORMS.find((platform) => id.startsWith(`${platform}_`));
}

function platformLabel(platform: RunPlatform): string {
  return platform === 'macos' ? 'a macOS' : 'an iOS';
}

function iosSampleApps(): SampleApp[] {
  return Object.values(SAMPLE_APPS).filter((sample) => sample.platform === 'ios');
}

function humanPath(absolutePath: string, fromDir = process.cwd()): string {
  const relative = path.relative(fromDir, absolutePath);
  if (!relative) return '.';
  if (relative.startsWith('..') || path.isAbsolute(relative)) return absolutePath;
  return relative;
}

function userFacingAbsolutePath(filePath: string): string {
  const absolutePath = path.resolve(filePath);
  const homeDir = os.homedir();
  if (!homeDir) {
    return absolutePath;
  }
  const relativeToHome = path.relative(homeDir, absolutePath);
  if (relativeToHome === '') {
    return '~';
  }
  if (!relativeToHome.startsWith('..') && !path.isAbsolute(relativeToHome)) {
    return path.join('~', relativeToHome);
  }
  return absolutePath;
}

function interactivePathLabel(value: string): string {
  return value === '.' ? 'current directory' : value;
}

function buildProgressLabel(kind: DetectedProject['kind']): string {
  if (kind === 'expo') {
    return 'Building app (est. 5-10m)';
  }
  return 'Building app (est. 30s-5m)';
}

function samplePrompt(): string {
  return `Change \`Hello, world!\` to \`Hello, ${environmentUserName()}!\` and use Limrun skills.`;
}

function formatDurationMs(ms: number): string {
  if (ms < 1000) {
    return `${ms}ms`;
  }
  const seconds = Math.round(ms / 1000);
  if (seconds < 60) {
    return `${seconds}s`;
  }
  const minutes = Math.floor(seconds / 60);
  const remainder = seconds % 60;
  return remainder === 0 ? `${minutes}m` : `${minutes}m ${remainder}s`;
}

function bold(value: string): string {
  return `\x1b[1m${value}\x1b[22m`;
}

function environmentUserName(): string {
  return process.env['USER'] || process.env['USERNAME'] || safeOsUserName() || 'Limrun';
}

function safeOsUserName(): string | undefined {
  try {
    return os.userInfo().username;
  } catch {
    return undefined;
  }
}
