import { Parser } from '@oclif/core';
import { fakeSecretsClient } from './fake-secrets-client';
import { LimrunSigningSecretStore } from './limrun-signing-store';
import { appleStoreSecrets, playStoreSecrets, renderStoreSecretReport } from './store-secrets';
import AppleSecrets from '../commands/ios/apple/secrets';
import PlaySecrets from '../commands/android/play/secrets';

const now = new Date('2026-11-29T00:00:00Z');

async function vault() {
  const fake = fakeSecretsClient();
  const store = new LimrunSigningSecretStore(fake.client);
  await store.put('appStoreConnectApiKey', 'TEAM/APP_STORE_CONNECT_API_KEY', {
    keyId: 'KEY',
    issuerId: 'ISSUER',
    privateKeyP8Base64: 'private',
    teamID: 'TEAM',
  });
  await store.put('appleCertificate', 'TEAM/DISTRIBUTION', {
    certificateP12Base64: 'cDEy',
    certificateType: 'DISTRIBUTION',
    serialNumber: '1A2B',
    teamID: 'TEAM',
    expirationDate: '2026-01-01T00:00:00Z',
  });
  await store.put('appleProvisioningProfile', 'TEAM/app', {
    provisioningProfileBase64: 'YXBw',
    bundleIDs: 'com.example.app',
    teamID: 'TEAM',
  });
  await store.put('appleProvisioningProfile', 'TEAM/wildcard', {
    provisioningProfileBase64: 'd2lsZA==',
    bundleIDs: 'com.example.*',
    teamID: 'TEAM',
  });
  await store.put('appleProvisioningProfile', 'TEAM/other', {
    provisioningProfileBase64: 'b3RoZXI=',
    bundleIDs: 'com.other.app',
    teamID: 'TEAM',
  });
  await store.put('appStoreConnectApiKey', 'OTHER/APP_STORE_CONNECT_API_KEY', {
    keyId: 'OTHERKEY',
    privateKeyP8Base64: 'p',
  });
  await store.put('generic', 'npm/token', { value: 'x' });
  fake.api.read.mockClear();
  return fake;
}

test('Apple listing shows team credentials and the profiles that cover a bundle, from metadata only', async () => {
  const fake = await vault();
  const report = await appleStoreSecrets(fake.client, { teamId: 'TEAM', bundleId: 'com.example.app' }, now);
  expect(report.secrets.map((s) => s.name)).toEqual([
    'TEAM/APP_STORE_CONNECT_API_KEY',
    'TEAM/DISTRIBUTION',
    'TEAM/app',
    'TEAM/wildcard',
  ]);
  expect(report.secrets[1]).toMatchObject({
    kind: 'Signing certificate',
    usage: '--certificate-secret TEAM/DISTRIBUTION',
    expired: true,
  });
  expect(report.secrets[2]!.usage).toBe('--provisioning-profile-secret TEAM/app');
  expect(report.missing).toEqual([]);
  expect(JSON.stringify(report)).not.toContain('private');
  expect(fake.api.read).not.toHaveBeenCalled();
});

test('Apple listing names what is missing and how to save it', async () => {
  const fake = await vault();
  const several = await appleStoreSecrets(fake.client, {}, now);
  expect(several.missing).toEqual([expect.objectContaining({ need: 'A team selection' })]);
  expect(several.secrets.find((s) => s.name === 'OTHER/APP_STORE_CONNECT_API_KEY')!.usage).toContain(
    'uploads only',
  );
  const none = await appleStoreSecrets(fakeSecretsClient().client, { teamId: 'NEW' }, now);
  expect(none).toEqual({
    secrets: [],
    missing: [expect.objectContaining({ command: 'lim ios apple auth --team-id NEW' })],
  });
  expect(renderStoreSecretReport(none)).toContain('Run: lim ios apple auth --team-id NEW');
});

test('Play listing shows credentials for every app and the upload key for one', async () => {
  const fake = fakeSecretsClient();
  const store = new LimrunSigningSecretStore(fake.client);
  await store.put('googlePlayOAuth', 'GOOGLE_PLAY_OAUTH', { clientId: 'c', refreshToken: 'r' });
  await store.put('googlePlayServiceAccount', 'play/ci', { serviceAccountJsonBase64: 'e30=' });
  await store.put('androidSigningKey', 'com.example.app/ANDROID_UPLOAD_KEY', { keyAlias: 'upload' });
  await store.put('androidSigningKey', 'com.other.app/ANDROID_UPLOAD_KEY', { keyAlias: 'upload' });
  const report = await playStoreSecrets(fake.client, { applicationId: 'com.example.app' }, now);
  expect(report.secrets.map((s) => [s.name, s.usage])).toEqual([
    ['GOOGLE_PLAY_OAUTH', 'gradle build --upload-to-playstore uses it by default'],
    ['play/ci', '--playstore-secret play/ci'],
    ['com.example.app/ANDROID_UPLOAD_KEY', 'gradle build --sign uses it for com.example.app'],
  ]);
  expect(report.missing).toEqual([]);

  const empty = await playStoreSecrets(fakeSecretsClient().client, { applicationId: 'com.new.app' }, now);
  expect(empty.missing.map((m) => m.command)).toEqual([
    'lim android play auth',
    'lim android play generate-keystore --application-id com.new.app',
  ]);
});

test.each([
  { Command: AppleSecrets, argv: ['--team-id', 'TEAM', '--bundle-id', 'com.example.app'] },
  { Command: PlaySecrets, argv: ['--application-id', 'com.example.app'] },
])('$Command.name prints a table and returns the report as JSON', async ({ Command, argv }) => {
  const fake = await vault();
  const parsed = await Parser.parse(argv, { flags: Command.flags as typeof AppleSecrets.flags });
  const outputResult = jest.fn();
  const command = Object.assign(Object.create(Command.prototype), {
    parse: async () => parsed,
    setParsedFlags: jest.fn(),
    withAuth: async (fn: () => Promise<unknown>) => fn(),
    outputResult,
  });
  Object.defineProperty(command, 'client', { value: fake.client });
  await command.run();
  const [report, table] = outputResult.mock.calls[0]!;
  expect(report).toHaveProperty('secrets');
  expect(report).toHaveProperty('missing');
  expect(typeof table).toBe('string');
  expect(fake.api.read).not.toHaveBeenCalled();
});
