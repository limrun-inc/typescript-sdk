import { BuildFailureHints, printBuildHints } from '../../lib/build-failure-hints';
import { secretEnvFlags, secretFileFlags } from '../../lib/secret-env-flags';
import { parseSecretEnv, parseSecretFiles } from '../../lib/secret-env';
import { resolvePlayCredentialSecret } from '../../lib/google-auth';
import { readFile } from 'node:fs/promises';
import { Args, Flags } from '@oclif/core';
import { type GradleBuildOptions } from '@limrun/api';
import { BaseCommand } from '../../base-command';
import { compileIgnorePatterns } from '../../lib/ignore-patterns';
import { syncFlags } from '../../lib/sync-flags';
import { gradleSnapshotFlags } from '../../lib/cache-flags';
import { parseAdditionalFileFlags } from '../../lib/additional-files';
import {
  gradleAndroidABIs,
  gradleBuildOptionsFromFlags,
  tasksIncludeBundle,
} from '../../lib/gradle-build-options';
import {
  readProvidedSigning,
  resolveApplicationId,
  resolveEscrowedSigning,
  saveProvidedKey,
  type InlineGradleSigning,
} from '../../lib/gradle-signing';
import { formatDurationMs } from '../../lib/duration';
import { formatBytes } from '../../lib/bytes';
import { repeatableFlagFromEnv } from '../../lib/repeatable-flag-env';

export default class GradleBuild extends BaseCommand {
  static summary = 'Build an Android project on a gradle instance';
  static description =
    'Sync a local Android project once, then run its Gradle wrapper remotely with streaming output. ' +
    'Use `--upload` to store the artifact, or `--detach` for a headless build that returns as soon as the build starts, optionally with a webhook for the terminal result.';

  static examples = [
    "<%= config.bin %> gradle build --file-from-secret '~/.npmrc=packages/npmrc'",
    '<%= config.bin %> gradle build',
    '<%= config.bin %> gradle build ./my-app --upload myapp.apk',
    '<%= config.bin %> gradle build --snapshot-key myapp-pr51 --snapshot-restore-keys "myapp-pr51,myapp-main"',
    '<%= config.bin %> gradle build --snapshot-key myapp-main --snapshot-encryption-key "$(cat snapshot.key)"',
    '<%= config.bin %> gradle build --task bundleRelease',
    '<%= config.bin %> gradle build --id <gradle-instance-ID> --project-path android',
    '<%= config.bin %> gradle build ./my-monorepo --expo-app-dir apps/mobile',
    '<%= config.bin %> gradle build ./my-app --additional-file "$HOME/.npmrc=~/.npmrc"',
    '<%= config.bin %> gradle build --sign --upload myapp.aab',
    '<%= config.bin %> gradle build --keystore upload.jks --keystore-password *** --key-alias upload --key-password *** --save-key',
    '<%= config.bin %> gradle build ./my-app --webhook-url https://ci.example.com/hooks/limrun --webhook-header Authorization="Bearer $HOOK_SECRET"',
    '<%= config.bin %> gradle build ./my-app --detach --inactivity-timeout 3s',
    '<%= config.bin %> gradle build ./my-app --detach --webhook-url https://ci.example.com/hooks/limrun --webhook-label pipeline=release --webhook-label commit="$GIT_SHA"',
    'LIM_WEBHOOK_URL=https://ci.example.com/hooks/limrun LIM_WEBHOOK_HEADERS="Authorization=Bearer $HOOK_SECRET" <%= config.bin %> gradle build ./my-app --detach',
    '<%= config.bin %> gradle build --sign --upload-to-playstore --playstore-service-account service-account.json',
  ];

  static args = {
    path: Args.string({
      description: 'Local project path to sync. Defaults to the current directory.',
      required: false,
    }),
  };

