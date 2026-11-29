import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fakeSecretsClient } from './fake-secrets-client';
import { LimrunSigningSecretStore } from './limrun-signing-store';
import { resolveAppleCredentials } from './apple-auth-credentials';
import { cloudSigningFlagsProblem } from './xcode-signing-options';
import * as apple from '@limrun/apple-auth';

describe('saved Apple credentials', () => {
  let directory: string;
  let fake: ReturnType<typeof fakeSecretsClient>;
  let store: LimrunSigningSecretStore;
  beforeEach(async () => {
    directory = await mkdtemp(path.join(os.tmpdir(), 'lim-apple-'));
    fake = fakeSecretsClient();
    store = new LimrunSigningSecretStore(fake.client);
    await store.put('appStoreConnectApiKey', 'TEAM/APP_STORE_CONNECT_API_KEY', {
      keyId: 'KEY',
      issuerId: 'ISSUER',
      privateKeyP8Base64: 'private',
      teamID: 'TEAM',
    });
    fake.api.read.mockClear();
  });
  afterEach(async () => {
    await rm(directory, { recursive: true, force: true });
  });

  it('references the saved team key for cloud signing without reading it', async () => {
    const flags = { 'signing-method': 'app-store-connect' };
    const saved = await resolveAppleCredentials(flags, fake.client, store);
    expect(saved).toEqual({
      kind: 'secret',
      target: 'name/TEAM/APP_STORE_CONNECT_API_KEY',
      teamID: 'TEAM',
      hasIssuer: true,
    });
    expect(cloudSigningFlagsProblem(flags, saved)).toBeUndefined();
    expect(fake.api.read).not.toHaveBeenCalled();
  });

  it('rejects an individual key for cloud signing before any instance work', async () => {
    await store.put('appStoreConnectApiKey', 'personal/asc', {
      keyId: 'INDIVIDUAL',
      privateKeyP8Base64: 'p',
    });
    const flags = {
      'signing-method': 'app-store-connect',
      'team-id': 'TEAM',
      'asc-key-secret': 'personal/asc',
    };
    const saved = await resolveAppleCredentials(flags, fake.client, store);
    expect(saved).toMatchObject({ kind: 'secret', target: 'name/personal/asc', hasIssuer: false });
    expect(cloudSigningFlagsProblem(flags, saved)).toMatch('team API key');
  });

  it('requires a selection for multiple teams and never falls back to another team', async () => {
    await store.put('appStoreConnectApiKey', 'OTHER/APP_STORE_CONNECT_API_KEY', {
      keyId: 'OTHER',
      privateKeyP8Base64: 'other',
    });
    await expect(resolveAppleCredentials({}, fake.client, store)).rejects.toThrow('--team-id');
    expect(await resolveAppleCredentials({ 'team-id': 'TEAM' }, fake.client, store)).toMatchObject({
      target: 'name/TEAM/APP_STORE_CONNECT_API_KEY',
    });
    expect(await resolveAppleCredentials({ 'team-id': 'MISSING' }, fake.client, store)).toBeUndefined();
    await expect(
      resolveAppleCredentials({ 'asc-key-secret': 'MISSING' }, fake.client, store),
    ).rejects.toThrow('No secret named MISSING');
  });

  it('refuses a secret of another type', async () => {
    await store.put('androidSigningKey', 'com.example/ANDROID_UPLOAD_KEY', { keyAlias: 'upload' });
    await expect(
      resolveAppleCredentials({ 'asc-key-secret': 'com.example/ANDROID_UPLOAD_KEY' }, fake.client, store),
    ).rejects.toThrow('not an App Store Connect key');
  });

  it('explicit credentials win as a complete group', async () => {
    const file = path.join(directory, 'explicit.p8');
    await writeFile(file, 'explicit');
    const saved = await resolveAppleCredentials(
      { 'asc-key-id': 'EXPLICIT', 'asc-key': file },
      fake.client,
      store,
    );
    expect(saved).toEqual({
      kind: 'inline',
      keyId: 'EXPLICIT',
      privateKeyP8Base64: Buffer.from('explicit').toString('base64'),
    });
    await expect(resolveAppleCredentials({ 'asc-key-id': 'EXPLICIT' }, fake.client, store)).rejects.toThrow(
      'both',
    );
    await expect(
      resolveAppleCredentials(
        { 'asc-key-id': 'EXPLICIT', 'asc-key': file, 'asc-key-secret': 'x' },
        fake.client,
        store,
      ),
    ).rejects.toThrow('not both');
  });

  it('loads the actual publish-to-stores primitives on Node', () => {
    expect(typeof apple.startBrowserOwnedAppleIDLogin).toBe('function');
    expect(typeof apple.ensureAppStoreConnectApiKeySecret).toBe('function');
  });
});
