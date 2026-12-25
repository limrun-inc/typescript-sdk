import { BuildFailureHints, printBuildHints } from '../../lib/build-failure-hints';
import { secretEnvFlags, secretFileFlags } from '../../lib/secret-env-flags';
import { parseSecretEnv, parseSecretFiles } from '../../lib/secret-env';
import { resolveAppleCredentials, type AppleCredentials } from '../../lib/apple-auth-credentials';
import { resolveSigningSecrets, type ResolvedSigningSecrets } from '../../lib/apple-signing-secrets';
import { readFile } from 'node:fs/promises';
import { Args, Flags } from '@oclif/core';
import { BaseCommand } from '../../base-command';
import { formatDurationMs } from '../../lib/duration';
import { formatBytes } from '../../lib/bytes';
import { parseSnapshotConfig } from '../../lib/cache';
import { snapshotFlags } from '../../lib/cache-flags';
import { resolveRequestedXcodeVersion, xcodeVersionFlags } from '../../lib/xcode-version';
import { syncFlags, syncOptionsFromFlags } from '../../lib/sync-flags';
import {
  projectConfigFromFlags,
  xcodegenConfigFromFlags,
  xcodeProjectFlags,
} from '../../lib/xcode-project-flags';
import { parseEnvEntries } from '../../lib/env-entries';
import { registerCreatedInstance } from '../../lib/config';
import { webhookConfigFromFlags } from '../../lib/webhook-options';
import { parseUploadOptions } from '../../lib/upload-options';
import { repeatableFlagFromEnv } from '../../lib/repeatable-flag-env';
import {
  cloudSigningFlagsProblem,
  parseEntitlementsEntries,
  hasCloudSigningFlags,
  hasSigningFlags,
  signingFlagsProblem,
  type XcodeCloudSigningFlagValues,
  type XcodeSigningFlagValues,
} from '../../lib/xcode-signing-options';
import {
  parseBuildSettingEntries,
  type AppStoreUploadConfig,
  type XcodeBuildOptions,
  type XcodeProjectConfig,
  type XcodeClient,
  type XcodeCloudSigningConfig,
  type XcodeCloudSigningMethod,
  type XcodeSigningConfig,
} from '@limrun/api';

const DEVICE_SDKS = new Set(['iphoneos', 'watchos', 'appletvos', 'xros']);
const APP_STORE_SDKS = new Set(['iphoneos', 'appletvos', 'xros']);
const SIMULATOR_SDKS = new Set(['iphonesimulator', 'watchsimulator']);
type AppStoreFlags = {
  'upload-to-appstore': boolean;
  'asc-app-id'?: string;
  'asc-key-id'?: string;
  'asc-issuer-id'?: string;
  'asc-key'?: string;
  'asc-key-secret'?: string;
  'asc-wait-timeout'?: number;
  'auto-build-number': boolean;
};

export default class XcodeBuild extends BaseCommand {
  static summary = 'Run xcodebuild on an Xcode sandbox';
  static description =
    'Sync a local project path once (or the current working directory if omitted), then trigger a remote xcodebuild with streaming output. Use `--detach` for headless builds that should return as soon as the build starts, optionally with a webhook for the terminal result. Use `--ios` to build and run on an iOS simulator-backed Xcode target.';