  static flags = {
    env: Flags.string({
      description: 'Environment variable in KEY=VALUE form. Repeat for multiple variables.',
      multiple: true,
      multipleNonGreedy: true,
    }),
    ...BaseCommand.baseFlags,
    ...secretEnvFlags,
    ...secretFileFlags,
    ...gradleSnapshotFlags,
    ...BaseCommand.permissionFlags,
    ...BaseCommand.tunnelFlags,
    'additional-file': syncFlags['additional-file'],
    id: Flags.string({
      description: 'Gradle instance ID to build on. Defaults to the last used or a newly created one.',
    }),
    'inactivity-timeout': Flags.string({
      description:
        'Inactivity timeout for the instance created by this build (for example 3s, 1m). Forces a fresh instance and cannot be combined with --id. Active builds count as activity.',
    }),
    task: Flags.string({
      description: 'Gradle task to run, such as assembleDebug. Repeat for multiple tasks.',
      multiple: true,
    }),
    'project-path': Flags.string({
      description:
        'Relative path to the Gradle root inside the synced project, for when auto-discovery is ambiguous.',
    }),
    'expo-no-clean': Flags.boolean({
      description:
        "Pass --no-clean to Expo prebuild to preserve the existing native directory. Omit to use the installed Expo CLI's default. Does not force prebuild to run.",
      default: false,
    }),
    'expo-app-dir': Flags.string({
      description:
        'Relative path from the synced workspace root to the Expo app directory. Use for monorepos or ambiguous workspaces. Setting this (or --abi) opts the whole build into the Expo pipeline (dependency install, expo prebuild), which requires a detected Expo app.',
    }),
    abi: Flags.string({
      description:
        "Android ABI to build. Setting this (or --expo-app-dir) opts the whole build into the Expo pipeline, which requires a detected Expo app. Repeat for multiple ABIs; 'all' keeps the project's own configuration. Omitting builds x86_64 (what Limrun Android instances run) for Expo-pipeline builds, except for release and bundle tasks, which keep the project's configuration.",
      multiple: true,
      options: [...gradleAndroidABIs],
    }),
    upload: Flags.string({ description: 'Upload the resulting APK or AAB as an asset with this name' }),
    'upload-ttl': Flags.string({
      dependsOn: ['upload'],
      description:
        "TTL of the uploaded asset as a Go duration (e.g. 24h, 30m). Defaults to 336h (14 days); each build upload pushes the asset's expiry that far out from the upload.",
    }),
    'signed-upload-url': Flags.string({
      description:
        'Presigned URL to upload the resulting APK or AAB to. Defaults to LIM_SIGNED_UPLOAD_URL, unless --upload already names a destination.',
      // A `default` rather than `env` so the variable never lands alongside
      // --upload: it is ambient wrapper configuration, and the two flags
      // name different destinations, so an env value must not read as the
      // contradiction that two explicit flags do.
      default: async ({ flags }) => (flags['upload'] ? undefined : process.env['LIM_SIGNED_UPLOAD_URL']),
    }),
    sign: Flags.boolean({
      description:
        "Sign the release build with the organization's escrowed upload key for this app, generating and escrowing one on first use. Makes bundleRelease the default task.",
      default: false,
    }),
    'application-id': Flags.string({
      description:
        'Android application ID naming the escrowed key. Defaults to the value detected from app.json or app/build.gradle.',
    }),
    keystore: Flags.string({
      description:
        'Path to your own upload keystore for release signing. Requires --keystore-password, --key-alias and --key-password.',
    }),
    'keystore-password': Flags.string({
      description: 'Password of the --keystore file.',
      env: 'LIM_KEYSTORE_PASSWORD',
    }),
    'key-alias': Flags.string({ description: 'Alias of the signing key inside the --keystore file.' }),
    'key-password': Flags.string({
      description: 'Password of the key behind --key-alias.',
      env: 'LIM_KEY_PASSWORD',
    }),
    'save-key': Flags.boolean({
      description:
        "Escrow the provided --keystore as the organization's upload key for this app, so later builds can use --sign. Fails if a different key is already escrowed.",
      default: false,
    }),
    'webhook-url': Flags.string({
      description:
        'HTTPS URL that the build daemon POSTs a JSON payload to once the build reaches a terminal state, carrying the result and a console debug link. Must be a public DNS host; IP-literal and private targets are rejected. Delivery is best-effort and never fails the build.',
      env: 'LIM_WEBHOOK_URL',
    }),
    'webhook-header': Flags.string({
      description:
        'Header to set verbatim on the webhook request as NAME=VALUE, for example Authorization="Bearer $SECRET". Requires --webhook-url. Repeat for multiple headers (at most 16). Defaults to LIM_WEBHOOK_HEADERS, which holds several headers separated by commas; write a literal comma inside a value as \\,.',
      multiple: true,
      // A `default` rather than `env`: oclif hands a `multiple` flag its env
      // value unsplit and unwrapped, which would put a bare string behind a
      // string[] type. See repeatableFlagFromEnv.
      default: async () => repeatableFlagFromEnv('LIM_WEBHOOK_HEADERS'),
    }),
    'webhook-label': Flags.string({
      description:
        'Label echoed verbatim in the webhook payload\'s "labels" field as KEY=VALUE, for example pipeline=release, so your endpoint can correlate the callback with its own context. Requires --webhook-url. Repeat for multiple labels (at most 32; key and value at most 64 printable ASCII characters each). Defaults to LIM_WEBHOOK_LABELS, which holds several labels separated by commas; write a literal comma inside a value as \\,.',
      multiple: true,
      default: async () => repeatableFlagFromEnv('LIM_WEBHOOK_LABELS'),
    }),
    'upload-to-playstore': Flags.boolean({
      description:
        'Publish the signed AAB to a Google Play track after a successful build. Requires signing. Uses the Google sign-in saved by lim android play auth unless --playstore-secret, --playstore-service-account or --playstore-access-token is given; the app listing must already exist in Play Console.',
      default: false,
    }),
    'playstore-service-account': Flags.string({
      description:
        'Path to a service-account JSON key whose email is invited in Play Console, for --upload-to-playstore.',
    }),
    'playstore-secret': Flags.string({
      description:
        'Name of a Limrun secret holding the Play credential for --upload-to-playstore: a service account saved in the Console, or a Google sign-in saved by lim android play auth. The build reads it; it never reaches this computer.',
    }),
    'playstore-access-token': Flags.string({
      description:
        'Short-lived Google OAuth token carrying androidpublisher scope. Prefer LIM_PLAYSTORE_ACCESS_TOKEN so the token is not exposed in shell history.',
      env: 'LIM_PLAYSTORE_ACCESS_TOKEN',
    }),
    'playstore-track': Flags.string({
      description:
        "Play track ID for --upload-to-playstore: internal (default), alpha, beta, production, or a custom track. Publishing replaces the track's existing releases.",
    }),
    'playstore-release-status': Flags.string({
      description:
        'completed makes the release live on the track; draft commits it without rollout. Required explicitly for the production track.',
      options: ['draft', 'completed'],
    }),
    'playstore-package': Flags.string({
      description: 'Package name to publish under. Omit to read it from the built AAB.',
    }),
    detach: Flags.boolean({
      description:
        'Return after the remote build is accepted instead of streaming logs and waiting for completion. Check it later with `lim gradle logs`; optionally use --webhook-url to receive the terminal result.',
      default: false,
    }),
    'auto-version-code': Flags.boolean({
      description:
        'Set the versionCode to one more than the highest already on Google Play before the build, so repeat publishes never collide. Requires --upload-to-playstore; needs a static app.json (Expo) or a single literal versionCode in the conventional app/ module build script (native).',
    }),
    'basis-cache-dir': Flags.string({
      description: 'Directory for the client-side folder-sync cache.',
    }),
    ignore: Flags.string({
      description:
        "Unanchored regular expression matched against relative paths to exclude from sync, not a gitignore pattern: escape dots and anchor it, for example --ignore '^\\.next/'. Repeat for multiple patterns.",
      multiple: true,
    }),
    include: Flags.string({
      description:
        'Unanchored regular expression matched against relative paths to force-sync even when excluded by --ignore, a built-in rule or .gitignore. Repeat for multiple patterns.',
      multiple: true,
    }),
  };

