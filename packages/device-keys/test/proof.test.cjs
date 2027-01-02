const assert = require('node:assert/strict');
const { test } = require('node:test');
const { createPublicKey, verify } = require('node:crypto');
const { ephemeralKey, proof, digest } = require('../dist/index');
const { createKey, signer } = require('../dist/node');

for (const [kind, generate] of [
  ['ephemeral', ephemeralKey],
  ['persisted', () => signer(JSON.parse(JSON.stringify(createKey())))],
]) {
  test(kind + ' signs an RFC 9449 proof with a public JWK', async () => {
    const key = await generate();
    const url = new URL('https://api.example/v1/a%2Fb?secret=value#hash');
    const jwt = await proof(key, 'GET', url, 'token');
    const [header, body, sig] = jwt.split('.');
    const decode = (part) => JSON.parse(Buffer.from(part, 'base64url'));
    const { alg, typ, jwk } = decode(header);
    assert.equal(typ, 'dpop+jwt');
    assert.deepEqual(
      Object.keys(jwk),
      alg === 'ML-DSA-87' ? ['alg', 'kty', 'pub'] : ['crv', 'kty', 'x', 'y'],
    );
    assert.ok(['ML-DSA-87', 'ES384'].includes(alg));
    assert.equal(decode(body).htu, 'https://api.example/v1/a%2Fb');
    assert.equal(decode(body).ath, await digest('token'));
    assert.ok(
      verify(
        alg === 'ML-DSA-87' ? null : 'sha384',
        Buffer.from(header + '.' + body),
        { key: createPublicKey({ format: 'jwk', key: jwk }), dsaEncoding: 'ieee-p1363' },
        Buffer.from(sig, 'base64url'),
      ),
    );
    assert.ok(jwt.length < 16384);
    const another = await generate();
    assert.notDeepEqual(another.jwk, jwk);
  });
}
