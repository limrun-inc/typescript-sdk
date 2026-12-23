const { test } = require('node:test');
const assert = require('node:assert/strict');
const { execFile } = require('node:child_process');
const { promisify } = require('node:util');
const { mkdtemp, readFile, writeFile, rm, stat } = require('node:fs/promises');
const { tmpdir } = require('node:os');
const path = require('node:path');
const { createServer } = require('node:http');
const forge = require('node-forge');
const exec = promisify(execFile);
const cli = path.resolve(__dirname, '../bin/run.js');

function crc32c(bytes) {
  let crc = 0xffffffff;
  for (const byte of bytes) {
    crc ^= byte;
    for (let bit = 0; bit < 8; bit++) crc = (crc >>> 1) ^ (crc & 1 ? 0x82f63b78 : 0);
  }
  return String((crc ^ 0xffffffff) >>> 0);
}

// A Limrun API with secret storage, plus Google Secret Manager behind a rewritten host.
function fakeSecretBackend() {
  const secrets = new Map();
  const values = new Map();
  let next = 0;
  const byTarget = (target) =>
    target.startsWith('name/') ?
      [...secrets.values()].find((s) => s.name === target.slice(5))
    : secrets.get(target);
  async function body(req) {
    let text = '';
    for await (const chunk of req) text += chunk;
    return text ? JSON.parse(text) : undefined;
  }
  async function handle(req, res) {
    const url = new URL(req.url, 'http://localhost');
    const json = (status, value) =>
      res.writeHead(status, { 'content-type': 'application/json' }).end(JSON.stringify(value));
    if (url.pathname === '/v1/whoami') return json(200, { organization: { id: 'org_e2e' } });
    if (url.pathname === '/v1/organizations/org_e2e/secrets' && req.method === 'GET') {
      const filter = url.searchParams.get('nameFilter');
      const offset = Number(url.searchParams.get('offset') ?? 0);
      const limit = Number(url.searchParams.get('limit') ?? 50);
      const list = [...secrets.values()].filter((s) => !filter || s.name === filter);
      return json(200, { secrets: list.slice(offset, offset + limit) });
    }
    if (url.pathname === '/v1/secrets' && req.method === 'POST') {
      const { name, type, metadata } = await body(req);
      if ([...secrets.values()].some((s) => s.name === name)) return json(409, { message: 'exists' });
      const id = `secret_0${String(next++).padStart(25, '0')}`;
      const secret = {
        id,
        name,
        type,
        metadata: metadata ?? {},
        organizationId: 'org_e2e',
        storageLocation: 'us',
        state: 'ready',
        createdAt: new Date().toISOString(),
      };
      secrets.set(id, secret);
      return json(201, secret);
    }
    if (url.pathname === '/v1/secrets/access_tokens' && req.method === 'POST') {
      const { target, action } = await body(req);
      const secret = byTarget(target);
      if (!secret) return json(404, { message: 'not found' });
      return json(200, {
        accessToken: 'google-grant',
        action,
        resource: `projects/e2e/secrets/${secret.id}`,
        expiresAt: new Date(Date.now() + 60000).toISOString(),
      });
    }
    const google = url.pathname.match(
      /^\/google\/v1\/projects\/e2e\/secrets\/(secret_[0-9a-z]+)(\/versions\/latest:access|:addVersion)$/,
    );
    if (google && req.headers.authorization === 'Bearer google-grant') {
      const [, id, operation] = google;
      if (operation === ':addVersion') {
        values.set(id, (await body(req)).payload);
        return json(200, {});
      }
      return values.has(id) ? json(200, { payload: values.get(id) }) : json(404, { error: {} });
    }
    return json(500, { message: `Unexpected ${req.method} ${url.pathname}` });
  }
  return {
    handle,
    value(name) {
      const secret = [...secrets.values()].find((s) => s.name === name);
      const payload = secret && values.get(secret.id);
      return payload && JSON.parse(Buffer.from(payload.data, 'base64').toString());
    },
    secrets,
    crc32c,
  };
}