  async run(): Promise<void> {
    const { args, flags } = await this.parse(GradleBuild);
    this.setParsedFlags(flags);
    // Validate flags before withAuth: resolveGradleTargetOrCreate may
    // auto-create a billed instance, which a doomed flag combination must
    // never reach.
    let options: GradleBuildOptions;
    let additionalFiles: ReturnType<typeof parseAdditionalFileFlags>;
    let applicationId: string | undefined;
    let providedSigning: InlineGradleSigning | undefined;
    const syncPath = args.path ?? process.cwd();
    this.snapshotProjectPath = syncPath;
    try {
      additionalFiles = parseAdditionalFileFlags(flags['additional-file']);
      options = gradleBuildOptionsFromFlags(flags);
      if (flags.sign || flags['save-key']) {
        applicationId = resolveApplicationId({
          explicit: flags['application-id'],
          syncPath,
          expoAppDir: flags['expo-app-dir'],
          projectPath: flags['project-path'],
        });
      }
      if (flags.keystore) {
        options.signing = providedSigning = readProvidedSigning({
          keystore: flags.keystore,
          keystorePassword: flags['keystore-password'],
          keyAlias: flags['key-alias'],
          keyPassword: flags['key-password'],
        });
      }
    } catch (err) {
      return this.error(err instanceof Error ? err.message : String(err));
    }
    if (flags.id && flags['inactivity-timeout']) {
      return this.error(
        '--inactivity-timeout controls a newly created instance and cannot be combined with --id.',
      );
    }
    if (flags['upload-to-playstore']) {
      let credential: Pick<
        NonNullable<GradleBuildOptions['playstore']>,
        'accessToken' | 'serviceAccountJsonBase64' | 'credentialsSecret'
      > = {};
      if (flags['playstore-service-account']) {
        try {
          credential = {
            serviceAccountJsonBase64: (await readFile(flags['playstore-service-account'])).toString('base64'),
          };
        } catch (err) {
          return this.error(
            `Failed to read --playstore-service-account file at ${flags['playstore-service-account']}: ${
              err instanceof Error ? err.message : err
            }`,
          );
        }
      } else if (flags['playstore-access-token']) {
        credential = { accessToken: flags['playstore-access-token'] };
      }
      options.playstore = {
        ...credential,
        ...(flags['auto-version-code'] && { autoIncrementVersionCode: true }),
        ...(flags['playstore-track'] && { track: flags['playstore-track'] }),
        ...(flags['playstore-release-status'] && {
          releaseStatus: flags['playstore-release-status'] as 'draft' | 'completed',
        }),
        ...(flags['playstore-package'] && { packageName: flags['playstore-package'] }),
      };
    }

    await this.withAuth(async () => {
      // Secret lookups run BEFORE resolveGradleTargetOrCreate for the same
      // reason flag validation does: a failure here must not leave a freshly
      // created billed instance behind.
      const credentialPermissions: string[] = [];
      if (
        options.playstore &&
        !options.playstore.accessToken &&
        !options.playstore.serviceAccountJsonBase64
      ) {
        const secret = await resolvePlayCredentialSecret(this.client, flags['playstore-secret']);
        options.playstore.credentialsSecret = secret.target;
        credentialPermissions.push(secret.permission);
      }
      if (applicationId && flags['save-key'] && providedSigning) {
        const saved = await saveProvidedKey(this.client, applicationId, providedSigning);
        this.info(
          saved ?
            `Saved the provided keystore as the organization's upload key for ${applicationId}.`
          : `The provided keystore is already saved for ${applicationId}.`,
        );
      } else if (applicationId && flags.sign) {
        const { signing, permission, created } = await resolveEscrowedSigning(this.client, applicationId);
        options.signing = signing;
        credentialPermissions.push(permission);
        this.info(
          `Signing with the organization's upload key for ${applicationId} (${
            created ? 'newly generated' : 'existing'
          }).`,
        );
      }

      const target = await this.resolveGradleTargetOrCreate(flags.id);
      const id = target.id;
      options.envFromSecret = parseSecretEnv(flags['env-from-secret']);
      options.fileFromSecret = parseSecretFiles(flags['file-from-secret']);
      await this.ensureSecretPermissions(id, options.envFromSecret, options.fileFromSecret);
      if (credentialPermissions.length) await this.ensureInstancePermissions(id, credentialPermissions);
      const gradleClient = await this.resolveGradleClient(target);
      await this.applyGradleSnapshotToTarget(target, gradleClient, flags);
      if (options.upload?.target && flags.upload) {
        await this.ensureUploadPermissions(id, flags.upload);
      }

      this.info(`Syncing ${syncPath} to instance ${id}...`);
      const syncStart = Date.now();
      const syncResult = await gradleClient.sync(syncPath, {
        additionalFiles,
        basisCacheDir: flags['basis-cache-dir'],
        ignore: compileIgnorePatterns(flags.ignore),
        include: compileIgnorePatterns(flags.include),
      });
      const syncDuration = formatDurationMs(Date.now() - syncStart);
      const syncedSize =
        syncResult.bytesSent !== undefined ? ` (${formatBytes(syncResult.bytesSent)} sent)` : '';
      this.info(`Sync completed in ${syncDuration}${syncedSize}.`);

      this.info('Starting gradle build...');
      const proc = gradleClient.gradlebuild(options);

      if (flags.detach) {
        const execId = await proc.detach();
        const webhookUrl = flags['webhook-url'];
        const consoleUrl = this.consoleBuildUrl(id);
        const logsCommand = `lim gradle logs ${execId} --id ${id}`;
        if (this.isJsonEnabled()) {
          this.outputJson({
            instanceId: id,
            execId,
            consoleUrl,
            logsCommand,
            ...(webhookUrl && { webhookUrl }),
          });
        } else {
          this.output(`Build started (exec ID ${execId}) on instance ${id}.`);
          this.output(`Console: ${consoleUrl}`);
          this.output(`Logs: ${logsCommand}`);
          if (webhookUrl) {
            this.output(`Completion will be reported by webhook to ${webhookUrl}.`);
          }
        }
        return;
      }

      const failureHints = new BuildFailureHints('gradle', proc);
      proc.command.on('data', (line: string) => {
        if (this.isJsonEnabled()) this.outputEvent({ type: 'command', line });
        else process.stdout.write(`$ ${line}\n`);
      });

      proc.stdout.on('data', (line: string) => {
        if (this.isJsonEnabled()) this.outputEvent({ type: 'stdout', line });
        else process.stdout.write(line + '\n');
      });
      proc.stderr.on('data', (line: string) => {
        if (this.isJsonEnabled()) this.outputEvent({ type: 'stderr', line });
        else process.stderr.write(line + '\n');
      });

      const result = await proc;
      const hints = failureHints.getHints(result);
      if (this.isJsonEnabled()) {
        this.outputEvent({ type: 'result', instanceId: id, ...result, ...(hints.length && { hints }) });
        if (result.exitCode !== 0) this.exit(result.exitCode);
        return;
      }

      printBuildHints(hints);
      if (result.exitCode !== 0) {
        if (result.timedOut) {
          // 'timeout' means the stream was alive and the work outlived the
          // budget; a lost or closed stream means the execution may be gone.
          this.error(
            result.incomplete && result.incomplete.reason !== 'timeout' ?
              `${result.incomplete.message}.`
            : 'Timed out waiting for the build to finish; the remote build may still be running. Check the instance before retrying.',
            { exit: result.exitCode },
          );
        }
        if (result.playstore?.state === 'failed') {
          const code = result.playstore.code ? ` [${result.playstore.code}]` : '';
          this.error(
            `Play Store publish failed${code}: ${
              result.playstore.message ?? 'see the build log above'
            }. The build and signing succeeded.`,
            { exit: result.exitCode },
          );
        }
        const snapshotTip = await this.buildSnapshotTip(id, 'gradle');
        this.error(`gradle build failed with exit code ${result.exitCode}${snapshotTip}`, {
          exit: result.exitCode,
        });
      }

      this.output(
        `\nBuild succeeded (exit code ${result.exitCode})${await this.buildSnapshotTip(id, 'gradle')}`,
      );
      // Signing only yields a Play-ready AAB when a bundle task ran (no
      // explicit tasks means the server defaulted to bundleRelease); a BYO
      // keystore with an explicit assemble task still produces an APK.
      const builtSignedBundle = options.signing && (!flags.task?.length || tasksIncludeBundle(flags.task));
      if (flags.upload && builtSignedBundle) {
        this.output(`Uploaded the signed app bundle as asset '${flags.upload}'.`);
      } else if (flags.upload) {
        this.output(`Uploaded APK as asset '${flags.upload}'.`);
        this.output(`Run it with: lim android create --install-asset=${flags.upload}`);
      }
      if (result.playstore?.state === 'accepted') {
        const track = result.playstore.track ?? options.playstore?.track ?? 'internal';
        const versionCode =
          result.playstore.versionCode !== undefined ? ` as versionCode ${result.playstore.versionCode}` : '';
        this.output(`Published to the Play ${track} track${versionCode}.`);
      } else if (options.playstore && !result.playstore) {
        // The playstore SSE event doubles as the capability handshake: its
        // absence on success means the server ignored the request.
        this.warn(
          'The server reported no Play Store publish state; it may predate --upload-to-playstore. The AAB was built but likely not published.',
        );
      }
      if (result.signedDownloadUrl) {
        this.output(`Download URL: ${result.signedDownloadUrl}`);
      }
    });
  }
}
