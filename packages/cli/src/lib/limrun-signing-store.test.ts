import { fakeSecretsClient } from './fake-secrets-client';
import { LimrunSigningSecretStore, signingSecretMetadata, withAuthRetries } from './limrun-signing-store';

const noSleep = async () => {};

describe('LimrunSigningSecretStore', () => {
  it('round-trips values through secret storage and keeps credentials out of metadata', async () => {
    const fake = fakeSecretsClient();
    const store = new LimrunSigningSecretStore(fake.client);
    const data = { keyId: 'KEY', issuerId: 'ISSUER', privateKeyP8Base64: 'cHJpdmF0ZQ==', teamID: 'TEAM' };
    await store.put('appStoreConnectApiKey', 'TEAM/APP_STORE_CONNECT_API_KEY', data);
    expect(await store.get('appStoreConnectApiKey', 'TEAM/APP_STORE_CONNECT_API_KEY')).toEqual({
      type: 'appStoreConnectApiKey',
      name: 'TEAM/APP_STORE_CONNECT_API_KEY',
      data,
    });
    const [secret] = fake.secrets.values();
    expect(secret!.metadata).toEqual({ keyId: 'KEY', issuerId: 'ISSUER', teamID: 'TEAM' });
    expect(JSON.stringify(fake.api.create.mock.calls)).not.toContain('cHJpdmF0ZQ==');
    expect(await store.get('appStoreConnectApiKey', 'MISSING')).toBeUndefined();
    expect(await store.list()).toEqual([
      expect.objectContaining({ type: 'appStoreConnectApiKey', name: 'TEAM/APP_STORE_CONNECT_API_KEY' }),
    ]);
  });

  it('replaces the value of an existing secret and refreshes its description', async () => {
    const fake = fakeSecretsClient();
    const store = new LimrunSigningSecretStore(fake.client);
    await store.put('googlePlayOAuth', 'GOOGLE_PLAY_OAUTH', { clientId: 'one', refreshToken: 'r1' });
    await store.put('googlePlayOAuth', 'GOOGLE_PLAY_OAUTH', { clientId: 'two', refreshToken: 'r2' });
    expect(fake.secrets.size).toBe(1);
    expect(fake.value('GOOGLE_PLAY_OAUTH')).toEqual({ clientId: 'two', refreshToken: 'r2' });
    expect([...fake.secrets.values()][0]!.metadata).toEqual({ clientId: 'two' });
  });

  it('refuses to overwrite a secret of another type', async () => {
    const fake = fakeSecretsClient();
    const store = new LimrunSigningSecretStore(fake.client);
    await store.put('generic', 'TEAM/APP_STORE_CONNECT_API_KEY', { value: 'mine' });
    await expect(
      store.put('appStoreConnectApiKey', 'TEAM/APP_STORE_CONNECT_API_KEY', { keyId: 'K' }),
    ).rejects.toThrow('holds a generic');
    await expect(store.get('appStoreConnectApiKey', 'TEAM/APP_STORE_CONNECT_API_KEY')).rejects.toThrow(
      'holds a generic',
    );
    expect(fake.value('TEAM/APP_STORE_CONNECT_API_KEY')).toEqual({ value: 'mine' });
  });

  it('waits for new secret storage to become ready before writing', async () => {
    const fake = fakeSecretsClient({ initialState: 'pending' });
    let polls = 0;
    const store = new LimrunSigningSecretStore(fake.client, {
      sleep: async () => {
        if (++polls === 2) fake.markReady();
      },
    });
    await store.put('androidSigningKey', 'com.x/ANDROID_UPLOAD_KEY', { keyAlias: 'upload' });
    expect(polls).toBe(2);
    expect(fake.value('com.x/ANDROID_UPLOAD_KEY')).toEqual({ keyAlias: 'upload' });

    const stuck = fakeSecretsClient({ initialState: 'pending' });
    const impatient = new LimrunSigningSecretStore(stuck.client, { sleep: noSleep, readyTimeoutMs: 0 });
    await expect(impatient.put('androidSigningKey', 'k', { keyAlias: 'upload' })).rejects.toThrow(
      'still being prepared',
    );
    expect(stuck.api.write).not.toHaveBeenCalled();
  });

  it('create keeps the first value and waits briefly for a creator that has not written yet', async () => {
    const fake = fakeSecretsClient();
    const store = new LimrunSigningSecretStore(fake.client, { sleep: noSleep });
    await expect(store.create('androidSigningKey', 'k', { keystoreBase64: 'first' })).resolves.toEqual({
      secret: { type: 'androidSigningKey', name: 'k', data: { keystoreBase64: 'first' } },
      created: true,
    });
    await expect(store.create('androidSigningKey', 'k', { keystoreBase64: 'second' })).resolves.toMatchObject(
      {
        secret: { data: { keystoreBase64: 'first' } },
        created: false,
      },
    );

    // Another client created the container and writes its value while we wait.
    await fake.client.secrets.create({ name: 'racing', type: 'androidSigningKey' });
    let waits = 0;
    const patient = new LimrunSigningSecretStore(fake.client, {
      sleep: async () => {
        if (++waits === 1)
          await fake.client.secrets.write('name/racing', JSON.stringify({ keystoreBase64: 'theirs' }));
      },
    });
    await expect(
      patient.create('androidSigningKey', 'racing', { keystoreBase64: 'ours' }),
    ).resolves.toMatchObject({
      secret: { data: { keystoreBase64: 'theirs' } },
      created: false,
    });
  });

  it('create never writes over a container another client created, even after waiting', async () => {
    const fake = fakeSecretsClient();
    await fake.client.secrets.create({ name: 'orphan', type: 'androidSigningKey' });
    const store = new LimrunSigningSecretStore(fake.client, { sleep: noSleep, valueTimeoutMs: 0 });
    await expect(store.create('androidSigningKey', 'orphan', { keystoreBase64: 'ours' })).rejects.toThrow(
      'lim secret delete orphan',
    );
    expect(fake.api.write).not.toHaveBeenCalled();
  });

  it('ready waits for provisioning and reports secrets that never become ready', async () => {
    const fake = fakeSecretsClient({ initialState: 'pending' });
    await fake.client.secrets.create({ name: 'new', type: 'androidSigningKey' });
    let polls = 0;
    const store = new LimrunSigningSecretStore(fake.client, {
      sleep: async () => {
        if (++polls === 2) fake.markReady();
      },
    });
    await expect(store.ready('new')).resolves.toMatchObject({ name: 'new', state: 'ready' });
    await expect(store.ready('missing')).resolves.toBeUndefined();

    const stuck = fakeSecretsClient({ initialState: 'pending' });
    await stuck.client.secrets.create({ name: 'stuck', type: 'androidSigningKey' });
    const impatient = new LimrunSigningSecretStore(stuck.client, { sleep: noSleep, readyTimeoutMs: 0 });
    await expect(impatient.ready('stuck')).rejects.toThrow('still being prepared');
  });

  it('rejects stored values that are not flat string JSON without echoing them', async () => {
    const fake = fakeSecretsClient();
    const store = new LimrunSigningSecretStore(fake.client);
    await fake.client.secrets.create({ name: 'broken', type: 'androidSigningKey' });
    await fake.client.secrets.write('name/broken', '{"keystoreBase64": SECRET');
    await expect(store.get('androidSigningKey', 'broken')).rejects.toThrow('not valid JSON');
    await expect(store.get('androidSigningKey', 'broken')).rejects.not.toThrow('SECRET');
    await fake.client.secrets.write('name/broken', '{"keystoreBase64": 1}');
    await expect(store.get('androidSigningKey', 'broken')).rejects.toThrow('invalid format');
  });

  it('describes service accounts by their public identity only', () => {
    const account = {
      type: 'service_account',
      client_email: 'ci@p.iam.gserviceaccount.com',
      private_key: 'KEY',
    };
    expect(
      signingSecretMetadata('googlePlayServiceAccount', {
        serviceAccountJsonBase64: Buffer.from(JSON.stringify(account)).toString('base64'),
      }),
    ).toEqual({ client_email: 'ci@p.iam.gserviceaccount.com' });
    expect(
      signingSecretMetadata('googlePlayOAuth', { clientId: 'c', clientSecret: 's', refreshToken: 'r' }),
    ).toEqual({ clientId: 'c' });
  });

  it('retries a store write through the login retry with a fresh store', async () => {
    const fake = fakeSecretsClient();
    let builds = 0;
    let failed = false;
    const withAuth = async <T>(fn: () => Promise<T>): Promise<T> => {
      try {
        return await fn();
      } catch {
        return fn(); // what a re-login does after an expired session
      }
    };
    const store = withAuthRetries(() => {
      builds++;
      const real = new LimrunSigningSecretStore(fake.client);
      if (!failed) {
        failed = true;
        jest.spyOn(real, 'put').mockRejectedValueOnce(new Error('expired session'));
      }
      return real;
    }, withAuth);
    await store.put('googlePlayOAuth', 'GOOGLE_PLAY_OAUTH', { clientId: 'c', refreshToken: 'r' });
    expect(builds).toBe(2);
    expect(fake.value('GOOGLE_PLAY_OAUTH')).toEqual({ clientId: 'c', refreshToken: 'r' });
  });
});
