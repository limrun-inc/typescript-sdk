import { Parser } from '@oclif/core';
import GradleBuild from './build';
import type { GradleBuildOptions } from '@limrun/api';
import { gradleBuildOptionsFromFlags } from '../../lib/gradle-build-options';
import { fakeSecretsClient } from '../../lib/fake-secrets-client';
import { LimrunSigningSecretStore } from '../../lib/limrun-signing-store';

test.each([false, true])('passes expo-no-clean=%s to the SDK', async (noClean) => {
  const { flags } = await Parser.parse(noClean ? ['--expo-no-clean'] : [], {
    flags: GradleBuild.flags,
  });
  expect(gradleBuildOptionsFromFlags(flags).reactNative).toEqual(noClean ? { expoNoClean: true } : undefined);
});

describe('store credentials from Limrun secret storage', () => {
  async function run(argv: string[], prepare: (store: LimrunSigningSecretStore) => Promise<void>) {
    const fake = fakeSecretsClient();
    await prepare(new LimrunSigningSecretStore(fake.client));
    fake.api.read.mockClear();
    const { flags } = await Parser.parse(argv, { flags: GradleBuild.flags });
    let sent: GradleBuildOptions | undefined;
    const resolveGradleTargetOrCreate = jest.fn(async () => ({ type: 'gradle', id: 'gradle_test' }));
    const ensureInstancePermissions = jest.fn();
    const command = Object.assign(Object.create(GradleBuild.prototype), {
      parse: async () => ({ args: { path: process.cwd() }, flags }),
      setParsedFlags: jest.fn(),
      withAuth: async (fn: () => Promise<unknown>) => fn(),
      resolveGradleTargetOrCreate,
      applyBuildCacheToTarget: jest.fn(),
      ensureSecretPermissions: jest.fn(),
      ensureInstancePermissions,
      resolveGradleClient: async () => ({
        sync: async () => ({ bytesSent: 0 }),
        gradlebuild: (options: GradleBuildOptions) => {
          sent = options;
          throw new Error('captured');
        },
      }),
      info: jest.fn(),
      error: (message: string) => {
        throw new Error(message);
      },
    });
    Object.defineProperty(command, 'client', { value: fake.client });
    const result = command.run().then(
      () => undefined,
      (error: Error) => error,
    );
    return { fake, sent: () => sent, result, resolveGradleTargetOrCreate, ensureInstancePermissions };
  }

  test('signs with the saved upload key and publishes with the saved Google sign-in by reference', async () => {
    const { fake, sent, result, ensureInstancePermissions } = await run(
      ['--sign', '--application-id', 'com.example.app', '--upload-to-playstore'],
      async (store) => {
        await store.put('googlePlayOAuth', 'GOOGLE_PLAY_OAUTH', { clientId: 'c', refreshToken: 'r' });
      },
    );
    expect((await result)?.message).toBe('captured');
    expect(sent()?.signing).toEqual({ keystoreSecret: 'name/com.example.app/ANDROID_UPLOAD_KEY' });
    expect(sent()?.playstore).toEqual({ credentialsSecret: 'name/GOOGLE_PLAY_OAUTH' });
    expect(ensureInstancePermissions).toHaveBeenCalledWith('gradle_test', [
      'secret:name/GOOGLE_PLAY_OAUTH:read',
      'secret:name/com.example.app/ANDROID_UPLOAD_KEY:read',
    ]);
    // The key was generated and saved here once, but never read back.
    expect(fake.value('com.example.app/ANDROID_UPLOAD_KEY')?.['keyAlias']).toBe('upload');
    expect(fake.api.read).not.toHaveBeenCalled();
  });

  test('a missing Play login fails before generating a key or creating an instance', async () => {
    const { fake, result, resolveGradleTargetOrCreate } = await run(
      ['--sign', '--application-id', 'com.example.app', '--upload-to-playstore'],
      async () => {},
    );
    expect((await result)?.message).toMatch('Run lim android play auth first');
    expect(resolveGradleTargetOrCreate).not.toHaveBeenCalled();
    expect(fake.secrets.size).toBe(0);
  });
});