  static examples = [
    "<%= config.bin %> xcode build --file-from-secret '~/.npmrc=packages/npmrc'",
    '<%= config.bin %> xcode build',
    '<%= config.bin %> xcode build ./MyProject',
    '<%= config.bin %> xcode build ./MyProject --ios',
    '<%= config.bin %> xcode build --id <xcode-instance-ID>',
    '<%= config.bin %> xcode build ./MyProject --id <xcode-instance-ID>',
    '<%= config.bin %> xcode build --scheme MyApp --workspace MyApp.xcworkspace',
    '<%= config.bin %> xcode build --snapshot-key myapp-pr51 --snapshot-restore-keys "myapp-pr51,myapp-main"',
    '<%= config.bin %> xcode build --configuration Debug',
    '<%= config.bin %> xcode build ./MyProject --ios --hot-reload',
    '<%= config.bin %> xcode build ./MyMacApp --sdk macosx --hot-reload',
    '<%= config.bin %> xcode build --xcode-version 27',
    '<%= config.bin %> xcode build ./ExpoApp --configuration Debug --dev-server-url https://abc123.exp.direct',
    '<%= config.bin %> xcode build ./repo --expo-app-dir apps/mobile --configuration Debug --dev-server-url "myapp://expo-development-client/?url=http%3A%2F%2F10.244.7.112%3A57090"',
    '<%= config.bin %> xcode build ./ExpoApp --expo-force-prebuild',
    '<%= config.bin %> xcode build --scheme WatchApp --sdk watchsimulator',
    '<%= config.bin %> xcode build ./MyProject --xcodegen-spec specs/app.yml --xcodegen-project ios',
    '<%= config.bin %> xcode build ./MyProject --scheme MyApp --certificate-p12 ./certificate.p12 --certificate-password "$P12_PASSWORD" --provisioning-profile ./profile.mobileprovision --upload signed-device-build.ipa',
    '<%= config.bin %> xcode build ./MyProject --sdk iphoneos --configuration Release --signing-method release-testing --team-id VMBY3VYW4U --asc-key-id 2X9R4HXF34 --asc-issuer-id "$ASC_ISSUER_ID" --asc-key ./AuthKey_2X9R4HXF34.p8 --upload signed-device-build.ipa',
    '<%= config.bin %> xcode build ./MyProject --sdk iphoneos --configuration Release --signing-method app-store-connect --team-id VMBY3VYW4U --asc-key-id 2X9R4HXF34 --asc-issuer-id "$ASC_ISSUER_ID" --asc-key ./AuthKey_2X9R4HXF34.p8 --upload-to-appstore',
    '<%= config.bin %> xcode build ./MyProject --scheme TVApp --sdk appletvos --configuration Release --signing-method app-store-connect --team-id VMBY3VYW4U --asc-key-id 2X9R4HXF34 --asc-issuer-id "$ASC_ISSUER_ID" --asc-key ./AuthKey_2X9R4HXF34.p8 --upload-to-appstore',
    '<%= config.bin %> xcode build ./MyProject --scheme VisionApp --sdk xros --configuration Release --signing-method app-store-connect --team-id VMBY3VYW4U --asc-key-id 2X9R4HXF34 --asc-issuer-id "$ASC_ISSUER_ID" --asc-key ./AuthKey_2X9R4HXF34.p8 --upload-to-appstore',
    '<%= config.bin %> xcode build ./MyProject --scheme MyApp --certificate-p12 ./certificate.p12 --certificate-password "$P12_PASSWORD" --provisioning-profile ./profile.mobileprovision --upload-to-appstore --asc-key-id 2X9R4HXF34 --asc-issuer-id "$ASC_ISSUER_ID" --asc-key ./AuthKey_2X9R4HXF34.p8',
    '<%= config.bin %> xcode build ./MyProject --scheme MyApp --certificate-p12 ./certificate.p12 --certificate-password "$P12_PASSWORD" --provisioning-profile ./app.mobileprovision --provisioning-profile ./widgets.mobileprovision --upload-to-appstore --asc-key-id 2X9R4HXF34 --asc-key ./AuthKey_2X9R4HXF34.p8',
    '<%= config.bin %> xcode build --id <ios-instance-ID> --project MyApp.xcodeproj --upload ios-build.zip',
    '<%= config.bin %> xcode build --signed-upload-url <url>',
    '<%= config.bin %> xcode build ./MyProject --scheme "MyApp Dev" --upload myapp-dev-build --artifact-name MyApp-dev.app',
    `<%= config.bin %> xcode build ./MyProject --build-setting 'SWIFT_ACTIVE_COMPILATION_CONDITIONS=$(inherited) LIMRUN' --build-setting APP_CONFIG_DEV_LOGIN_SECRET="$DEV_LOGIN_SECRET"`,
    '<%= config.bin %> xcode build ./MyProject --webhook-url https://ci.example.com/hooks/limrun --webhook-header Authorization="Bearer $HOOK_SECRET"',
    '<%= config.bin %> xcode build ./MyProject --detach --inactivity-timeout 3s',
    '<%= config.bin %> xcode build ./MyProject --detach --webhook-url https://ci.example.com/hooks/limrun --webhook-label pipeline=release --webhook-label commit="$GIT_SHA"',
    'LIM_WEBHOOK_URL=https://ci.example.com/hooks/limrun LIM_WEBHOOK_HEADERS="Authorization=Bearer $HOOK_SECRET" <%= config.bin %> xcode build ./MyProject --detach',
    '<%= config.bin %> xcode build ./MyProject --basis-cache-dir ./.limsync-cache',
    '<%= config.bin %> xcode build ./MyProject --ignore "\\\\.xcuserdata/"',
    '<%= config.bin %> xcode build ./MyProject --additional-file ~/.netrc=~/.netrc',
  ];

  static args = {
    path: Args.string({
      description: 'Local project path to sync before building. Defaults to the current working directory.',
      required: false,
    }),
  };

