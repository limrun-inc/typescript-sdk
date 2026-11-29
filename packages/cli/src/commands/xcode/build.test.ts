import { Parser } from '@oclif/core';
import { mkdtempSync, rmSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import XcodeBuild from './build';
import { fakeSecretsClient } from '../../lib/fake-secrets-client';
import { LimrunSigningSecretStore } from '../../lib/limrun-signing-store';

const directory = mkdtempSync(join(tmpdir(), 'lim-appstore-test-'));
const keyPath = join(directory, 'AuthKey.p8');
const certificatePath = join(directory, 'certificate.p12');
const profilePath = join(directory, 'app.mobileprovision');
writeFileSync(keyPath, 'fixture-private-key');
writeFileSync(certificatePath, 'fixture-certificate');
writeFileSync(profilePath, 'fixture-profile');
afterAll(() => rmSync(directory, { recursive: true, force: true }));

const parse = (argv: string[]) => Parser.parse(argv, { flags: XcodeBuild.flags });

test.each(['', ' '])('rejects an empty app ID %j', async (appID) => {
  await expect(parse(['--upload-to-appstore', '--asc-app-id', appID])).rejects.toThrow(
    /asc-app-id must not be empty/,
  );
});

test.each([
  { argv: ['--asc-app-id', '6822100611'], error: /asc-app-id requires --upload-to-appstore/ },
  {
    argv: ['--ios', '--upload-to-appstore', '--asc-app-id', '6822100611'],
    error: /cannot upload to App Store Connect/,
  },
  { argv: ['--ios', '--sdk', 'macosx'], error: /--ios builds run on a simulator/ },
])('rejects invalid upload flags before authenticating: $argv', async ({ argv, error }) => {
  const parsed = await parse(argv);
  const withAuth = jest.fn();
  const command = Object.assign(Object.create(XcodeBuild.prototype), {
    parse: async () => ({ ...parsed, args: {} }),
    setParsedFlags: jest.fn(),
    withAuth,
    error: (message: string) => {
      throw new Error(message);
    },
  });
  await expect(command.run()).rejects.toThrow(error);
  expect(withAuth).not.toHaveBeenCalled();
});

describe.each(['iphoneos', 'appletvos', 'xros'])('%s App Store upload', (sdk) => {
  test.each([undefined, '6822100611'])('passes app ID %j to the SDK', async (appID) => {
    const { flags } = await parse([
      '--sdk',
      sdk,
      '--upload-to-appstore',
      '--asc-key-id',
      'KEY123',
      '--asc-key',
      keyPath,
      '--certificate-p12',
      certificatePath,
      '--certificate-password',
      'password',
      '--provisioning-profile',
      profilePath,
      ...(appID ? ['--asc-app-id', appID] : []),
    ]);
    const proc = Object.assign(Promise.resolve({ exitCode: 0 }), {
      command: { on: jest.fn() },
      stdout: { on: jest.fn() },
      stderr: { on: jest.fn() },
    });
    const xcodebuild = jest.fn(() => proc);
    const command = Object.assign(Object.create(XcodeBuild.prototype), {
      parse: async () => ({ args: { path: directory }, flags }),
      setParsedFlags: jest.fn(),
      withAuth: async (run: () => Promise<void>) => run(),
      resolveXcodeTargetOrCreate: async () => ({ type: 'xcode', id: 'sandbox_test' }),
      applyBuildCacheToTarget: jest.fn(),
      resolveXcodeClientForWork: async () => ({ sync: async () => ({ bytesSent: 0 }), xcodebuild }),
      info: jest.fn(),
      isJsonEnabled: () => true,
      outputEvent: jest.fn(),
    });
    await command.run();
    expect(xcodebuild).toHaveBeenCalledWith(
      expect.objectContaining({ sdk }),
      expect.objectContaining({
        appstore: {
          ...(appID && { appId: appID }),
          apiKeyId: 'KEY123',
          apiPrivateKeyBase64: Buffer.from('fixture-private-key').toString('base64'),
        },
      }),
    );
  });
});

test.each([[], ['--expo-no-clean'], ['--clean'], ['--expo-no-clean', '--clean']].map((argv) => ({ argv })))(
  'passes independent build and Expo clean flags $argv',
  async ({ argv }) => {
    const { flags } = await parse(argv);
    const proc = Object.assign(Promise.resolve({ exitCode: 0 }), {
      command: { on: jest.fn() },
      stdout: { on: jest.fn() },
      stderr: { on: jest.fn() },
    });
    const xcodebuild = jest.fn((_config: unknown, _options: import('@limrun/api').XcodeBuildOptions) => proc);
    const command = Object.assign(Object.create(XcodeBuild.prototype), {
      parse: async () => ({ args: { path: directory }, flags }),
      setParsedFlags: jest.fn(),
      withAuth: async (run: () => Promise<void>) => run(),
      resolveXcodeTargetOrCreate: async () => ({ type: 'xcode', id: 'sandbox_test' }),
      applyBuildCacheToTarget: jest.fn(),
      resolveXcodeClientForWork: async () => ({ sync: async () => ({ bytesSent: 0 }), xcodebuild }),
      info: jest.fn(),
      isJsonEnabled: () => true,
      outputEvent: jest.fn(),
    });
    await command.run();
    expect(xcodebuild).toHaveBeenCalledTimes(1);
    expect(xcodebuild.mock.calls[0]?.[0]).toEqual(argv.includes('--clean') ? { clean: true } : undefined);
    expect(xcodebuild.mock.calls[0]?.[1]?.reactNative).toEqual(
      argv.includes('--expo-no-clean') ? { expoNoClean: true } : undefined,
    );
  },
);

test.each([[], ['--hot-reload'], ['--hot-reload', '--sdk', 'macosx']].map((argv) => ({ argv })))(
  'passes hot reload to the SDK for $argv',
  async ({ argv }) => {
    const hotReload = argv.includes('--hot-reload');
    const { flags } = await parse(argv);
    const proc = Object.assign(Promise.resolve({ exitCode: 0 }), {
      command: { on: jest.fn() },
      stdout: { on: jest.fn() },
      stderr: { on: jest.fn() },
    });
    const xcodebuild = jest.fn((_config: unknown, _options: import('@limrun/api').XcodeBuildOptions) => proc);
    const command = Object.assign(Object.create(XcodeBuild.prototype), {
      parse: async () => ({ args: { path: directory }, flags }),
      setParsedFlags: jest.fn(),
      withAuth: async (run: () => Promise<void>) => run(),
      resolveXcodeTargetOrCreate: async () => ({ type: 'xcode', id: 'sandbox_test' }),
      applyBuildCacheToTarget: jest.fn(),
      resolveXcodeClientForWork: async () => ({ sync: async () => ({ bytesSent: 0 }), xcodebuild }),
      info: jest.fn(),
      isJsonEnabled: () => true,
      outputEvent: jest.fn(),
    });
    await command.run();
    expect(xcodebuild).toHaveBeenCalledTimes(1);
    expect(xcodebuild.mock.calls[0]?.[1]?.hotReload).toBe(hotReload ? true : undefined);
  },
);

test.each([
  { argv: ['--hot-reload', '--configuration', 'Release'], error: /only supported for Debug builds/ },
  { argv: ['--hot-reload', '--sdk', 'iphoneos'], error: /run on an iOS simulator or a macOS instance/ },
  { argv: ['--hot-reload', '--sdk', 'watchsimulator'], error: /run on an iOS simulator or a macOS instance/ },
  {
    argv: ['--hot-reload', '--certificate-p12', certificatePath, '--provisioning-profile', profilePath],
    error: /cannot use signing flags/,
  },
  { argv: ['--hot-reload', '--upload-to-appstore'], error: /cannot upload to App Store Connect/ },
])('rejects hot-reload with $argv before authenticating', async ({ argv, error }) => {
  const parsed = await parse(argv);
  const withAuth = jest.fn();
  const command = Object.assign(Object.create(XcodeBuild.prototype), {
    parse: async () => ({ ...parsed, args: {} }),
    setParsedFlags: jest.fn(),
    withAuth,
    error: (message: string) => {
      throw new Error(message);
    },
  });
  await expect(command.run()).rejects.toThrow(error);
  expect(withAuth).not.toHaveBeenCalled();
});

test('rejects expo-no-clean with XcodeGen before authenticating', async () => {
  const parsed = await parse(['--expo-no-clean', '--xcodegen-spec', 'project.yml']);
  const withAuth = jest.fn();
  const command = Object.assign(Object.create(XcodeBuild.prototype), {
    parse: async () => ({ ...parsed, args: {} }),
    setParsedFlags: jest.fn(),
    withAuth,
    error: (message: string) => {
      throw new Error(message);
    },
  });
  await expect(command.run()).rejects.toThrow(/cannot be combined with Expo/);
  expect(withAuth).not.toHaveBeenCalled();
});

// A missing upload login must fail before creating a billed Xcode instance.
test.each([undefined, 'MISSING'])(
  'rejects missing Apple credentials for team %j before instance work',
  async (teamID) => {
    const fake = fakeSecretsClient();
    if (teamID)
      await new LimrunSigningSecretStore(fake.client).put(
        'appStoreConnectApiKey',
        'TEAM/APP_STORE_CONNECT_API_KEY',
        {
          keyId: 'KEY',
          privateKeyP8Base64: 'private',
          teamID: 'TEAM',
        },
      );
    const parsed = await parse(['--upload-to-appstore', ...(teamID ? ['--team-id', teamID] : [])]);
    const resolveXcodeTargetOrCreate = jest.fn();
    const command = Object.assign(Object.create(XcodeBuild.prototype), {
      parse: async () => ({ ...parsed, args: {} }),
      setParsedFlags: jest.fn(),
      withAuth: async (run: () => Promise<unknown>) => run(),
      resolveXcodeTargetOrCreate,
      info: jest.fn(),
      error: (message: string) => {
        throw new Error(message);
      },
    });
    Object.defineProperty(command, 'client', { value: fake.client });
    await expect(command.run()).rejects.toThrow('Run lim ios apple auth first');
    expect(resolveXcodeTargetOrCreate).not.toHaveBeenCalled();
  },
);

test.each([
  { argv: ['--signing-method', 'app-store-connect', '--team-id', ''], option: 'cloudSigning' },
  {
    argv: [
      '--signing-method',
      'app-store-connect',
      '--upload-to-appstore',
      '--asc-key-secret',
      'TEAM/APP_STORE_CONNECT_API_KEY',
    ],
    option: 'appstore',
  },
])('the build reads the saved key itself: $argv', async ({ argv, option }) => {
  const fake = fakeSecretsClient();
  await new LimrunSigningSecretStore(fake.client).put(
    'appStoreConnectApiKey',
    'TEAM/APP_STORE_CONNECT_API_KEY',
    {
      keyId: 'KEY',
      issuerId: 'ISSUER',
      privateKeyP8Base64: 'private',
      teamID: 'TEAM',
    },
  );
  fake.api.read.mockClear();
  const { flags } = await parse(argv);
  const proc = Object.assign(Promise.resolve({ exitCode: 0 }), {
    command: { on: jest.fn() },
    stdout: { on: jest.fn() },
    stderr: { on: jest.fn() },
  });
  const xcodebuild = jest.fn(() => proc);
  const ensureInstancePermissions = jest.fn();
  const command = Object.assign(Object.create(XcodeBuild.prototype), {
    parse: async () => ({ args: { path: directory }, flags }),
    setParsedFlags: jest.fn(),
    withAuth: async (run: () => Promise<void>) => run(),
    resolveXcodeTargetOrCreate: async () => ({ type: 'xcode', id: 'sandbox_test' }),
    applyBuildCacheToTarget: jest.fn(),
    resolveXcodeClientForWork: async () => ({ sync: async () => ({ bytesSent: 0 }), xcodebuild }),
    ensureInstancePermissions,
    info: jest.fn(),
    isJsonEnabled: () => true,
    outputEvent: jest.fn(),
  });
  Object.defineProperty(command, 'client', { value: fake.client });
  await command.run();
  const sent = (xcodebuild.mock.calls[0] as unknown[])[1] as Record<string, Record<string, unknown>>;
  expect(sent['cloudSigning']).toEqual({
    method: 'app-store-connect',
    teamId: 'TEAM',
    apiKeySecret: 'name/TEAM/APP_STORE_CONNECT_API_KEY',
  });
  if (option === 'appstore') {
    expect(sent['appstore']).toEqual({ apiKeySecret: 'name/TEAM/APP_STORE_CONNECT_API_KEY' });
  }
  expect(JSON.stringify(sent)).not.toContain('private');
  expect(fake.api.read).not.toHaveBeenCalled();
  expect(ensureInstancePermissions).toHaveBeenCalledWith('sandbox_test', [
    'secret:name/TEAM/APP_STORE_CONNECT_API_KEY:read',
  ]);
});

async function runWithVault(argv: string[], prepare: (store: LimrunSigningSecretStore) => Promise<unknown>) {
  const fake = fakeSecretsClient();
  await prepare(new LimrunSigningSecretStore(fake.client));
  fake.api.read.mockClear();
  const { flags } = await parse(argv);
  const proc = Object.assign(Promise.resolve({ exitCode: 0 }), {
    command: { on: jest.fn() },
    stdout: { on: jest.fn() },
    stderr: { on: jest.fn() },
  });
  const xcodebuild = jest.fn((_config: unknown, _options: import('@limrun/api').XcodeBuildOptions) => proc);
  const ensureInstancePermissions = jest.fn();
  const info = jest.fn();
  const command = Object.assign(Object.create(XcodeBuild.prototype), {
    parse: async () => ({ args: { path: directory }, flags }),
    setParsedFlags: jest.fn(),
    withAuth: async (run: () => Promise<void>) => run(),
    resolveXcodeTargetOrCreate: async () => ({ type: 'xcode', id: 'sandbox_test' }),
    applyBuildCacheToTarget: jest.fn(),
    resolveXcodeClientForWork: async () => ({ sync: async () => ({ bytesSent: 0 }), xcodebuild }),
    ensureInstancePermissions,
    info,
    isJsonEnabled: () => true,
    outputEvent: jest.fn(),
    error: (message: string) => {
      throw new Error(message);
    },
  });
  Object.defineProperty(command, 'client', { value: fake.client });
  await command.run();
  return { fake, sent: xcodebuild.mock.calls[0]![1], ensureInstancePermissions, info };
}

const saveTeamKey = (store: LimrunSigningSecretStore) =>
  store.put('appStoreConnectApiKey', 'TEAM/APP_STORE_CONNECT_API_KEY', {
    keyId: 'KEY',
    issuerId: 'ISSUER',
    privateKeyP8Base64: 'private',
    teamID: 'TEAM',
  });

test('an upload without signing flags uses cloud signing with the saved key', async () => {
  const { sent, info } = await runWithVault(['--upload-to-appstore'], saveTeamKey);
  expect(sent.cloudSigning).toEqual({
    method: 'app-store-connect',
    teamId: 'TEAM',
    apiKeySecret: 'name/TEAM/APP_STORE_CONNECT_API_KEY',
  });
  expect(sent.signing).toBeUndefined();
  expect(info).toHaveBeenCalledWith('Signing with Apple cloud signing (app-store-connect).');
});

test('manual signing reads a named certificate and profiles from secret storage', async () => {
  const { fake, sent, ensureInstancePermissions } = await runWithVault(
    [
      '--upload-to-appstore',
      '--certificate-secret',
      'TEAM/DISTRIBUTION',
      '--provisioning-profile-secret',
      'TEAM/app',
      '--provisioning-profile',
      profilePath,
    ],
    async (store) => {
      await saveTeamKey(store);
      await store.put('appleCertificate', 'TEAM/DISTRIBUTION', {
        certificateP12Base64: 'cDEy',
        certificatePassword: 'pw',
        certificateType: 'DISTRIBUTION',
        serialNumber: '1A2B',
      });
      await store.put('appleProvisioningProfile', 'TEAM/app', {
        provisioningProfileBase64: 'YXBw',
        certificateSerialNumbers: '1A2B',
      });
    },
  );
  expect(sent.cloudSigning).toBeUndefined();
  expect(sent.signing).toEqual({
    certificateSecret: 'name/TEAM/DISTRIBUTION',
    provisioningProfilesBase64: [Buffer.from('fixture-profile').toString('base64')],
    provisioningProfileSecrets: ['name/TEAM/app'],
  });
  expect(sent.appstore).toEqual({ apiKeySecret: 'name/TEAM/APP_STORE_CONNECT_API_KEY' });
  expect(ensureInstancePermissions).toHaveBeenCalledWith('sandbox_test', [
    'secret:name/TEAM/APP_STORE_CONNECT_API_KEY:read',
    'secret:name/TEAM/DISTRIBUTION:read',
    'secret:name/TEAM/app:read',
  ]);
  expect(JSON.stringify(sent)).not.toContain('cDEy');
  expect(fake.api.read).not.toHaveBeenCalled();
});
