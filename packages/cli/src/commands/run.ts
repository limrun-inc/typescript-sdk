import { delegatedPermissionsFromFlags } from '../lib/delegated-permissions';
import os from 'os';
import path from 'path';
import { Flags } from '@oclif/core';
import prompts from 'prompts';
import { BaseCommand } from '../base-command';
import { ProgressReporter } from '../lib/progress';
import { readConfig, registerCreatedInstance } from '../lib/config';
import {
  detectProjects,
  projectPlatform,
  type DetectedProject,
  type ProjectDetection,
  type ProjectPlatform,
} from '../lib/project-detection';
import {
  applyProjectEnvApiKey,
  DEFAULT_SAMPLE_KIND,
  ensureLoggedIn,
  ensureProjectEnvApiKey,
  ensureSampleRepo,
  installProjectSkills,
  SAMPLE_APPS,
  type SampleKind,
  type SkillInstallResult,
} from '../lib/onboarding';
import { captureTelemetry, telemetryErrorCategory, type TelemetryProperties } from '../lib/telemetry';
import { snapshotFlags } from '../lib/cache-flags';
import { gradleSnapshotConfig, wantsRestore } from '../lib/cache';

const VERSION = require('../../package.json').version;

const XCODE_SKILL = 'limrun-xcode';
const IOS_SIMULATOR_SKILL = 'limrun-ios-simulator';
const EXPO_SKILL = 'limrun-expo-development';
const GRADLE_SKILL = 'limrun-gradle';
const ANDROID_EMULATOR_SKILL = 'limrun-android-emulator';
const PROJECT_SKILLS: Record<DetectedProject['kind'], string[]> = {
  'native-ios': [XCODE_SKILL, IOS_SIMULATOR_SKILL],
  expo: [XCODE_SKILL, IOS_SIMULATOR_SKILL, EXPO_SKILL],
  android: [GRADLE_SKILL, ANDROID_EMULATOR_SKILL],
};
type RunFlow = 'existing_project' | 'sample' | 'unknown';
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
  | 'emulator_attach'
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
  static flags = {
    ...BaseCommand.permissionFlags,
    ...snapshotFlags,
    'ios-id': Flags.string({
      description:
        'Attach this existing iOS simulator before building, so the console can stream build output live.',
    }),
    'android-id': Flags.string({
      description: 'Install the Android build on this existing emulator instead of creating one.',
    }),
    platform: Flags.string({
      description:
        'Platform to run when the folder has both an iOS (or Expo) and an Android project, such as a Kotlin Multiplatform app. Defaults to iOS.',
      options: ['ios', 'android'],
    }),
  };
  static hiddenAliases = ['go'];
  static summary = 'Get started with Limrun';
  static description = 'Prepare your app for Limrun, or launch a working sample in a cloud simulator.';
  static examples = [
    '<%= config.bin %> run',
    '<%= config.bin %> run --ios-id ios_abc123',
    '<%= config.bin %> run --platform android --android-id android_abc123',
  ];
  private reporter = new ProgressReporter(() => this.shouldSuppressInfo());
  private runFailureStage: RunFailureStage = 'initialization';
  private iosInstanceId: string | undefined;
  private androidInstanceId: string | undefined;

  async run(): Promise<void> {
    const startedAt = Date.now();
    let projectKind: ProjectDetection['kind'] | 'unknown' = 'unknown';
    let flow: RunFlow = 'unknown';
    let quiet = false;
    try {
      const { flags } = await this.parse(Run);
      this.setParsedFlags(flags);
      quiet = Boolean(flags.quiet);
      this.iosInstanceId = flags['ios-id'];
      this.androidInstanceId = flags['android-id'];
      // An emulator ID only makes sense for the Android project, so it picks that one.
      const platform =
        (flags.platform as ProjectPlatform | undefined) ?? (this.androidInstanceId ? 'android' : undefined);

      this.runFailureStage = 'project_detection';
      const projects = detectProjects(process.cwd());
      const candidates =
        platform ? projects.filter((project) => projectPlatform(project) === platform) : projects;
      projectKind = candidates[0]?.kind ?? 'sample';
      await captureTelemetry('cli_run_started', {
        project_kind: projectKind,
        quiet,
        explicit_simulator: Boolean(this.iosInstanceId),
      });
      // A requested platform never falls back to cloning the iOS sample into this folder.
      if (platform && candidates.length === 0) {
        this.error(
          platform === 'android' ?
            'No Android app project found. Run lim run in the folder that holds settings.gradle(.kts), or omit --platform.'
          : 'No iOS or Expo project found. Run lim run in the project folder, or omit --platform.',
        );
      }

      this.runFailureStage = 'project_selection';
      const project = candidates.length > 0 ? await this.selectProject(candidates) : undefined;
      if (project) projectKind = project.kind;
      flow = project ? 'existing_project' : 'sample';
      const envRoot = project ? project.projectDir : process.cwd();
      const projectEnvApiKey = flags['api-key'] ? undefined : applyProjectEnvApiKey(envRoot).apiKey;

      this.runFailureStage = 'authentication';
      await ensureLoggedIn({
        version: VERSION,
        apiKey: flags['api-key'],
        log: (message) => this.info(message),
      });

      const apiKey = flags['api-key'] || readConfig().apiKey;
      const allowAuthRetry = !flags['api-key'] && !projectEnvApiKey && !process.env['LIM_API_KEY'];
      if (project) {
        await this.setupExistingProject(project, apiKey, allowAuthRetry);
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
    detection: DetectedProject,
    apiKey: string,
    allowAuthRetry: boolean,
  ): Promise<void> {
    const projectRoot = detection.projectDir;
    const projectPath = humanPath(projectRoot);
    this.runFailureStage = 'access_check';
    await this.reporter.withProgress('Checking Limrun access', () => this.validateAuth(allowAuthRetry));
    this.reporter.success(`Detected ${projectKindLabel(detection.kind)} at ${projectPath}`);
    this.runFailureStage = 'skills_install';
    const results = await this.reporter.withProgress('Installing Limrun agent skills', () =>
      installProjectSkills({ projectRoot, skillNames: PROJECT_SKILLS[detection.kind] }),
    );
    this.printSkillSummary(results);
    this.runFailureStage = 'env_setup';
    this.printEnvWarnings(ensureProjectEnvApiKey(projectRoot, apiKey).warnings);
    this.reporter.success('Configured .env for Limrun');

    const launch =
      detection.kind === 'android' ? this.buildAndLaunchAndroidProject : this.buildAndLaunchProject;
    const streamUrl = await launch.call(this, {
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

  /**
   * Asks which detected project to use, or whether to run the sample instead.
   * Without a terminal it takes the first project and names the others.
   */
  private async selectProject(projects: DetectedProject[]): Promise<DetectedProject | undefined> {
    if (this.shouldSuppressInfo() || !process.stdin.isTTY || !process.stderr.isTTY) {
      const [first, ...others] = projects;
      for (const other of others) {
        this.info(
          `Also found ${projectKindLabel(other.kind)} at ${humanPath(other.projectDir)}. ` +
            `Run it with: lim run --platform ${projectPlatform(other)}`,
        );
      }
      return first;
    }
    const message =
      projects.length === 1 ?
        `Found ${projectKindLabel(projects[0]!.kind)} at ${interactivePathLabel(
          humanPath(projects[0]!.projectDir),
        )}. What do you want to use?`
      : 'Found more than one project. What do you want to use?';
    const response = await prompts(
      {
        type: 'select',
        name: 'choice',
        message,
        choices: [
          ...projects.map((project, index) => ({
            title:
              projects.length === 1 ?
                `Use ${interactivePathLabel(humanPath(project.projectDir))}`
              : `${capitalize(projectKindLabel(project.kind))} at ${interactivePathLabel(
                  humanPath(project.projectDir),
                )}`,
            value: index,
          })),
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
    return typeof response.choice === 'number' ? projects[response.choice] : undefined;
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
    if (this.shouldSuppressInfo() || !process.stdin.isTTY || !process.stderr.isTTY) {
      return DEFAULT_SAMPLE_KIND;
    }
    const response = await prompts(
      {
        type: 'select',
        name: 'kind',
        message: 'Which sample project do you want to run?',
        choices: Object.values(SAMPLE_APPS).map((sample) => ({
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

        this.runFailureStage = 'sync';
        await this.reporter.withProgress('Syncing project to the sandbox', () =>
          xcode.sync(projectRoot, { watch: false }),
        );

        this.runFailureStage = 'build';
        const build = xcode.xcodebuild();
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

  private async buildAndLaunchAndroidProject({
    projectRoot,
    displayName,
    labels,
    progressLabel,
    failureLabel,
    recoveryPath,
    recoveryFromDir,
  }: BuildAndLaunchOptions): Promise<string> {
    this.snapshotProjectPath = projectRoot;
    const snapshot = gradleSnapshotConfig(this.cacheConfigFromFlags('gradle'));
    let recoveryPrinted = false;
    try {
      return await this.withAuth(async () => {
        // Resolve a supplied emulator before allocating a builder, so a wrong ID
        // fails fast. New emulators are created after a successful build.
        this.runFailureStage = 'emulator_attach';
        let emulator =
          this.androidInstanceId ? await this.client.androidInstances.get(this.androidInstanceId) : undefined;
        this.runFailureStage = 'instance_create';
        const sandbox = await this.reporter.withProgress('Preparing a Limrun Gradle build sandbox', () =>
          this.client.gradleInstances.create({
            wait: true,
            reuseIfExists: true,
            spec: {
              role: { permissions: delegatedPermissionsFromFlags(this.parsedFlags ?? {}) ?? [] },
              ...(snapshot ? { snapshot } : {}),
            },
            metadata: {
              displayName,
              labels,
            },
          }),
        );
        registerCreatedInstance(sandbox);
        if (wantsRestore(snapshot)) {
          await this.awaitCacheRestore(sandbox.metadata.id, 'gradle');
        }

        const gradle = await this.client.gradleInstances.createClient({
          instance: sandbox,
          logLevel: this.shouldSuppressInfo() ? 'warn' : 'info',
        });

        this.runFailureStage = 'sync';
        await this.reporter.withProgress('Syncing project to the sandbox', () =>
          gradle.sync(projectRoot, { watch: false }),
        );

        this.runFailureStage = 'build';
        // No tasks: the sandbox runs assembleDebug, which yields the APK the emulator installs.
        const build = gradle.gradlebuild();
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
        const snapshotTip = await this.buildSnapshotTip(sandbox.metadata.id, 'gradle');
        if (result.exitCode !== 0) {
          this.reporter.stop('failure');
          this.outputProjectRecovery(recoveryPath, recoveryFromDir);
          recoveryPrinted = true;
          const reason =
            result.timedOut && result.incomplete ?
              `: ${result.incomplete.message}`
            : ` with exit code ${result.exitCode}`;
          this.error(`${failureLabel}${reason}${snapshotTip}`, { exit: result.exitCode });
        }
        this.reporter.stop('success', `Built in ${formatDurationMs(Date.now() - buildStart)}`);
        if (snapshotTip) this.info(snapshotTip.trim());

        // Attaching the emulator makes the sandbox install the APK it just built.
        this.runFailureStage = 'emulator_attach';
        this.reporter.start('Launching app in a Limrun Android emulator');
        const launchStart = Date.now();
        try {
          if (!emulator) {
            emulator = await this.client.androidInstances.create({
              spec: { role: { permissions: [] } },
              wait: true,
              reuseIfExists: true,
              metadata: {
                displayName,
                labels,
              },
            });
            registerCreatedInstance(emulator);
          }
          const attach = await gradle.attachEmulator(emulator);
          if (attach.installError) {
            throw new Error(`Failed to install the built app on the emulator: ${attach.installError}`);
          }
          if (!attach.installedLastBuild) {
            throw new Error('The emulator is attached, but the built app was not installed on it.');
          }
        } catch (err) {
          this.reporter.stop('failure');
          // Keep the emulator: reuseIfExists may have returned one an earlier run
          // created, and an unused one stops after its inactivity timeout.
          if (emulator) {
            this.info(`Retry on the same emulator with: lim run --android-id ${emulator.metadata.id}`);
          }
          throw err;
        }
        this.reporter.stop('success', `Launched app in ${formatDurationMs(Date.now() - launchStart)}`);

        this.runFailureStage = 'stream_url';
        const streamUrl = this.signedStreamUrl(emulator!.status);
        if (!streamUrl) {
          this.error('The Android instance is ready, but its signed stream URL is missing.');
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
  if (kind === 'android') {
    return 'Building app (est. 1-10m)';
  }
  return 'Building app (est. 30s-5m)';
}

function projectKindLabel(kind: DetectedProject['kind']): string {
  switch (kind) {
    case 'native-ios':
      return 'an iOS project';
    case 'expo':
      return 'an Expo project';
    case 'android':
      return 'an Android project';
  }
}

function capitalize(value: string): string {
  return value.charAt(0).toUpperCase() + value.slice(1);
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
