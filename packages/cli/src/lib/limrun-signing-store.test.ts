import { LimrunSigningSecretStore, withAuthRetries } from './limrun-signing-store';
import { fakeSecretsClient } from './fake-secrets-client';

const TYPE = 'appStoreConnectApiKey';
const NAME = 'TEAM/APP_STORE_CONNECT_API_KEY';

function store(vault: ReturnType<typeof fakeSecretsClient>) {
  return new LimrunSigningSecretStore(vault.client, { valueTimeoutMs: 0, sleep: async () => {} });
}

test('a login retry of create writes into the empty secret its first attempt made', async () => {
  const vault = fakeSecretsClient();
  // The first attempt makes the secret, then the login expires before the value is written.
  vault.api.write.mockRejectedValueOnce(new Error('login expired'));
  let attempts = 0;
  const retrying = withAuthRetries(
    () => store(vault),
    async (fn) => {
      for (;;) {
        attempts++;
        try {
          return await fn();
        } catch (error) {
          if (attempts > 1) throw error;
        }
      }
    },
  );
  const result = await retrying.create(
    TYPE,
    NAME,
    { keyId: 'KEY', privateKeyP8Base64: 'p8' },
    { ownField: 'keyId' },
  );
  expect(result.created).toBe(true);
  expect(attempts).toBe(2);
  expect(vault.value(NAME)).toEqual({ keyId: 'KEY', privateKeyP8Base64: 'p8' });
});

test('create never writes into an empty secret made for another value', async () => {
  const vault = fakeSecretsClient();
  await vault.client.secrets.create({ name: NAME, type: TYPE, metadata: { keyId: 'OTHER' } });
  await expect(
    store(vault).create(TYPE, NAME, { keyId: 'KEY', privateKeyP8Base64: 'p8' }, { ownField: 'keyId' }),
  ).rejects.toThrow('exists but has no value');
  expect(vault.value(NAME)).toBeUndefined();
});