async function setup(t) {
  const directory = await mkdtemp(path.join(tmpdir(), 'lim-store-e2e-'));
  t.after(() => rm(directory, { recursive: true, force: true }));
  const backend = fakeSecretBackend();
  const requests = [];
  const server = createServer((req, res) => {
    requests.push(`${req.method} ${req.url.split('?')[0]}`);
    backend.handle(req, res).catch((error) => res.writeHead(500).end(String(error)));
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  t.after(() => new Promise((resolve) => server.close(resolve)));
  const base = `http://127.0.0.1:${server.address().port}`;
  // Isolate the real CLI's local files and send Google Secret Manager traffic to the fake.
  const preload = path.join(directory, 'preload.cjs');
  // The preload reads the fake's address from the environment rather than from generated code.
  await writeFile(
    preload,
    `require('node:os').homedir = () => process.env.LIM_E2E_HOME;
const realFetch = globalThis.fetch;
globalThis.fetch = (input, init) => {
  const url = String(input instanceof Request ? input.url : input);
  return realFetch(url.replace('https://secretmanager.googleapis.com/', process.env.LIM_E2E_GOOGLE), init);
};
`,
  );
  const env = {
    ...process.env,
    LIM_DISABLE_TELEMETRY: '1',
    LIM_API_KEY: 'lim-e2e-unused',
    LIM_API_ENDPOINT: base,
    LIM_E2E_HOME: directory,
    LIM_E2E_GOOGLE: `${base}/google/`,
  };
  async function run(args, succeeds = true) {
    let result;
    try {
      result = await exec(process.execPath, ['--require', preload, cli, ...args, '--json'], {
        cwd: directory,
        env,
        timeout: 15000,
      });
      assert.ok(succeeds, 'Command unexpectedly succeeded');
    } catch (error) {
      if (succeeds) throw error;
      assert.equal(typeof error.code, 'number');
      result = error;
    }
    assert.deepEqual(
      requests.filter(
        (request) =>
          !/ \/(v1\/whoami|v1\/secrets|v1\/organizations\/org_e2e\/secrets|google\/)/.test(request),
      ),
      [],
      'A store command reached beyond secret storage',
    );
    return JSON.parse(succeeds ? result.stdout : result.stderr);
  }
  return { directory, run, backend, requests };
}

async function privateFile(file) {
  if (process.platform !== 'win32') assert.equal((await stat(file)).mode & 0o777, 0o600);
}

test('Play CLI generates, preserves, and exports a usable upload key across processes', async (t) => {
  const { directory, run, backend } = await setup(t);
  const application = ['--application-id', 'com.example.storeauthe2e'];
  const generated = await run(['android', 'play', 'generate-keystore', ...application]);
  assert.equal(generated.secret, 'com.example.storeauthe2e/ANDROID_UPLOAD_KEY');
  const before = backend.value('com.example.storeauthe2e/ANDROID_UPLOAD_KEY');
  assert.ok(before.keystoreBase64);
  const [secret] = backend.secrets.values();
  assert.equal(secret.type, 'androidSigningKey');
  assert.deepEqual(Object.keys(secret.metadata), ['keyAlias']);
  await run(['android', 'play', 'generate-keystore', ...application], false);
  assert.deepEqual(backend.value('com.example.storeauthe2e/ANDROID_UPLOAD_KEY'), before);
  await assert.rejects(stat(path.join(directory, '.lim/secrets')), { code: 'ENOENT' });
  const output = path.join(directory, 'upload.p12');
  const credentials = path.join(directory, 'credentials.json');
  const args = [
    'android',
    'play',
    'export-keystore',
    ...application,
    '--output',
    output,
    '--credentials-output',
    credentials,
  ];
  await writeFile(credentials, 'existing');
  await run(args, false);
  await assert.rejects(stat(output), { code: 'ENOENT' });
  assert.equal(await readFile(credentials, 'utf8'), 'existing');
  await rm(credentials);
  const response = await run(args);
  const { keystorePassword, keyAlias } = JSON.parse(await readFile(credentials, 'utf8'));
  assert.equal(keystorePassword, before.keystorePassword);
  assert.ok(!JSON.stringify(response).includes(keystorePassword));
  const p12 = forge.pkcs12.pkcs12FromAsn1(
    forge.asn1.fromDer((await readFile(output)).toString('binary')),
    keystorePassword,
  );
  const bags = p12.getBags({ friendlyName: keyAlias }).friendlyName;
  assert.ok(bags.some((bag) => bag.key));
  assert.ok(bags.some((bag) => bag.cert));
  await privateFile(output);
  await privateFile(credentials);
});

test('Apple CLI generates a matching key/CSR and exports a usable certificate P12', async (t) => {
  const { directory, run, requests } = await setup(t);
  const key = path.join(directory, 'signing.der');
  const csrPath = path.join(directory, 'request.pem');
  const args = [
    'ios',
    'apple',
    'generate-signing-key',
    '--common-name',
    'CLI E2E',
    '--private-key-output',
    key,
    '--csr-output',
    csrPath,
  ];
  await writeFile(csrPath, 'existing');
  await run(args, false);
  await assert.rejects(stat(key), { code: 'ENOENT' });
  assert.equal(await readFile(csrPath, 'utf8'), 'existing');
  await rm(csrPath);
  await run(args);
  const csr = forge.pki.certificationRequestFromPem(await readFile(csrPath, 'utf8'));
  assert.ok(csr.verify());
  const privateKey = forge.pki.privateKeyFromAsn1(
    forge.asn1.fromDer((await readFile(key)).toString('binary')),
  );
  assert.equal(csr.publicKey.n.toString(16), privateKey.n.toString(16));
  const certificate = forge.pki.createCertificate();
  certificate.publicKey = csr.publicKey;
  certificate.serialNumber = '01';
  certificate.validity.notBefore = new Date();
  certificate.validity.notAfter = new Date(Date.now() + 86400000);
  certificate.setSubject(csr.subject.attributes);
  certificate.setIssuer(csr.subject.attributes);
  certificate.sign(privateKey, forge.md.sha256.create());
  const certificatePath = path.join(directory, 'certificate.der');
  await writeFile(
    certificatePath,
    Buffer.from(forge.asn1.toDer(forge.pki.certificateToAsn1(certificate)).getBytes(), 'binary'),
  );
  const password = path.join(directory, 'password');
  await writeFile(password, 'e2e-password\n');
  const output = path.join(directory, 'signing.p12');
  await run([
    'ios',
    'apple',
    'export-certificate-p12',
    '--private-key',
    key,
    '--certificate',
    certificatePath,
    '--password-file',
    password,
    '--output',
    output,
  ]);
  const p12 = forge.pkcs12.pkcs12FromAsn1(
    forge.asn1.fromDer((await readFile(output)).toString('binary')),
    'e2e-password',
  );
  assert.ok(p12.getBags({ bagType: forge.pki.oids.certBag })[forge.pki.oids.certBag].length);
  await privateFile(key);
  await privateFile(csrPath);
  await privateFile(output);
  assert.deepEqual(requests, [], 'Local key generation contacted the API');
});

test('Apple upload without a saved login fails after reading only secret metadata', async (t) => {
  const { run } = await setup(t);
  for (const flags of [[], ['--team-id', 'MISSING']]) {
    const result = await run(['xcode', 'build', '--upload-to-appstore', ...flags], false);
    assert.match(JSON.stringify(result), /Save an App Store Connect key first/);
  }
});
