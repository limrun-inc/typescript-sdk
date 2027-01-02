# @limrun/device-keys

Create [DPoP proofs](https://www.rfc-editor.org/rfc/rfc9449) for Limrun endpoints. The default entry point uses Web Crypto and has no Node dependencies. Use `@limrun/device-keys/node` for a CLI key that survives process exits.

- Call `browserKey(apiOrigin)` to open a non-exportable key in IndexedDB.
- Call `ephemeralKey()` once per federated client. Keep that key for the token exchange, API calls and renewals. Never save it to disk.
- For a CLI login, call `createKey(helperPath)` once and store the returned reference as a secret. Call `signer(reference, helperPath)` to reopen it. The packaged CLI supplies the compiled Mac helper. Windows uses DPAPI. A software reference on other systems contains the private key and requires owner-only storage.

```ts
import { ephemeralKey, proof } from '@limrun/device-keys';

const key = await ephemeralKey();
const endpoint = new URL('https://sts.limrun.com/v1/access_tokens');
const exchangeProof = await proof(key, 'POST', endpoint);
```

Send `exchangeProof` in the `DPoP` request header. Require a DPoP token response. For each API call use `proof(key, method, url, accessToken)` and send `Authorization: DPoP <accessToken>`. Generate a fresh proof on every retry. Keep both headers out of logs.

Key generation prefers ML-DSA-87 and falls back to ES384 when unavailable. An existing key never changes algorithms during a session.
