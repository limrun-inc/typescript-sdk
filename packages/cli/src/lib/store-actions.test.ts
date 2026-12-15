import { Command, Parser } from '@oclif/core';
import { mkdtemp, readFile, rm, stat, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { withAppleSession, type AppleSessionContext } from './apple-session';
import { fakeSecretsClient } from './fake-secrets-client';
import { LimrunSigningSecretStore } from './limrun-signing-store';

import AppleAuth from '../commands/ios/apple/auth';
import { COMMANDS as accounts } from '../commands/ios/apple/accounts';
import { COMMANDS as bundleIds } from '../commands/ios/apple/bundle-ids';
import { COMMANDS as keys } from '../commands/ios/apple/keys';
import { COMMANDS as profiles } from '../commands/ios/apple/profiles';
import { COMMANDS as keystore } from '../commands/android/play/keystore';
import { COMMANDS as publishing } from '../commands/android/play/publishing';

const ListBundles = bundleIds['ios:apple:list-bundle-ids'];
const AssignGroups = bundleIds['ios:apple:assign-app-groups'];
const CreateApp = accounts['ios:apple:create-app'];
const FindApp = accounts['ios:apple:find-app'];
const CreateApiKey = keys['ios:apple:create-api-key'];
const RevokeApiKey = keys['ios:apple:revoke-api-key'];
const DownloadKey = keys['ios:apple:download-developer-key'];
const RegenerateProfile = profiles['ios:apple:regenerate-profile'];
const EnrollSigning = publishing['android:play:enroll-signing'];
const Publish = publishing['android:play:publish'];
const GenerateKeystore = keystore['android:play:generate-keystore'];
const ExportKeystore = keystore['android:play:export-keystore'];

jest.mock('./apple-session', () => ({
  ...jest.requireActual('./apple-session'),
  withAppleSession: jest.fn(),
}));

// These tests cover where the keystore is stored, not how it is made. Inside
// jest, forge's pure-JS certificate signature takes about 650 ms instead of
// 11 ms, which timed this suite out on CI runners. play-auth's own tests and
// test/store-actions.e2e.cjs generate real keystores.
jest.mock('@limrun/play-auth', () => ({
  ...jest.requireActual('@limrun/play-auth'),
  generateAndroidUploadKeystore: jest.fn(async (applicationId: string) => ({
    keystoreBase64: Buffer.from(`keystore for ${applicationId}`).toString('base64'),
    keystorePassword: 'keystore-password',
    keyAlias: 'upload',
    keyPassword: 'keystore-password',
  })),
}));

function setup(CommandClass: typeof Command, argv: string[]) {
  const outputJson = jest.fn();
  const command = Object.assign(Object.create(CommandClass.prototype), {
    parse: () => Parser.parse(argv, { flags: CommandClass.flags }),
    setParsedFlags: jest.fn(),
    outputJson,
    withAuth: async (fn: () => Promise<unknown>) => fn(),
    error: (message: string) => {
      throw new Error(message);
    },
  });
  Object.defineProperty(command, 'client', {
    value: {
      apiKey: 'lim-test',
      accessTokens: { create: jest.fn(async () => ({ token: 'relay-token' })) },
      secrets: vault.client.secrets,
    },
  });
  return { command, outputJson };
}

let directory: string;
let vault: ReturnType<typeof fakeSecretsClient>;
let context: AppleSessionContext;
const request = jest.fn();
const originalFetch = global.fetch;
beforeEach(async () => {
  directory = await mkdtemp(path.join(os.tmpdir(), 'lim-store-actions-'));
  vault = fakeSecretsClient();
  request.mockReset();
  context = {
    relay: { request } as unknown as AppleSessionContext['relay'],
    session: { account: 'user@example.com', expiresAt: Date.now() + 60_000 },
    team: { teamId: 'TEAM', providerId: '123' },
    store: new LimrunSigningSecretStore(vault.client),
  };
  jest.mocked(withAppleSession).mockImplementation(async (_token, _store, _flags, action) => action(context));
});
afterEach(async () => {
  global.fetch = originalFetch;
  await rm(directory, { recursive: true, force: true });
});

test('bundle listing uses the selected team and Mac namespace without minting an Apple key', async () => {
  request.mockResolvedValue({
    status: 200,
    body: { appIds: [{ appIdId: 'A1', identifier: 'com.example.app', name: 'Example' }] },
  });
  const { command, outputJson } = setup(ListBundles, ['--platform', 'mac', '--search', 'example']);
  await command.run();
  expect(request).toHaveBeenCalledTimes(1);
  expect(request).toHaveBeenCalledWith(
    'provisioning',
    expect.objectContaining({
      path: '/account/mac/identifiers/listAppIds.action',
      payload: expect.objectContaining({ teamId: 'TEAM' }),
    }),
  );
  expect(outputJson).toHaveBeenCalledWith([expect.objectContaining({ bundleId: 'com.example.app' })]);
});

test('App Store app creation switches provider before its single mutation', async () => {
  request
    .mockResolvedValueOnce({ status: 200, body: {} })
    .mockResolvedValueOnce({ status: 200, body: { data: { id: '456' } } });
  const { command, outputJson } = setup(CreateApp, ['--bundle-id', 'com.example.app', '--name', 'Example']);
  await command.run();
  expect(request.mock.calls[0]).toEqual([
    'appstoreconnect',
    expect.objectContaining({ path: '/olympus/v1/session', payload: { provider: { providerId: 123 } } }),
  ]);
  expect(request.mock.calls[1][1]).toMatchObject({
    path: '/iris/v1/apps',
    payload: { data: { attributes: { bundleId: 'com.example.app' } } },
  });
  expect(outputJson).toHaveBeenCalledWith({ id: '456', name: 'Example', bundleId: 'com.example.app' });
});

test('unknown providers fail before App Store Connect mutations', async () => {
  context.team = { teamId: 'TEAM', name: 'Team' };
  request.mockResolvedValueOnce({
    status: 200,
    body: {
      availableProviders: [
        { providerId: 1, name: 'Other' },
        { providerId: 2, name: 'Another' },
      ],
    },
  });
  await expect(
    setup(CreateApp, ['--bundle-id', 'com.example.app', '--name', 'Example']).command.run(),
  ).rejects.toThrow('Could not match team TEAM (Team) to an App Store Connect provider');
  // Only the session read that lists the providers reached Apple.
  expect(request).toHaveBeenCalledTimes(1);
});

test('assignment requires an explicit set or explicit clearing', async () => {
  await expect(setup(AssignGroups, ['--id', 'APP']).command.run()).rejects.toThrow('--resource-id');
  await expect(
    setup(AssignGroups, ['--id', 'APP', '--clear', '--resource-id', 'GROUP']).command.run(),
  ).rejects.toThrow('--resource-id');
  expect(request).not.toHaveBeenCalled();
  request.mockResolvedValue({ status: 200, body: {} });
  await setup(AssignGroups, ['--id', 'APP', '--resource-id', 'OLD', '--resource-id', 'NEW']).command.run();
  expect(request.mock.calls[1][1].payload.applicationGroups).toEqual(['OLD', 'NEW']);
  request.mockClear();
  await setup(AssignGroups, ['--id', 'APP', '--clear']).command.run();
  expect(request.mock.calls[1][1].payload.applicationGroups).toEqual([]);
});

test('one-time private downloads refuse existing files without consuming the key', async () => {
  const output = path.join(directory, 'key.p8');
  await writeFile(output, 'existing');
  await expect(setup(DownloadKey, ['--id', 'KEY', '--output', output]).command.run()).rejects.toThrow(
    'EEXIST',
  );
  expect(request).not.toHaveBeenCalled();
  await rm(output);
  request.mockResolvedValue({ status: 200, rawBodyBase64: Buffer.from('private-key').toString('base64') });
  const { command, outputJson } = setup(DownloadKey, ['--id', 'KEY', '--output', output, '--json']);
  await command.run();
  expect(await readFile(output, 'utf8')).toBe('private-key');
  if (process.platform !== 'win32') expect((await stat(output)).mode & 0o777).toBe(0o600);
  expect(JSON.stringify(outputJson.mock.calls)).not.toContain('private-key');
});

test('profile regeneration rejects an empty development device set before a request', async () => {
  await expect(
    setup(RegenerateProfile, [
      '--id',
      'PROFILE',
      '--name',
      'Development',
      '--app-id',
      'APP',
      '--certificate-id',
      'CERT',
      '--distribution-type',
      'limited',
    ]).command.run(),
  ).rejects.toThrow('device ID');
  expect(request).not.toHaveBeenCalled();
});

test('Play signing enrollment targets an existing app without exposing its access token', async () => {
  const token = path.join(directory, 'token');
  await writeFile(token, 'private-token');
  const fetcher = jest.fn(async (_input: unknown, _init?: RequestInit) => Response.json({}));
  global.fetch = fetcher as typeof fetch;
  const { command, outputJson } = setup(EnrollSigning, [
    '--access-token-file',
    token,
    '--developer-id',
    '123',
    '--app-id',
    '456',
  ]);
  await command.run();
  expect(fetcher).toHaveBeenCalledTimes(1);
  expect(fetcher.mock.calls[0][0]).toContain('/developers/123/apps/456/appSigning:autoEnrollNewApp');
  expect(outputJson).toHaveBeenCalledWith({ ok: true, developerId: '123', appId: '456' });
  expect(JSON.stringify(outputJson.mock.calls)).not.toContain('private-token');
});

test('Play publishing validates production rollout and asset selection before calling the registry', async () => {
  const token = path.join(directory, 'token');
  await writeFile(token, 'private-token');
  const fetcher = jest.fn(async (_input: unknown, _init?: RequestInit) => Response.json({ versionCode: 17 }));
  global.fetch = fetcher as typeof fetch;
  const args = [
    '--access-token-file',
    token,
    '--asset-name',
    'app.aab',
    '--package-name',
    'com.example.app',
    '--track',
    'production',
  ];
  await expect(setup(Publish, args).command.run()).rejects.toThrow('release-status');
  expect(fetcher).not.toHaveBeenCalled();
  const { command, outputJson } = setup(Publish, [...args, '--release-status', 'draft']);
  await command.run();
  const [, init] = fetcher.mock.calls[0];
  expect(JSON.parse((init as RequestInit).body as string)).toMatchObject({
    accessToken: 'private-token',
    assetName: 'app.aab',
    track: 'production',
    releaseStatus: 'draft',
  });
  expect(outputJson).toHaveBeenCalledWith({ versionCode: 17 });
});

test('keystore generation saves the key in secret storage, keeps it, and exports it only to files', async () => {
  const { command, outputJson } = setup(GenerateKeystore, ['--application-id', 'com.example.app']);
  await command.run();
  const store = new LimrunSigningSecretStore(vault.client);
  const saved = await store.get('androidSigningKey', 'com.example.app/ANDROID_UPLOAD_KEY');
  expect(saved?.data['keystoreBase64']).toBeTruthy();
  expect(outputJson).toHaveBeenCalledWith({
    applicationId: 'com.example.app',
    secret: 'com.example.app/ANDROID_UPLOAD_KEY',
  });
  await expect(command.run()).rejects.toThrow('already exists');
  expect(await store.get('androidSigningKey', 'com.example.app/ANDROID_UPLOAD_KEY')).toEqual(saved);
  const output = path.join(directory, 'upload.p12');
  const credentials = path.join(directory, 'credentials.json');
  const exported = setup(ExportKeystore, [
    '--application-id',
    'com.example.app',
    '--output',
    output,
    '--credentials-output',
    credentials,
  ]);
  await exported.command.run();
  expect((await readFile(output)).toString('base64')).toBe(saved!.data['keystoreBase64']);
  expect(JSON.parse(await readFile(credentials, 'utf8')).keystorePassword).toBe(
    saved!.data['keystorePassword'],
  );
  expect(JSON.stringify(exported.outputJson.mock.calls)).not.toContain(saved!.data['keystorePassword']);
});

test('app lookup reports an absent app explicitly', async () => {
  request
    .mockResolvedValueOnce({ status: 200, body: {} })
    .mockResolvedValueOnce({ status: 200, body: { data: [] } });
  const { command, outputJson } = setup(FindApp, ['--bundle-id', 'com.example.absent']);
  await command.run();
  expect(outputJson).toHaveBeenCalledWith({ app: null });
});

test('apple auth only signs in and reports the session', async () => {
  const outputResult = jest.fn();
  const { command } = setup(AppleAuth as unknown as typeof Command, []);
  command.outputResult = outputResult;
  await command.run();
  expect(jest.mocked(withAppleSession).mock.lastCall![4]).toBe(false);
  expect(request).not.toHaveBeenCalled();
  expect(vault.client.secrets.create).not.toHaveBeenCalled();
  expect(outputResult).toHaveBeenCalledWith(
    { account: 'user@example.com', expiresAt: new Date(context.session.expiresAt).toISOString() },
    expect.stringContaining('Signed in to Apple as user@example.com'),
  );
});

test('API key creation saves the key in secret storage and returns its name', async () => {
  const pem = '-----BEGIN PRIVATE KEY-----\nAAA\n-----END PRIVATE KEY-----\n';
  request
    .mockResolvedValueOnce({ status: 200, body: {} })
    .mockResolvedValueOnce({ status: 200, body: { data: [] } })
    .mockResolvedValueOnce({ status: 201, body: { data: { id: 'KEY' } } })
    .mockResolvedValueOnce({
      status: 200,
      body: {
        data: { id: 'KEY', attributes: { privateKey: pem } },
        included: [{ type: 'providers', id: '1', attributes: { publicProviderId: 'ISSUER' } }],
      },
    })
    .mockRejectedValueOnce(new Error('no finance access'));
  const { command, outputJson } = setup(CreateApiKey, [
    '--nickname',
    'Lim CLI',
    '--role',
    'ADMIN',
    '--no-all-apps-visible',
  ]);
  await command.run();
  expect(request.mock.calls[2][1].payload.data.attributes).toMatchObject({
    nickname: 'Lim CLI',
    roles: ['ADMIN'],
    allAppsVisible: false,
  });
  expect(vault.value('TEAM/APP_STORE_CONNECT_API_KEY')).toMatchObject({
    keyId: 'KEY',
    issuerId: 'ISSUER',
    roles: 'ADMIN',
    nickname: 'Lim CLI',
    teamID: 'TEAM',
    privateKeyP8Base64: Buffer.from(pem).toString('base64'),
  });
  expect(outputJson).toHaveBeenCalledWith({
    keyId: 'KEY',
    secret: 'TEAM/APP_STORE_CONNECT_API_KEY',
    issuerId: 'ISSUER',
  });
});

test('API key creation keeps a secret saved under its name meanwhile', async () => {
  const pem = '-----BEGIN PRIVATE KEY-----\nAAA\n-----END PRIVATE KEY-----\n';
  const store = new LimrunSigningSecretStore(vault.client);
  request
    .mockResolvedValueOnce({ status: 200, body: {} })
    .mockResolvedValueOnce({ status: 200, body: { data: [] } })
    .mockImplementationOnce(async () => {
      // Someone saves a key under the same name while this one is being created.
      await store.put('appStoreConnectApiKey', 'TEAM/APP_STORE_CONNECT_API_KEY', {
        keyId: 'OTHER',
        privateKeyP8Base64: 'other',
      });
      return { status: 201, body: { data: { id: 'KEY' } } };
    })
    .mockResolvedValueOnce({ status: 200, body: { data: { id: 'KEY', attributes: { privateKey: pem } } } })
    .mockResolvedValue({ status: 200, body: {} });
  await expect(setup(CreateApiKey, ['--nickname', 'Lim CLI']).command.run()).rejects.toThrow(
    'saving it failed: the secret TEAM/APP_STORE_CONNECT_API_KEY was saved by someone else meanwhile',
  );
  expect(vault.value('TEAM/APP_STORE_CONNECT_API_KEY')).toMatchObject({ keyId: 'OTHER' });
});

test('API key creation refuses a taken secret name before creating a key', async () => {
  await new LimrunSigningSecretStore(vault.client).put('appStoreConnectApiKey', 'TEAM/RELEASE', {
    keyId: 'OLD',
    privateKeyP8Base64: 'x',
  });
  request.mockResolvedValueOnce({ status: 200, body: {} });
  await expect(
    setup(CreateApiKey, ['--nickname', 'Lim CLI', '--secret-name', 'TEAM/RELEASE']).command.run(),
  ).rejects.toThrow('The secret TEAM/RELEASE already exists');
  expect(request).toHaveBeenCalledTimes(1);
});

test('API key revocation marks the key inactive after finding it', async () => {
  request
    .mockResolvedValueOnce({ status: 200, body: {} })
    .mockResolvedValueOnce({ status: 200, body: { data: [{ id: 'KEY', attributes: { isActive: true } }] } })
    .mockResolvedValueOnce({ status: 200, body: { data: { id: 'KEY', attributes: { isActive: false } } } });
  const { command, outputJson } = setup(RevokeApiKey, ['--id', 'KEY']);
  await command.run();
  expect(request.mock.calls[2]).toEqual([
    'appstoreconnect',
    {
      method: 'PATCH',
      path: '/iris/v1/apiKeys/KEY',
      payload: { data: { type: 'apiKeys', id: 'KEY', attributes: { isActive: false } } },
    },
  ]);
  expect(outputJson).toHaveBeenCalledWith({ keyId: 'KEY', revoked: true, alreadyRevoked: false });
});

test('API key revocation reports a revoked key without changing it', async () => {
  request
    .mockResolvedValueOnce({ status: 200, body: {} })
    .mockResolvedValueOnce({ status: 200, body: { data: [{ id: 'KEY', attributes: { isActive: false } }] } });
  const { command, outputJson } = setup(RevokeApiKey, ['--id', 'KEY']);
  await command.run();
  expect(request).toHaveBeenCalledTimes(2);
  expect(outputJson).toHaveBeenCalledWith({ keyId: 'KEY', revoked: true, alreadyRevoked: true });
});

test('API key revocation treats a revocation date as revoked', async () => {
  request.mockResolvedValueOnce({ status: 200, body: {} }).mockResolvedValueOnce({
    status: 200,
    body: { data: [{ id: 'KEY', attributes: { revocationDate: '2026-12-05T12:00:00Z' } }] },
  });
  const { command, outputJson } = setup(RevokeApiKey, ['--id', 'KEY']);
  await command.run();
  expect(request).toHaveBeenCalledTimes(2);
  expect(outputJson).toHaveBeenCalledWith({ keyId: 'KEY', revoked: true, alreadyRevoked: true });
});

test('API key revocation passes on Apple errors', async () => {
  request
    .mockResolvedValueOnce({ status: 200, body: {} })
    .mockResolvedValueOnce({ status: 200, body: { data: [{ id: 'KEY', attributes: { isActive: true } }] } })
    .mockResolvedValueOnce({ status: 403, body: { errors: [{ detail: 'Not allowed' }] } });
  await expect(setup(RevokeApiKey, ['--id', 'KEY']).command.run()).rejects.toThrow(
    'Revoking App Store Connect API key KEY failed: Not allowed',
  );
});

test('API key revocation refuses an unknown key before changing anything', async () => {
  request
    .mockResolvedValueOnce({ status: 200, body: {} })
    .mockResolvedValueOnce({ status: 200, body: { data: [] } });
  await expect(setup(RevokeApiKey, ['--id', 'KEY']).command.run()).rejects.toThrow(
    'Team TEAM has no App Store Connect API key KEY.',
  );
  expect(request).toHaveBeenCalledTimes(2);
});