  static flags = {
    ...BaseCommand.baseFlags,
    ...secretEnvFlags,
    ...secretFileFlags,
    ...BaseCommand.permissionFlags,
    ...BaseCommand.tunnelFlags,
    ...xcodeProjectFlags,
    ...syncFlags,
    id: Flags.string({
      description: 'Xcode instance ID to build on. Defaults to the most recent standalone Xcode target.',
    }),
    'inactivity-timeout': Flags.string({
      description:
        'Inactivity timeout for the instance created by this build (for example 3s, 1m). Forces a fresh instance and cannot be combined with --id. The timeout is measured from the last server-reported activity, so it does not interrupt an active build.',
    }),
    ios: Flags.boolean({
      description:
        'Build on an Xcode target with an attached iOS simulator. Reuses a recent simulator-backed target or creates an Xcode instance plus a simulator and attaches them unless --no-create is passed.',
      default: false,
    }),
    sdk: Flags.string({
      description:
        'SDK family to build for. macosx builds a Mac app that installs and launches on the macOS instance attached with `lim xcode attach-macos`; it is the default while one is attached and no simulator is.',
      options: ['iphonesimulator', 'iphoneos', 'watchsimulator', 'watchos', 'appletvos', 'xros', 'macosx'],
    }),
    'git-init': Flags.boolean({
      description:
        'Run git init in the synced workspace before project generation, dependency resolution, and xcodebuild.',
      default: false,
    }),
    'hot-reload': Flags.boolean({
      description:
        'Build a Debug app that later --hot-reload builds can update while it runs: an iOS simulator app on the attached simulator or, with --sdk macosx, a Mac app on the attached macOS instance. When a later build changed only Swift code, the running app shows the edit as the build ends and keeps its state; any other build is installed and launched as usual, and the build output says which. Not for Release or device builds. React Native and Expo projects are built normally, since Fast Refresh already shows their JavaScript edits.',
      default: false,
    }),
    'log-processor': Flags.string({
      description: 'Process xcodebuild output with xcbeautify (default) or stream it unchanged.',
      options: ['xcbeautify', 'none'],
    }),
    'dev-server-url': Flags.string({
      description:
        'Launch URL for Debug React Native / Expo builds. If the build is installed on an attached iOS simulator, the app opens this URL unchanged after build; otherwise this option has no launch effect. For Expo dev-client builds, pass the exact dev-client URL or development server URL you want opened.',
    }),
    'expo-no-clean': Flags.boolean({
      description:
        "Pass --no-clean to Expo prebuild to preserve the existing native directory. Omit to use the installed Expo CLI's default. Does not force prebuild to run.",
      default: false,
    }),
    'expo-app-dir': Flags.string({
      description:
        'Relative path from the synced workspace root to the Expo app directory. Use for monorepos or ambiguous React Native workspaces.',
    }),
    'expo-force-prebuild': Flags.boolean({
      description:
        'Run expo prebuild on the server even when the synced workspace already contains the native ios/ directory. Use when committed files under ios/ (for example Podfile customizations) make the server treat the tree as user-owned while the .xcodeproj itself is generated and gitignored.',
      default: false,
    }),
    upload: Flags.string({ description: 'Upload the resulting build artifact as an asset with this name' }),
    'upload-ttl': Flags.string({
      dependsOn: ['upload'],
      description:
        "TTL of the uploaded asset as a Go duration (e.g. 24h, 30m). Defaults to 336h (14 days); each build upload pushes the asset's expiry that far out from the upload.",
    }),
    clean: Flags.boolean({ description: 'Recompile from a clean Xcode build folder.' }),
    'artifact-name': Flags.string({
      description:
        'Full filename of the built app bundle including the .app extension, e.g. MyApp-dev.app. The server takes the artifact from this name in the built products directory verbatim, skipping artifact discovery. Use when the scheme name differs from the product name and the artifact is not found after a successful build.',
    }),
    'upload-option': Flags.string({
      multiple: true,
      dependsOn: ['upload'],
      description:
        'App metadata to record on the uploaded asset as key=value, repeatable. Keys: displayName, bundleIdentifier, shortVersion, buildVersion, deeplink. limbuild extracts the same metadata from the built bundle and overwrites it; values set here survive only for fields the bundle does not declare (e.g. deeplink).',
    }),
    'signed-upload-url': Flags.string({
      description:
        'Presigned URL to upload the resulting build artifact to. Defaults to LIM_SIGNED_UPLOAD_URL, unless --upload already names a destination.',
      // A `default` rather than `env` so the variable never lands alongside
      // --upload: it is ambient wrapper configuration, and the two flags
      // name different destinations, so an env value must not read as the
      // contradiction that two explicit flags do.
      default: async ({ flags }) => (flags['upload'] ? undefined : process.env['LIM_SIGNED_UPLOAD_URL']),
    }),
    'build-setting': Flags.string({
      description:
        'Xcode build setting to pass as KEY=VALUE. Replaces the Limrun default with the same key; APP_CONFIG_* values are redacted from logs. Repeat for multiple.',
      multiple: true,
    }),
    env: Flags.string({
      description:
        'Environment variable in KEY=VALUE form, applied to every remote build command (installs, expo prebuild, pod install, xcodebuild). Server-managed variables like PATH cannot be overridden. Repeat for multiple.',
      multiple: true,
      multipleNonGreedy: true,
    }),
    'certificate-p12': Flags.string({
      description:
        'Path to a PKCS#12 (.p12) signing certificate. Requires --certificate-password and --provisioning-profile.',
    }),
    'certificate-password': Flags.string({
      description: 'Password for the PKCS#12 signing certificate.',
    }),
    'provisioning-profile': Flags.string({
      description:
        'Path to a .mobileprovision profile. Requires --certificate-p12 and --certificate-password. Repeat for an app with embedded extensions (widgets, watch apps): one profile per bundle, all for the same certificate; each is matched to its bundle by the application-identifier inside the profile.',
      multiple: true,
      // One value per occurrence: greedy mode would swallow a positional
      // project path placed after the flag as another profile.
      multipleNonGreedy: true,
    }),
    'certificate-secret': Flags.string({
      description:
        'Name of a Limrun secret holding the signing certificate, such as one saved by lim ios apple ensure-certificate (<team>/DISTRIBUTION). Replaces --certificate-p12 and --certificate-password; the build reads it, so it never reaches this computer.',
    }),
    'provisioning-profile-secret': Flags.string({
      description:
        'Name of a Limrun secret holding a provisioning profile, such as one saved by lim ios apple save-profile (<team>/<uuid>). Repeat for each embedded bundle; combines with --provisioning-profile.',
      multiple: true,
      multipleNonGreedy: true,
    }),
    'signing-method': Flags.string({
      description:
        'Use Apple cloud signing during archive export. Supports device SDK builds (--sdk iphoneos, --sdk watchos, --sdk appletvos, or --sdk xros). Distribution methods require the ASC key to have access to cloud-managed distribution certificates.',
      options: ['app-store-connect', 'release-testing', 'debugging'],
    }),
    'team-id': Flags.string({
      description: 'Apple Developer team ID for cloud signing or selecting saved apple-auth credentials.',
    }),
    entitlements: Flags.string({
      description:
        'Path to a code-signing entitlements plist embedded during cloud signing (--signing-method), so capabilities like HealthKit or App Groups survive export. A bare path applies to the app; use <bundleId>=<path> for embedded bundles (widgets, watch apps). Values must be fully expanded (no $(...) build settings) and every capability must be enabled on the App ID. Repeatable.',
      multiple: true,
      multipleNonGreedy: true,
    }),
    'upload-to-appstore': Flags.boolean({
      description:
        'Upload the signed IPA to App Store Connect after the build, making it available for TestFlight or App Store distribution. Signs with Apple cloud signing (app-store-connect) unless --signing-method or manual signing flags are given. Uses the key saved by lim ios apple create-api-key, --asc-key-secret, or --asc-key-id with --asc-key.',
      default: false,
    }),
    'asc-app-id': Flags.string({
      description:
        'Override automatic app selection with this App Store Connect app ID. Its bundle ID must match the built app. Requires --upload-to-appstore.',
      parse: async (value) => {
        if (!value.trim()) throw new Error('--asc-app-id must not be empty.');
        return value;
      },
    }),
    'asc-key-id': Flags.string({
      description: 'App Store Connect API key ID for cloud signing or --upload-to-appstore, e.g. 2X9R4HXF34.',
    }),
    'asc-issuer-id': Flags.string({
      description: 'App Store Connect issuer ID for team API keys. Omit when using an individual API key.',
    }),
    'asc-key': Flags.string({
      description: 'Path to the App Store Connect API private key (.p8) for cloud signing or upload.',
    }),
    'asc-key-secret': Flags.string({
      description:
        'Name of the Limrun secret holding the App Store Connect key, for cloud signing or upload. Defaults to the key lim ios apple create-api-key saved for --team-id, or the only saved key. The build reads it; it never reaches this computer.',
    }),
    'asc-wait-timeout': Flags.integer({
      description:
        "How many seconds to watch for App Store Connect's processing verdict after the upload. A rejection within the window fails the build; expiry without a verdict succeeds with the build still processing. Defaults to 0 (return as soon as the upload commits; processing routinely takes many minutes), max 1800.",
      min: 0,
      max: 1800,
    }),
    'auto-build-number': Flags.boolean({
      description:
        'Set the build number to one more than the highest already in App Store Connect (1 for a new app), so repeat uploads never collide on CFBundleVersion. Resolved server-side with the ASC key. Requires --upload-to-appstore; manual signing also requires Xcode-standard versioning (CFBundleVersion = $(CURRENT_PROJECT_VERSION)).',
      default: false,
    }),
    'webhook-url': Flags.string({
      description:
        'HTTPS URL that limbuild POSTs a JSON payload to once the build reaches a terminal state, carrying the result, a console debug link, and a presigned build-log URL. Must be a public DNS host; IP-literal and private targets are rejected. Delivery is best-effort and never fails the build.',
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
    detach: Flags.boolean({
      description:
        'Return after the remote build is accepted instead of streaming logs and waiting for completion. Check it later with `lim xcode logs`; optionally use --webhook-url to receive the terminal result.',
      default: false,
    }),
    ...xcodeVersionFlags,
    ...snapshotFlags,
  };

  private appleCredentials?: AppleCredentials;
  private signingSecrets?: ResolvedSigningSecrets;

  async run(): Promise<void> {
    const { args, flags } = await this.parse(XcodeBuild);
    this.setParsedFlags(flags);
    this.snapshotProjectPath = args.path ?? process.cwd();
    // Validated before any sandbox is created, so a typo never leaves a billed sandbox behind.
    const requestedXcode = resolveRequestedXcodeVersion(flags['xcode-version']);
    if (flags['dev-server-url'] && flags.configuration === 'Release') {
      this.error('--dev-server-url is only supported for Debug builds.');
    }
    if (flags['hot-reload'] && flags.configuration === 'Release') {
      this.error('--hot-reload is only supported for Debug builds.');
    }
    if (flags['hot-reload'] && flags.sdk && flags.sdk !== 'iphonesimulator' && flags.sdk !== 'macosx') {
      this.error(
        '--hot-reload builds run on an iOS simulator or a macOS instance. Use --sdk iphonesimulator or --sdk macosx, or omit --sdk.',
      );
    }
    if (flags['hot-reload'] && (hasSigningFlags(flags) || hasCloudSigningFlags(flags))) {
      this.error('--hot-reload builds are for development and cannot use signing flags.');
    }
    if (flags['hot-reload'] && flags['upload-to-appstore']) {
      this.error('--hot-reload builds are for development and cannot upload to App Store Connect.');
    }
    if (flags.ios && flags.sdk && (DEVICE_SDKS.has(flags.sdk) || flags.sdk === 'macosx')) {
      this.error(
        '--ios builds run on a simulator. Use --sdk iphonesimulator, --sdk watchsimulator, or omit --sdk.',
      );
    }
    if (
      (flags['xcodegen-spec'] || flags['xcodegen-project'] || flags['xcodegen-project-root']) &&
      (flags['dev-server-url'] ||
        flags['expo-app-dir'] ||
        flags['expo-force-prebuild'] ||
        flags['expo-no-clean'])
    ) {
      this.error(
        '--xcodegen-spec/--xcodegen-project apply to native XcodeGen projects and cannot be combined with Expo / React Native flags.',
      );
    }
    if (flags.ios && (hasSigningFlags(flags) || hasCloudSigningFlags(flags))) {
      this.error('--ios builds run on a simulator and cannot use signing flags.');
    }
    const signingProblem = signingFlagsProblem(flags);
    if (signingProblem) {
      // Rejected before instance resolution: a doomed flag combination must
      // not leave a billed instance behind.
      this.error(signingProblem);
    }
    if (flags.ios && (flags['upload-to-appstore'] || hasAppStoreFlags(flags))) {
      this.error('--ios builds run on a simulator and cannot upload to App Store Connect.');
    }
    if (flags['asc-app-id'] !== undefined && !flags['upload-to-appstore']) {
      this.error('--asc-app-id requires --upload-to-appstore.');
    }
    if (flags['upload-to-appstore'] && !flags['signing-method'] && !hasSigningFlags(flags)) {
      // Without manual signing flags, an upload signs with Apple-managed distribution signing.
      // Stored certificates and profiles are used only when named explicitly.
      flags['signing-method'] = 'app-store-connect';
      this.info('Signing with Apple cloud signing (app-store-connect).');
    }
    if (flags.id && flags['inactivity-timeout']) {
      this.error('--inactivity-timeout controls a newly created instance and cannot be combined with --id.');
    }
    if (flags['signing-method'] || flags['upload-to-appstore']) {
      // Reads secret metadata only, before any billed instance exists.
      this.appleCredentials = await this.withAuth(() => resolveAppleCredentials(flags, this.client));
      if (!this.appleCredentials && !hasASCCredentialFlags(flags)) {
        this.error(
          'Save an App Store Connect key first (lim ios apple secrets shows how), or provide --asc-key-secret, or --asc-key-id and --asc-key.',
        );
      }
    } else if (flags['asc-key-secret'] !== undefined) {
      this.error('--asc-key-secret requires --signing-method or --upload-to-appstore.');
    }
    const cloudSigningProblem = cloudSigningFlagsProblem(
      flags['upload-to-appstore'] && !flags['signing-method'] ? { ...flags, 'team-id': undefined } : flags,
      this.appleCredentials,
    );
    if (cloudSigningProblem) {
      this.error(cloudSigningProblem);
    }
    if (flags['certificate-secret'] !== undefined || flags['provisioning-profile-secret'] !== undefined) {
      this.signingSecrets = await this.withAuth(() => resolveSigningSecrets(flags, this.client));
    }
    const appstore = flags['upload-to-appstore'] ? this.buildAppStoreOptions(flags) : undefined;
    await this.withAuth(async () => {
      const target =
        flags.ios ?
          await this.resolveSimulatorBackedXcodeTargetOrCreate(flags.id)
        : await this.resolveXcodeTargetOrCreate(flags.id);
      const id = target.id;
      await this.applyBuildCacheToTarget(target, parseSnapshotConfig(flags));
      const syncPath = args.path ?? process.cwd();
      const xcodeClient = await this.resolveXcodeClientForWork(target, requestedXcode);

      const settings: XcodeProjectConfig = {
        ...projectConfigFromFlags(flags),
        ...(flags.clean && { clean: true }),
      };
      if (flags.sdk) settings.sdk = flags.sdk as NonNullable<XcodeProjectConfig['sdk']>;
      if (flags.ios && !flags.sdk) settings.sdk = 'iphonesimulator';
      if (flags['artifact-name']) {
        const artifactName = flags['artifact-name'];
        if (!artifactName.endsWith('.app') || artifactName === '.app') {
          this.error('--artifact-name takes the full bundle filename ending in .app, e.g. MyApp-dev.app.');
        }
        if (artifactName.includes('/')) {
          this.error('--artifact-name must be a plain filename without path separators.');
        }
        settings.artifactName = artifactName;
      }

      const options: XcodeBuildOptions = {
        envFromSecret: parseSecretEnv(flags['env-from-secret']),
        fileFromSecret: parseSecretFiles(flags['file-from-secret']),
      };
      await this.ensureSecretPermissions(id, options.envFromSecret, options.fileFromSecret);
      const credentialPermissions = [
        ...(this.appleCredentials?.kind === 'secret' ? [`secret:${this.appleCredentials.target}:read`] : []),
        ...(this.signingSecrets?.permissions ?? []),
      ];
      if (credentialPermissions.length) await this.ensureInstancePermissions(id, credentialPermissions);
      if (flags['git-init']) {
        options.gitInit = true;
      }
      if (flags['hot-reload']) {
        options.hotReload = true;
      }
      if (flags['log-processor']) {
        options.logProcessor = flags['log-processor'] as XcodeBuildOptions['logProcessor'];
      }
      const xcodegen = xcodegenConfigFromFlags(flags);
      if (xcodegen) {
        options.xcodegen = xcodegen;
      }
      if (
        flags['dev-server-url'] ||
        flags['expo-app-dir'] ||
        flags['expo-force-prebuild'] ||
        flags['expo-no-clean']
      ) {
        options.reactNative = {
          ...(flags['expo-app-dir'] && { expoAppDir: flags['expo-app-dir'] }),
          ...(flags['dev-server-url'] && { devServerURL: flags['dev-server-url'] }),
          ...(flags['expo-force-prebuild'] && { expoForcePrebuild: true }),
          ...(flags['expo-no-clean'] && { expoNoClean: true }),
        };
      }
      const env = parseEnvEntries(flags.env ?? [], (message) => this.error(message)) ?? [];
      // Propagate the caller's NODE_ENV so the server's Expo config
      // evaluation loads the same dotenv files a local build would
      // (.env.production needs NODE_ENV=production). An explicit
      // --env NODE_ENV=... wins; harmless for non-Node projects.
      const nodeEnv = process.env.NODE_ENV?.trim();
      if (nodeEnv && !env.some((entry) => entry.startsWith('NODE_ENV='))) {
        env.push(`NODE_ENV=${nodeEnv}`);
      }
      if (env.length > 0) {
        options.env = env;
      }
      const buildSettings = parseBuildSettingEntries(flags['build-setting'] ?? []);
      if (buildSettings) {
        options.buildSettings = buildSettings;
      }
      const signing = await this.buildSigningOptions(flags);
      if (signing) {
        if (flags.sdk && SIMULATOR_SDKS.has(flags.sdk)) {
          this.error(
            'Signing is only supported for device SDK builds. Use --sdk iphoneos, --sdk watchos, --sdk appletvos, or --sdk xros.',
          );
        }
        if (!flags.sdk) {
          settings.sdk = 'iphoneos';
        } else if (!DEVICE_SDKS.has(flags.sdk)) {
          this.error(
            'Signing is only supported for device SDK builds. Use --sdk iphoneos, --sdk watchos, --sdk appletvos, or --sdk xros.',
          );
        }
        options.signing = signing;
      }
      const cloudSigning = await this.buildCloudSigningOptions(flags);
      if (cloudSigning) {
        if (flags.sdk && !DEVICE_SDKS.has(flags.sdk)) {
          this.error(
            'Cloud signing is only supported for device SDK builds. Use --sdk iphoneos, --sdk watchos, --sdk appletvos, or --sdk xros.',
          );
        }
        if (!flags.sdk) {
          settings.sdk = 'iphoneos';
        }
        options.cloudSigning = cloudSigning;
      }
      if (
        !flags['upload-to-appstore'] &&
        (flags['asc-wait-timeout'] !== undefined || flags['auto-build-number'])
      ) {
        this.error('--asc-wait-timeout and --auto-build-number require --upload-to-appstore.');
      }
      if (!flags['upload-to-appstore'] && !cloudSigning && hasASCCredentialFlags(flags)) {
        this.error('The asc credential flags require --signing-method or --upload-to-appstore.');
      }
      if (flags['upload-to-appstore']) {
        if (!signing && !cloudSigning) {
          this.error(
            '--upload-to-appstore delivers a signed IPA, so it requires manual signing flags or --signing-method.',
          );
        }
        if (!APP_STORE_SDKS.has(settings.sdk ?? '')) {
          this.error('--upload-to-appstore requires --sdk iphoneos, --sdk appletvos, or --sdk xros.');
        }
        options.appstore = appstore!;
      }
      if (flags.upload && flags['signed-upload-url']) {
        this.error('Use either --upload or --signed-upload-url, not both.');
      }
      if (flags.upload) {
        let uploadOptions;
        try {
          uploadOptions = parseUploadOptions(flags['upload-option']);
        } catch (err) {
          this.error(err instanceof Error ? err.message : String(err));
        }
        await this.ensureUploadPermissions(id, flags.upload);
        options.upload = {
          target: `name/${flags.upload}`,
          ...(flags['upload-ttl'] && { ttl: flags['upload-ttl'] }),
          ...(uploadOptions && { uploadOptions }),
        };
      } else if (flags['signed-upload-url']) {
        options.upload = {
          signedUploadUrl: flags['signed-upload-url'],
        };
      }
      try {
        const webhook = webhookConfigFromFlags(flags);
        if (webhook) {
          options.webhook = webhook;
        }
      } catch (err) {
        this.error(err instanceof Error ? err.message : String(err));
      }

      this.info(`Syncing ${syncPath} to instance ${id}...`);
      const syncStart = Date.now();
      const syncResult = await xcodeClient.sync(syncPath, syncOptionsFromFlags(flags));
      const syncDuration = formatDurationMs(Date.now() - syncStart);
      const syncedSize =
        syncResult.bytesSent !== undefined ? ` (${formatBytes(syncResult.bytesSent)} sent)` : '';
      this.info(`Sync completed in ${syncDuration}${syncedSize}.`);

      this.info('Starting xcodebuild...');

      const proc = xcodeClient.xcodebuild(
        Object.keys(settings).length > 0 ? settings : undefined,
        Object.keys(options).length > 0 ? options : undefined,
      );

      if (flags.detach) {
        const execId = await proc.detach();
        const webhookUrl = flags['webhook-url'];
        const consoleUrl = this.consoleBuildUrl(id);
        const logsCommand = `lim xcode logs ${execId} --id ${id}`;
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

      const failureHints = new BuildFailureHints('xcode', proc);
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
      const snapshotTip = await this.buildSnapshotTip(id);

      printBuildHints(hints);
      if (result.exitCode !== 0) {
        if (result.timedOut) {
          // 'timeout' means the stream was alive and the work outlived the
          // budget; a lost or closed stream means the execution may be gone.
          this.error(
            (result.incomplete && result.incomplete.reason !== 'timeout' ?
              `${result.incomplete.message}.`
            : 'Timed out waiting for the build to finish; the remote build may still be running. Check the instance before retrying.') +
              snapshotTip,
            { exit: result.exitCode },
          );
        }
        if (result.appstore?.state === 'failed') {
          this.error(
            "App Store Connect upload failed; the build and signing succeeded. See Apple's response in the log above." +
              snapshotTip,
            { exit: result.exitCode },
          );
        }
        this.error(`xcodebuild failed with exit code ${result.exitCode}${snapshotTip}`, {
          exit: result.exitCode,
        });
      }

      this.output(`\nBuild succeeded (exit code ${result.exitCode})${snapshotTip}`);
      if (result.appstore?.state === 'accepted') {
        this.output('App Store Connect: upload accepted.');
      } else if (result.appstore?.state === 'processing') {
        this.output(
          `App Store Connect: uploaded, still processing on Apple's side (upload ${
            result.appstore.uploadId ?? 'unknown'
          }).`,
        );
      } else if (result.appstore?.state === 'unknown') {
        this.output('App Store Connect: upload status could not be read; check App Store Connect.');
      }
      if (flags.ios) {
        const signedStreamUrl = await this.resolveSimulatorStreamUrl(xcodeClient);
        if (signedStreamUrl) this.output(`Signed Stream URL: ${signedStreamUrl}`);
      }
      if (flags.upload && result.signedDownloadUrl) {
        this.output(`Artifact download URL: ${result.signedDownloadUrl}`);
      }
      // A Mac build installs only on an attached macOS instance, which is also what makes the
      // instance build for the Mac when no sdk is given.
      let macosAttached = false;
      if (!this.isJsonEnabled() && (!settings.sdk || settings.sdk === 'macosx')) {
        try {
          macosAttached = (await xcodeClient.getMacOS()).attached;
        } catch {
          // Old servers have no /macos endpoint.
        }
        if (settings.sdk === 'macosx' && !macosAttached) {
          this.output(
            '\nNo macOS instance is attached to this Xcode instance. Attach one to install this build ' +
              'and have every next build installed and launched automatically:',
          );
          this.output(`  lim xcode attach-macos <macOS-instance-ID> --id ${target.id}`);
        }
      }
      // Nudge toward the attach flow after simulator builds on a bare Xcode
      // instance: an attached simulator receives this build and every next
      // one automatically.
      if (
        !this.isJsonEnabled() &&
        (!settings.sdk || settings.sdk === 'iphonesimulator') &&
        !(macosAttached && !settings.sdk)
      ) {
        // Assume attached when the status can't be read (old servers have
        // no /simulator endpoint); a wrong hint is worse than none.
        let attached = true;
        try {
          attached = (await xcodeClient.getSimulator()).attached;
        } catch {
          // Skip the hint.
        }
        if (!attached) {
          this.output(
            '\nNo iOS simulator is attached to this Xcode instance. Attach one to install this build ' +
              'and have every next build installed and reloaded automatically:',
          );
          this.output(`  lim ios create --attach ${target.id}`);
        }
      }
    });
  }

  private async buildSigningOptions(flags: XcodeSigningFlagValues): Promise<XcodeSigningConfig | undefined> {
    // Flag completeness was validated before instance resolution.
    if (!hasSigningFlags(flags)) {
      return undefined;
    }
    const [certificateP12Base64, ...provisioningProfilesBase64] = await Promise.all([
      flags['certificate-p12'] === undefined ?
        undefined
      : this.readFileBase64(flags['certificate-p12'], '--certificate-p12'),
      ...(flags['provisioning-profile'] ?? []).map((path) =>
        this.readFileBase64(path, '--provisioning-profile'),
      ),
    ]);
    return {
      ...(certificateP12Base64 !== undefined && {
        certificateP12Base64,
        certificatePassword: flags['certificate-password']!,
      }),
      ...(this.signingSecrets?.certificateSecret && {
        certificateSecret: this.signingSecrets.certificateSecret,
      }),
      ...(provisioningProfilesBase64.length && {
        provisioningProfilesBase64: provisioningProfilesBase64 as string[],
      }),
      ...(this.signingSecrets?.provisioningProfileSecrets && {
        provisioningProfileSecrets: this.signingSecrets.provisioningProfileSecrets,
      }),
    };
  }

  private async buildCloudSigningOptions(
    flags: XcodeCloudSigningFlagValues,
  ): Promise<XcodeCloudSigningConfig | undefined> {
    if (!flags['signing-method']) {
      return undefined;
    }
    // Entry problems are rejected by cloudSigningFlagsProblem before
    // instance resolution; failing loudly here keeps that invariant honest.
    const { entries, problem } = parseEntitlementsEntries(flags.entitlements ?? []);
    if (problem) {
      this.error(problem);
    }
    const entitlements = Object.fromEntries(
      await Promise.all(
        (entries ?? []).map(async (entry) => [
          entry.bundleId,
          await this.readFileBase64(entry.path, '--entitlements'),
        ]),
      ),
    );
    const key = this.appleCredentials!;
    return {
      method: flags['signing-method'] as XcodeCloudSigningMethod,
      teamId: flags['team-id'] || key.teamID!,
      ...(key.kind === 'secret' ?
        { apiKeySecret: key.target }
      : { apiKeyId: key.keyId, apiIssuerId: key.issuerId!, apiPrivateKeyBase64: key.privateKeyP8Base64 }),
      ...(entries?.length && { entitlements }),
    };
  }

  private async readFileBase64(path: string, flagName: string): Promise<string> {
    try {
      return (await readFile(path)).toString('base64');
    } catch (err) {
      this.error(`Failed to read ${flagName} file at ${path}: ${err instanceof Error ? err.message : err}`);
    }
  }

  private buildAppStoreOptions(flags: AppStoreFlags): AppStoreUploadConfig {
    const key = this.appleCredentials;
    if (!key) {
      this.error(
        'Save an App Store Connect key first (lim ios apple secrets shows how), or provide --asc-key-secret, or --asc-key-id and --asc-key, for --upload-to-appstore.',
      );
    }
    return {
      ...(flags['asc-app-id'] !== undefined && { appId: flags['asc-app-id'] }),
      ...(key.kind === 'secret' ?
        { apiKeySecret: key.target }
      : {
          apiKeyId: key.keyId,
          ...(key.issuerId && { apiIssuerId: key.issuerId }),
          apiPrivateKeyBase64: key.privateKeyP8Base64,
        }),
      ...(flags['asc-wait-timeout'] !== undefined && { waitTimeoutSeconds: flags['asc-wait-timeout'] }),
      ...(flags['auto-build-number'] && { autoIncrementBuildNumber: true }),
    };
  }

  private async resolveSimulatorStreamUrl(xcodeClient: XcodeClient): Promise<string | undefined> {
    try {
      const status = await xcodeClient.getSimulator();
      const iosInstanceId = status.simulator?.iosInstanceId;
      if (!iosInstanceId) {
        return undefined;
      }
      try {
        const simulator = await this.client.iosInstances.get(iosInstanceId);
        registerCreatedInstance(simulator);
        return this.signedStreamUrl(simulator.status) ?? this.consoleStreamUrl(iosInstanceId);
      } catch {
        return this.consoleStreamUrl(iosInstanceId);
      }
    } catch {
      return undefined;
    }
  }
}

function hasAppStoreFlags(flags: AppStoreFlags): boolean {
  return (
    flags['asc-app-id'] !== undefined ||
    flags['asc-key-id'] !== undefined ||
    flags['asc-issuer-id'] !== undefined ||
    flags['asc-key'] !== undefined ||
    flags['asc-key-secret'] !== undefined ||
    flags['asc-wait-timeout'] !== undefined ||
    flags['auto-build-number']
  );
}

function hasASCCredentialFlags(flags: AppStoreFlags): boolean {
  return (
    flags['asc-key-id'] !== undefined ||
    flags['asc-issuer-id'] !== undefined ||
    flags['asc-key'] !== undefined ||
    flags['asc-key-secret'] !== undefined
  );
}
