import { hasSession } from '../lib/session';
import { creationPermissionFlag, delegatedPermissionsFromFlags } from '../lib/delegated-permissions';
import os from 'os';
import path from 'path';
import { Args, Flags } from '@oclif/core';
import prompts from 'prompts';
import { BaseCommand } from '../base-command';
import { ProgressReporter } from '../lib/progress';
import { CONFIG_KEYS, readConfig, registerCreatedInstance, writeConfig } from '../lib/config';
import {
  androidSyncRoot,
  detectAndroidProject,
  detectProject,
  hasIosTarget,
  hasMacosTarget,
  type ProjectDetection,
} from '../lib/project-detection';
import {
  applyProjectEnvApiKey,
  DEFAULT_SAMPLE_KIND,
  ensureLoggedIn,
  ensureSampleRepo,
  installProjectSkills,
  SAMPLE_APPS,
  type SampleApp,
  type SampleKind,
  type SkillInstallResult,
} from '../lib/onboarding';
import {
  captureTelemetryInBackground,
  telemetryErrorCategory,
  type TelemetryProperties,
} from '../lib/telemetry';
import { gradleSnapshotFlags, snapshotFlags } from '../lib/cache-flags';
import { gradleSnapshotConfig, gradleSnapshotPermissions, wantsRestore } from '../lib/cache';
import type { MacosInstance } from '@limrun/api/resources/macos-instances';

const VERSION = require('../../package.json').version;

