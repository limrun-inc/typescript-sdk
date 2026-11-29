import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';

import { resolveApplicationId, resolveEscrowedSigning, saveProvidedKey } from './gradle-signing';
import { fakeSecretsClient } from './fake-secrets-client';
import { LimrunSigningSecretStore } from './limrun-signing-store';

describe('resolveApplicationId', () => {
  let dir: string;

  beforeEach(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'lim-sign-'));
  });

  afterEach(() => {
    fs.rmSync(dir, { recursive: true, force: true });
  });

  it('prefers the explicit flag over any detection', () => {
    fs.writeFileSync(
      path.join(dir, 'app.json'),
      JSON.stringify({ expo: { android: { package: 'com.expo' } } }),
    );
    expect(resolveApplicationId({ explicit: 'com.flag', syncPath: dir })).toBe('com.flag');
  });

  it('reads the Expo android package, honoring --expo-app-dir', () => {
    const appDir = path.join(dir, 'apps/mobile');
    fs.mkdirSync(appDir, { recursive: true });
    fs.writeFileSync(
      path.join(appDir, 'app.json'),
      JSON.stringify({ expo: { android: { package: 'com.expo' } } }),
    );
    expect(resolveApplicationId({ syncPath: dir, expoAppDir: 'apps/mobile' })).toBe('com.expo');
  });

  it('falls back to app/build.gradle in Groovy form', () => {
    fs.mkdirSync(path.join(dir, 'app'), { recursive: true });
    fs.writeFileSync(
      path.join(dir, 'app/build.gradle'),
      'android {\n  defaultConfig {\n    applicationId "com.groovy"\n  }\n}\n',
    );
    expect(resolveApplicationId({ syncPath: dir })).toBe('com.groovy');
  });

  it('parses the Kotlin DSL form, honoring --project-path', () => {
    fs.mkdirSync(path.join(dir, 'android/app'), { recursive: true });
    fs.writeFileSync(path.join(dir, 'android/app/build.gradle.kts'), 'applicationId = "com.kts"\n');
    expect(resolveApplicationId({ syncPath: dir, projectPath: 'android' })).toBe('com.kts');
  });

  it('finds the conventional android/ layout without --project-path (bare React Native)', () => {
    fs.mkdirSync(path.join(dir, 'android/app'), { recursive: true });
    fs.writeFileSync(
      path.join(dir, 'android/app/build.gradle'),
      'android {\n  defaultConfig {\n    applicationId "com.bare.rn"\n  }\n}\n',
    );
    expect(resolveApplicationId({ syncPath: dir })).toBe('com.bare.rn');
  });

  it('skips commented-out applicationId lines', () => {
    fs.mkdirSync(path.join(dir, 'app'), { recursive: true });
    fs.writeFileSync(
      path.join(dir, 'app/build.gradle'),
      '// applicationId "com.old.name"\napplicationId "com.live.name" // was com.older\n',
    );
    expect(resolveApplicationId({ syncPath: dir })).toBe('com.live.name');
  });

  it('asks for --application-id when nothing is detectable', () => {
    expect(() => resolveApplicationId({ syncPath: dir })).toThrow(/--application-id/);
  });
});

describe('saveProvidedKey', () => {
  const provided = {
    keystoreBase64: 'a2V5c3RvcmU=',
    keystorePassword: 'store',
    keyAlias: 'upload',
    keyPassword: 'key',
  };

  it('saves a new key in Limrun secret storage', async () => {
    const fake = fakeSecretsClient();
    await expect(saveProvidedKey(fake.client, 'com.x', provided)).resolves.toBe(true);
    expect(fake.value('com.x/ANDROID_UPLOAD_KEY')).toEqual(provided);
    expect([...fake.secrets.values()][0]).toMatchObject({
      type: 'androidSigningKey',
      metadata: { keyAlias: 'upload' },
    });
  });

  it('accepts an identical already-saved key', async () => {
    const fake = fakeSecretsClient();
    await saveProvidedKey(fake.client, 'com.x', provided);
    await expect(saveProvidedKey(fake.client, 'com.x', provided)).resolves.toBe(false);
  });

  it('hard-fails when a DIFFERENT key is already saved', async () => {
    const fake = fakeSecretsClient();
    await saveProvidedKey(fake.client, 'com.x', { ...provided, keystoreBase64: 'b3RoZXI=' });
    await expect(saveProvidedKey(fake.client, 'com.x', provided)).rejects.toThrow(
      /already has a different upload key/,
    );
    expect(fake.value('com.x/ANDROID_UPLOAD_KEY')?.keystoreBase64).toBe('b3RoZXI=');
  });
});

describe('resolveEscrowedSigning', () => {
  it('generates the key once and then only references it', async () => {
    const fake = fakeSecretsClient();
    const first = await resolveEscrowedSigning(fake.client, 'com.x');
    expect(first).toEqual({
      signing: { keystoreSecret: 'name/com.x/ANDROID_UPLOAD_KEY' },
      permission: 'secret:name/com.x/ANDROID_UPLOAD_KEY:read',
      created: true,
    });
    const generated = fake.value('com.x/ANDROID_UPLOAD_KEY');
    expect(Object.keys(generated ?? {}).sort()).toEqual([
      'keyAlias',
      'keyPassword',
      'keystoreBase64',
      'keystorePassword',
    ]);
    fake.api.read.mockClear();
    fake.api.write.mockClear();
    await expect(resolveEscrowedSigning(fake.client, 'com.x')).resolves.toMatchObject({ created: false });
    expect(fake.api.read).not.toHaveBeenCalled();
    expect(fake.api.write).not.toHaveBeenCalled();
    expect(fake.value('com.x/ANDROID_UPLOAD_KEY')).toEqual(generated);
  });

  it('adopts the key another build created first', async () => {
    const fake = fakeSecretsClient();
    const store = new LimrunSigningSecretStore(fake.client);
    // The other build created its container between our lookup and our create.
    jest.spyOn(store, 'find').mockResolvedValueOnce(undefined);
    await store.put('androidSigningKey', 'com.x/ANDROID_UPLOAD_KEY', { keystoreBase64: 'd2lubmVy' });
    await expect(resolveEscrowedSigning(fake.client, 'com.x', store)).resolves.toMatchObject({
      created: false,
    });
    expect(fake.value('com.x/ANDROID_UPLOAD_KEY')).toEqual({ keystoreBase64: 'd2lubmVy' });
  });

  it('refuses a secret of another type under the key name', async () => {
    const fake = fakeSecretsClient();
    await new LimrunSigningSecretStore(fake.client).put('generic', 'com.x/ANDROID_UPLOAD_KEY', {
      value: 'x',
    });
    await expect(resolveEscrowedSigning(fake.client, 'com.x')).rejects.toThrow('not an Android upload key');
  });
});