const XCODE_SKILL = 'limrun-xcode';
const IOS_SIMULATOR_SKILL = 'limrun-ios-simulator';
const EXPO_SKILL = 'limrun-expo-development';
const MACOS_SKILL = 'limrun-macos';
const GRADLE_SKILL = 'limrun-gradle';
const INSTALL_WARNING_PREFIX = 'Warning: failed to sync APK to emulator: ';
const ANDROID_EMULATOR_SKILL = 'limrun-android-emulator';
type DetectedProject = Extract<ProjectDetection, { kind: 'native-ios' | 'expo' }>;
// A project lim run builds: an Xcode or Expo project, or a native Android app.
type RunProject = DetectedProject | { kind: 'android'; projectDir: string };
type RunProjectKind = ProjectDetection['kind'] | 'android' | 'unknown';
type RunFlow = 'existing_project' | 'sample' | 'unknown';
const RUN_PLATFORMS = ['ios', 'macos', 'android', 'windows'] as const;
type RunPlatform = (typeof RUN_PLATFORMS)[number];
type RunFailureStage =
  | 'initialization'
  | 'project_detection'
  | 'project_selection'
  | 'authentication'
  | 'access_check'
  | 'skills_install'
  | 'sample_selection'
  | 'sample_setup'
  | 'instance_create'
  | 'sync'
  | 'build'
  | 'simulator_attach'
  | 'macos_attach'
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
    json: BaseCommand.baseFlags.json,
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
    'snapshot-encryption-key': gradleSnapshotFlags['snapshot-encryption-key'],
    'install-url': Flags.string({
      description: 'Windows only. URL of an MSI or unattended EXE installer to run on the instance.',
    }),
    id: Flags.string({
      description:
        'Existing instance to run the app on, such as the one open in the console: an iOS simulator, a macOS instance, an Android emulator or a Windows instance. Without it, one is created.',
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
    'Build your app, or a working sample when the folder has no project, and run it on a Limrun iOS simulator, macOS instance or Android emulator. For Windows, pass an installer with --install-url.';
  static examples = [
    '<%= config.bin %> run',
    '<%= config.bin %> run ios --id ios_abc123',
    '<%= config.bin %> run macos --id macos_abc123',
    '<%= config.bin %> run macos',
    '<%= config.bin %> run android --id android_abc123',
    '<%= config.bin %> run windows --install-url https://example.com/app.msi',
  ];
  private reporter = new ProgressReporter(() => this.shouldSuppressInfo());
  private runFailureStage: RunFailureStage = 'initialization';
  private platform: RunPlatform = 'ios';
  private iosInstanceId: string | undefined;
  private macosInstanceId: string | undefined;
  private androidInstanceId: string | undefined;

  async run(): Promise<void> {
    const startedAt = Date.now();
    let projectKind: RunProjectKind = 'unknown';
    let flow: RunFlow = 'unknown';
    let quiet = false;
    try {
      const { args, flags } = await this.parse(Run);
      this.setParsedFlags(flags);
      quiet = Boolean(flags.quiet);

      this.runFailureStage = 'project_detection';
      const detection = detectProject(process.cwd());
      const androidDir = detectAndroidProject(process.cwd());
      const instanceId = flags.id ?? flags['ios-id'];
      this.platform = this.resolvePlatform({
        requested: (args.platform as RunPlatform | undefined) ?? (flags['ios-id'] ? 'ios' : undefined),
        instanceId,
        detection,
        androidDir,
      });
      if (flags['ios-id'] && this.platform !== 'ios') this.error('--ios-id requires the iOS platform.');
      if (this.platform === 'windows') {
        await this.runWindows(flags['install-url'], instanceId, flags['api-key']);
        captureTelemetryInBackground(
          'cli_run_completed',
          this.runTelemetryProperties(startedAt, projectKind, flow, quiet),
        );
        return;
      }
      if (flags['install-url']) this.error('--install-url requires lim run windows.');
      if (this.platform === 'android' && flags['snapshot-paths'])
        this.error('--snapshot-paths applies only to Xcode builds.');
      if (this.platform === 'macos') this.macosInstanceId = instanceId;
      else if (this.platform === 'android') this.androidInstanceId = instanceId;
      else this.iosInstanceId = instanceId;
      const project = this.projectForPlatform(detection, androidDir);
      projectKind = project?.kind ?? 'sample';
      captureTelemetryInBackground('cli_run_started', {
        project_kind: projectKind,
        platform: this.platform,
        quiet,
        explicit_simulator: Boolean(this.iosInstanceId),
        explicit_macos: Boolean(this.macosInstanceId),
        explicit_emulator: Boolean(this.androidInstanceId),
      });

      this.runFailureStage = 'project_selection';
      if (project) {
        this.ensureProjectTargetsPlatform(project);
      }
      const useDetectedProject = project ? await this.shouldUseDetectedProject(project) : false;
      flow = project && useDetectedProject ? 'existing_project' : 'sample';
      const envRoot = project && useDetectedProject ? project.projectDir : process.cwd();
      const projectEnvApiKey = flags['api-key'] ? undefined : applyProjectEnvApiKey(envRoot).apiKey;

      this.runFailureStage = 'authentication';
      // A workload may have permission to build without permission to list iOS instances.
      // Let the build check its own grants.
      if (!this.usesWorkloadIdentity()) {
        await ensureLoggedIn({
          version: VERSION,
          apiKey: flags['api-key'],
          log: (message) => this.info(message),
        });
        const allowRetry = !flags['api-key'] && !projectEnvApiKey && !process.env['LIM_API_KEY'];
        this.runFailureStage = 'access_check';
        await this.reporter.withProgress('Checking Limrun access', () => this.validateAuth(allowRetry));
        this.saveFlagApiKey();
      }
      if (project && useDetectedProject) {
        await this.setupExistingProject(project, this.projectSkills(project));
      } else {
        await this.runSampleFlow();
      }

      captureTelemetryInBackground(
        'cli_run_completed',
        this.runTelemetryProperties(startedAt, projectKind, flow, quiet),
      );
    } catch (err) {
      captureTelemetryInBackground('cli_run_failed', {
        ...this.runTelemetryProperties(startedAt, projectKind, flow, quiet),
        failure_stage: this.runFailureStage,
        error_category: telemetryErrorCategory(err),
      });
      throw err;
    }
  }

  private async runWindows(url: string | undefined, id?: string, apiKey?: string): Promise<void> {
    if (!url || !URL.canParse(url) || !['http:', 'https:'].includes(new URL(url).protocol)) {
      this.error('Pass an installer URL with lim run windows --install-url https://example.com/app.msi');
    }
    const roleFlag = creationPermissionFlag(this.parsedFlags);
    if (id && roleFlag) this.error(`${roleFlag} applies only when creating a Windows instance.`);
    this.runFailureStage = 'authentication';
    if (!apiKey) applyProjectEnvApiKey(process.cwd());
    if (!apiKey && !this.usesWorkloadIdentity()) {
      await ensureLoggedIn({
        version: VERSION,
        apiKey: process.env['LIM_API_KEY'],
        log: (message) => this.info(message),
      });
    }
    this.runFailureStage = 'instance_create';
    await this.withAuth(async () => {
      const instance =
        id ?
          await this.client.windowsInstances.get(id)
        : await this.client.windowsInstances.create({
            wait: true,
            spec: { role: { permissions: delegatedPermissionsFromFlags(this.parsedFlags ?? {}) ?? [] } },
          });
      const instanceId = instance.metadata.id;
      try {
        const guest = await this.client.windowsInstances.createClient({ instance, logLevel: 'warn' });
        try {
          const result = await guest.installApp(url, { launchMode: 'ForegroundIfRunning' });
          if (!result.bundleId) this.error('The installer added no launchable Windows app.');
        } finally {
          guest.disconnect();
        }
      } catch (err) {
        if (id) throw err;
        try {
          await this.client.windowsInstances.delete(instanceId);
        } catch {
          const message = err instanceof Error ? err.message : String(err);
          throw new Error(
            `${message} Could not confirm cleanup. Check the VM with lim windows get ${instanceId}.`,
          );
        }
        throw err;
      }
      registerCreatedInstance(instance);
      const consoleUrl = this.consoleStreamUrl(instanceId);
      this.outputResult({ platform: 'windows', instanceId, consoleUrl }, consoleUrl);
    });
  }

  private runTelemetryProperties(
    startedAt: number,
    projectKind: RunProjectKind,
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

  // The project this platform builds: an Android run prefers a native Android
  // app over an Xcode project next to it, and builds an Expo app with Gradle.
  private projectForPlatform(
    detection: ProjectDetection,
    androidDir: string | undefined,
  ): RunProject | undefined {
    if (this.platform === 'android') {
      if (detection.kind === 'expo') return detection;
      if (androidDir) return { kind: 'android', projectDir: androidDir };
    }
    return detection.kind === 'sample' ? undefined : detection;
  }

  private projectSkills(project: RunProject): string[] {
    const expo = project.kind === 'expo' ? [EXPO_SKILL] : [];
    if (this.platform === 'android') return [GRADLE_SKILL, ANDROID_EMULATOR_SKILL, ...expo];
    if (this.platform === 'macos') return [XCODE_SKILL, MACOS_SKILL];
    return [XCODE_SKILL, IOS_SIMULATOR_SKILL, ...expo];
  }

  private async setupExistingProject(detection: RunProject, skillNames: string[]): Promise<void> {
    const projectRoot = detection.projectDir;
    const projectPath = humanPath(projectRoot);
    this.reporter.success(`Detected ${projectLabel(detection, this.platform)} project at ${projectPath}`);
    await this.installSkills(projectRoot, skillNames);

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

    if (this.isJsonEnabled()) return this.outputJson({ platform: this.platform, streamUrl });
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
    androidDir,
  }: {
    requested: RunPlatform | undefined;
    instanceId: string | undefined;
    detection: ProjectDetection;
    androidDir?: string | undefined;
  }): RunPlatform {
    const fromId = instanceId ? platformFromInstanceId(instanceId) : undefined;
    if (requested && fromId && requested !== fromId) {
      this.error(
        `${instanceId} is not ${platformLabel(requested)} instance. Pass its platform: lim run ${fromId}.`,
      );
    }
    if (requested) return requested;
    if (instanceId && !fromId)
      this.error(
        `Can't tell the platform of ${instanceId}. Use an iOS, Android, macOS or Windows instance ID.`,
      );
    if (fromId) return fromId;
    if (
      detection.kind === 'native-ios' &&
      hasMacosTarget(detection.projectDir) &&
      !hasIosTarget(detection.projectDir)
    ) {
      return 'macos';
    }
    // A folder with only an Android app runs on Android; an Xcode or Expo
    // project keeps the iOS default.
    if (detection.kind === 'sample' && androidDir) return 'android';
    return 'ios';
  }

  // Stop before anything is created when the project can't be built for the
  // platform: cloning the Mac sample into someone's iOS or Expo project, or
  // building a Mac-only project for a simulator, is never what they meant.
  private ensureProjectTargetsPlatform(detection: RunProject): void {
    const projectPath = userFacingAbsolutePath(detection.projectDir);
    if (this.platform === 'android') {
      if (detection.kind === 'android' || detection.kind === 'expo') return;
      this.error(
        `Found an iOS project at ${projectPath} with no Android app. Add one, or run this command from ` +
          'an empty folder to clone the Android sample app.',
      );
    }
    if (detection.kind === 'android') return;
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

  private async shouldUseDetectedProject(detection: RunProject): Promise<boolean> {
    if (this.shouldSuppressInfo() || !process.stdin.isTTY || !process.stderr.isTTY) {
      return true;
    }
    const projectPath = interactivePathLabel(humanPath(detection.projectDir));
    const projectKind = projectLabel(detection, this.platform);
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

  // The skills serve the agent that edits the project next. The build does
  // not need them, so a failed install warns and the run goes on.
  private async installSkills(projectRoot: string, skillNames: string[]): Promise<void> {
    this.runFailureStage = 'skills_install';
    let results: SkillInstallResult[];
    try {
      results = await this.reporter.withProgress('Installing Limrun agent skills', () =>
        installProjectSkills({ projectRoot, skillNames }),
      );
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      this.warn(
        `Could not install Limrun agent skills: ${message}. Retry later by running lim skills install in ${userFacingAbsolutePath(
          projectRoot,
        )}.`,
      );
      return;
    }
    this.printSkillSummary(results);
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

  /** Saves a working --api-key when no key is stored, so later commands use the same account. */
  private saveFlagApiKey(): void {
    const flagApiKey = this.parsedFlags?.['api-key'];
    if (
      typeof flagApiKey === 'string' &&
      flagApiKey &&
      !readConfig().apiKey &&
      !hasSession(readConfig().apiEndpoint)
    ) {
      writeConfig({ [CONFIG_KEYS.apiKey]: flagApiKey });
      this.info(`Saved the API key for later ${this.config.bin} commands.`);
    }
  }

  private async promptSampleKind(): Promise<SampleKind> {
    if (this.platform === 'macos' || this.platform === 'android') {
      return this.platform;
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

  private async runSampleFlow(): Promise<void> {
    const cwd = process.cwd();
    this.runFailureStage = 'sample_selection';
    const sampleApp = SAMPLE_APPS[await this.promptSampleKind()];
    this.runFailureStage = 'sample_setup';
    const sample = await this.reporter.withProgress('Setting up sample app', () =>
      ensureSampleRepo({ cwd, sample: sampleApp }),
    );
    const samplePathFromStart = humanPath(sample.path, cwd);
    this.reporter.success(`${sample.reused ? 'Using existing' : 'Cloned'} ${samplePathFromStart}`);
    process.chdir(sample.path);
    if (sampleApp.platform !== 'ios') {
      // The iOS samples ship their skills; install the Mac or Android ones so
      // the agent that opens the sample next has the current workflows.
      const skillNames =
        sampleApp.platform === 'android' ?
          [GRADLE_SKILL, ANDROID_EMULATOR_SKILL]
        : [XCODE_SKILL, MACOS_SKILL];
      await this.installSkills(sample.path, skillNames);
    }

    const streamUrl = await this.buildAndLaunchProject({
      projectRoot: process.cwd(),
      displayName: 'lim-run-sample',
      labels: {
        name: 'lim-go-sample',
        repo: sampleApp.dir,
      },
      progressLabel: buildProgressLabel(
        sampleApp.kind === 'expo56' ? 'expo'
        : sampleApp.platform === 'android' ? 'android'
        : 'native-ios',
      ),
      failureLabel: 'Sample build failed',
      recoveryPath: sample.path,
      recoveryFromDir: cwd,
    });

    if (this.isJsonEnabled()) return this.outputJson({ platform: this.platform, streamUrl });
    this.output('');
    this.output('✨ Click here to see your app:');
    this.output(streamUrl);
    this.outputNextSteps(sample.path, samplePrompt(sampleApp));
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
    if (this.platform === 'android') {
      return this.buildAndLaunchAndroid({
        projectRoot,
        displayName,
        labels,
        progressLabel,
        failureLabel,
        recoveryPath,
        recoveryFromDir,
      });
    }
    this.snapshotProjectPath = projectRoot;
    const cache = this.cacheConfigFromFlags();
    const encryptionKey = this.xcodeSnapshotEncryptionKey(cache, { creates: true });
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
        const requestedAt = Date.now();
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
        if (encryptionKey) {
          // Create does not say whether it reused, so the creation time decides, with slack for
          // clock skew. Reuse matches only this project's labels.
          const created = Date.parse(sandbox.metadata.createdAt) >= requestedAt - 30_000;
          await this.sendXcodeSnapshotKey(sandbox, encryptionKey, undefined, created ? 'created' : 'reused');
        } else if (wantsRestore(cache)) {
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

  // The Gradle counterpart of the Xcode flow: build in a Gradle sandbox, then
  // install on the emulator through the sandbox's emulator attachment.
  private async buildAndLaunchAndroid({
    projectRoot,
    displayName,
    labels,
    progressLabel,
    failureLabel,
    recoveryPath,
    recoveryFromDir,
  }: BuildAndLaunchOptions): Promise<string> {
    this.snapshotProjectPath = projectRoot;
    const config = this.cacheConfigFromFlags('gradle');
    const request = this.gradleSnapshotRequestFromFlags(config);
    const snapshot = request ? undefined : gradleSnapshotConfig(config);
    let recoveryPrinted = false;
    try {
      return await this.withAuth(async () => {
        // A supplied emulator is attached before building so each build
        // installs on it; a new one is created only after a successful build.
        this.runFailureStage = 'emulator_attach';
        let emulator =
          this.androidInstanceId ? await this.client.androidInstances.get(this.androidInstanceId) : undefined;
        this.runFailureStage = 'instance_create';
        const sandbox = await this.reporter.withProgress('Preparing a Limrun Gradle build sandbox', () =>
          this.client.gradleInstances.create({
            wait: true,
            spec: {
              role: {
                permissions: [
                  ...(delegatedPermissionsFromFlags(this.parsedFlags ?? {}) ?? []),
                  ...(request ? gradleSnapshotPermissions(request) : []),
                ],
              },
              ...(snapshot ? { snapshot } : {}),
            },
            metadata: { displayName, labels },
          }),
        );
        registerCreatedInstance(sandbox);
        const gradle = await this.client.gradleInstances.createClient({
          instance: sandbox,
          logLevel: 'warn',
        });

        if (request) await this.requestGradleSnapshot(sandbox.metadata.id, gradle, request);
        else if (wantsRestore(snapshot)) await this.awaitCacheRestore(sandbox.metadata.id, 'gradle');

        if (emulator) {
          this.runFailureStage = 'emulator_attach';
          await this.reporter.withProgress('Attaching your Android emulator before building', () =>
            gradle.attachEmulator(emulator!),
          );
          // An installError here belongs to an older build on a reused sandbox.
        }

        this.runFailureStage = 'sync';
        const root = androidSyncRoot(projectRoot);
        await this.reporter.withProgress('Syncing project to the sandbox', () =>
          gradle.sync(root, { watch: false }),
        );

        this.runFailureStage = 'build';
        const build = gradle.gradlebuild(
          root === projectRoot ? undefined : { projectPath: path.relative(root, projectRoot) },
        );
        this.reporter.start(progressLabel);
        build.stdout.on('data', (line: string) => this.reporter.appendLog(line));
        let installWarning: string | undefined;
        build.stderr.on('data', (line: string) => {
          // The sandbox installs on an attached emulator before the build
          // exits, and reports a failed install only as this warning.
          if (line.startsWith(INSTALL_WARNING_PREFIX))
            installWarning = line.slice(INSTALL_WARNING_PREFIX.length);
          this.reporter.appendLog(line);
        });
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
          this.error(`${failureLabel}${reason}${snapshotTip}`, {
            exit: result.exitCode,
          });
        }
        this.reporter.stop('success', `Built in ${formatDurationMs(Date.now() - buildStart)}`);
        if (snapshotTip) this.info(snapshotTip.trim());

        this.runFailureStage = 'emulator_attach';
        this.reporter.start('Installing app on a Limrun Android emulator');
        const installStart = Date.now();
        try {
          let status;
          if (emulator) {
            // The attached emulator received the build before it exited.
            status = {
              ...(await gradle.getEmulator()),
              ...(installWarning && { installError: installWarning }),
            };
          } else {
            emulator = await this.client.androidInstances.create({
              spec: { role: { permissions: [] } },
              wait: true,
              metadata: { displayName, labels },
            });
            registerCreatedInstance(emulator);
            // Attaching installs the APK the sandbox just built.
            status = await gradle.attachEmulator(emulator);
          }
          if (status.installError) {
            throw new Error(
              `Failed to install the built app on the emulator: ${status.installError}` +
                installHint(status.installError, emulator.metadata.id),
            );
          }
          if (!status.installedLastBuild) {
            throw new Error('The emulator is attached, but the built app was not installed on it.');
          }
        } catch (err) {
          this.reporter.stop('failure');
          // Only clean up this workflow's emulator; a supplied one belongs to the caller.
          if (emulator && !this.androidInstanceId) {
            await this.client.androidInstances.delete(emulator.metadata.id).catch(() => {});
          }
          throw err;
        }
        this.reporter.stop('success', `Installed app in ${formatDurationMs(Date.now() - installStart)}`);

        this.runFailureStage = 'stream_url';
        return this.signedStreamUrl(emulator.status) ?? this.consoleStreamUrl(emulator.metadata.id);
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
  return { macos: 'a macOS', ios: 'an iOS', android: 'an Android', windows: 'a Windows' }[platform];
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

// A debug build from another sandbox carries another debug key, and Android
// refuses to update an app signed with a different one.
function installHint(error: string, emulatorId: string): string {
  const pkg = error.match(/Existing package (\S+) signatures do not match/)?.[1];
  if (!pkg) return '';
  return `\nThe app on the emulator was signed by another build. Remove it, then rerun:\n  lim android adb-shell --id ${emulatorId} -- pm uninstall ${pkg}`;
}

function projectLabel(project: RunProject, platform: RunPlatform): string {
  if (project.kind === 'android') return 'an Android';
  if (project.kind === 'expo') return 'an Expo';
  return platform === 'macos' ? 'a Mac' : 'an iOS';
}

function buildProgressLabel(kind: RunProject['kind']): string {
  if (kind === 'expo') {
    return 'Building app (est. 5-10m)';
  }
  if (kind === 'android') {
    return 'Building app (est. 1-5m)';
  }
  return 'Building app (est. 30s-5m)';
}

function samplePrompt(sample: SampleApp): string {
  if (sample.platform === 'android') {
    return `Change \`Hello Android!\` to \`Hello ${environmentUserName()}!\` and use Limrun skills.`;
  }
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
