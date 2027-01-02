import Limrun from '@limrun/api';
import { Parser } from '@oclif/core';
import { COMMANDS } from './workload-identity';
import { resources, validate, grants } from '../lib/permissions';
import { kinds } from '../lib/workload-identity/presets';
import { instructions } from '../lib/workload-identity/instructions';

const repo = ['--repo', 'acme/ios'];
const main = [...repo, '--branch', 'main'];
function fixture() {
  const calls: { method: string; path: string; data: Record<string, unknown> }[] = [];
  const rows = new Map<string, Record<string, unknown>>();
  const status = { deny: false, bindingFailure: false };
  const client = new Limrun({
    apiKey: 'lim_test',
    baseURL: 'https://api.example.test',
    maxRetries: 0,
    fetch: async (input, opts) => {
      const path = new URL(String(input)).pathname,
        method = opts?.method ?? 'GET',
        data = JSON.parse(String(opts?.body ?? '{}'));
      calls.push({ method, path, data });
      if (status.deny) return Response.json({ message: 'Not an administrator' }, { status: 403 });
      if (path === '/v1/whoami') return Response.json({ organization: { id: 'org_example' } });
      const parts =
        /^\/v1\/organizations\/org_example\/federation_(providers|bindings)(?:\/([a-z0-9_]+))?$/.exec(path);
      if (!parts) throw Error('Unexpected path ' + path);
      const provider = parts[1] === 'providers',
        id = parts[2] ?? (provider ? 'federationprovider_01' : 'binding_01');
      if (method === 'GET')
        return parts[2] ?
            Response.json(rows.get(id) ?? {}, { status: rows.has(id) ? 200 : 404 })
          : Response.json({ items: [...rows.values()].filter((row) => 'issuer' in row === provider) });
      if (method === 'DELETE') {
        rows.delete(id);
        return new Response(null, { status: 204 });
      }
      if (status.bindingFailure && !provider)
        return Response.json({ message: 'insufficient permission' }, { status: 403 });
      const row = { id, ...data, createdAt: '2026-12-31' };
      rows.set(id, row);
      return Response.json(row, { status: method === 'POST' ? 201 : 200 });
    },
  });
  async function run(action: string, ...argv: string[]) {
    const C = COMMANDS['workload-identity:' + action]!;
    const output = jest.fn();
    const command = Object.assign(Object.create(C.prototype), {
      parse: () => Parser.parse(argv, { flags: C.flags, args: C.args }),
      outputJson: output,
      output,
      isJsonEnabled: () => argv.includes('--json'),
    });
    Object.defineProperty(command, 'client', { value: client });
    await command.run();
    expect(output).toHaveBeenCalledTimes(1);
    return output.mock.calls[0]![0];
  }
  return { calls, run, rows, status, writes: () => calls.filter((c) => c.method !== 'GET') };
}

test('the offline reference matches the new workload grants and excludes administrative permissions', () => {
  expect(resources).toHaveLength(24);
  for (const item of resources) expect(item.description).toBeTruthy();
  expect(resources.filter((r) => !r.workloadIdentityActions.length).map((r) => r.resource)).toEqual([
    'apikey',
    'billing',
    'member',
    'organization',
  ]);
  for (const r of resources)
    for (const a of r.workloadIdentityActions)
      expect(validate(`${r.resource}:*:${a}`, true).workloadIdentity).toBe(true);
  expect(grants(undefined, true)).toHaveLength(7);
  expect(validate('ios:*:stream')).toMatchObject({ apiKey: false, workloadIdentity: true });
  expect(validate('asset:name/ci/${assertion.repository_id}/*:all')).toMatchObject({
    requiresServerValidation: true,
  });
  expect(validate('asset:name/build:ios/app.ipa:read').apiKey).toBe(true);
  expect(validate('ios:ios_euna_01h455vb4pex5vsknk084sn02q:control')).toMatchObject({
    workloadIdentity: true,
  });
});
test.each([
  '*:*:all',
  'member:*:all',
  'nosuch:*:all',
  'analytics:*:all',
  'idtoken:*:read',
  'support:*:delete',
  'ios:name/../test:all',
  'ios:ios_euna_01h455vb4pex5vsknk084sn02q:create',
  'asset:invalid:read',
  'xcode:name/ci/*:work',
  'device:name/path:install',
  'invalid',
])('reject %s before network access', async (line) => {
  const f = fixture();
  await expect(f.run('setup:github', ...main, '--permission', line, '--json')).rejects.toMatchObject({
    suggestions: expect.any(Array),
  });
  expect(f.calls).toHaveLength(0);
});
test('management refuses ambient workload credentials before contacting the API', async () => {
  const env: NodeJS.ProcessEnv = { ...process.env, LIMRUN_WORKLOAD_IDENTITY_BINDING_ID: 'binding_01' };
  delete env['LIM_API_KEY'];
  const saved = jest.replaceProperty(process, 'env', env);
  try {
    const f = fixture();
    await expect(f.run('binding:list')).rejects.toMatchObject({ code: 'ADMIN_LOGIN_REQUIRED' });
    expect(f.calls).toHaveLength(0);
    await f.run('binding:list', '--api-key', 'lim_test');
    expect(f.calls).toHaveLength(2);
  } finally {
    saved.restore();
  }
});
const ids = ['--owner-id', '123', '--repo-id', '456'];
test('requires --repo even with numeric IDs, before any API request', async () => {
  const f = fixture();
  await expect(f.run('setup:github', ...ids, '--all-products')).rejects.toThrow(/repo/i);
  expect(f.calls).toHaveLength(0);
});
test.each([
  ['--repo', 'Team/app;echo'],
  ['--repo', 'app'],
  ['--repo', 'acme/..'],
  [...repo, '--branch', 'refs/heads/main'],
  [...repo, '--branch', ''],
  [...repo, '--branch', ' '],
])('rejects malformed GitHub arguments %j', async (...argv) => {
  const f = fixture();
  await expect(f.run('setup:github', ...argv, '--all-products')).rejects.toThrow();
  expect(f.calls).toHaveLength(0);
});
test.each([
  { flags: [], target: "assertion.repository == 'acme/ios'" },
  { flags: ids, target: "assertion.repository_id == '456'" },
])('omitting --branch checks only the repository for $target', async ({ flags, target }) => {
  const f = fixture();
  const args = [...repo, ...flags, '--all-products', '--json'];
  const plan = await f.run('setup:github', ...args, '--dry-run');
  expect(plan.binding).toMatchObject({ condition: target, name: 'github-acme/ios' });
  expect(f.writes()).toHaveLength(0);
  const result = await f.run('setup:github', ...args);
  expect(result.binding.condition).toBe(target);
  expect(await f.run('setup:github', ...args)).toMatchObject({ bindingAction: 'reuse' });
  const scoped = await f.run('setup:github', ...args, '--branch', 'release/stable', '--dry-run');
  expect(scoped.bindingAction).toBe('create');
  expect(scoped.binding).toMatchObject({
    condition: target + " && assertion.ref == 'refs/heads/release/stable'",
    name: 'github-acme/ios@release/stable',
  });
  expect(f.writes()).toHaveLength(2);
});
test('GitHub never switches a name-based provider to numeric IDs during setup', async () => {
  const f = fixture();
  const first = await f.run('setup:github', ...main, '--all-products', '--json');
  expect(first.usesIds).toBe(false);
  expect(first.provider.condition).toBe("assertion.repository_owner == 'acme'");
  expect(first.binding.condition).toBe(
    "assertion.repository == 'acme/ios' && assertion.ref == 'refs/heads/main'",
  );
  await expect(f.run('setup:github', ...main, '--all-products', ...ids, '--update')).rejects.toMatchObject({
    code: 'CONFIGURATION_CONFLICT',
  });
  expect(f.writes()).toHaveLength(2);
});
test('GitHub requires both IDs to reuse numeric trust', async () => {
  const f = fixture();
  await f.run('setup:github', ...main, '--all-products', ...ids);
  await expect(f.run('setup:github', ...main, '--all-products', '--update')).rejects.toMatchObject({
    code: 'GITHUB_IDS_REQUIRED',
  });
  await f.run('setup:github', ...main, '--all-products', ...ids);
  expect(f.writes()).toHaveLength(2);
});
test.each([
  ['--owner-id', '12'],
  ['--repo-id', '34'],
  ['--owner-id', 'x', '--repo-id', '456'],
])('rejects missing or nonnumeric GitHub IDs %s', async (...argv) => {
  const f = fixture();
  await expect(f.run('setup:github', ...main, '--all-products', ...argv)).rejects.toMatchObject({
    code: 'INVALID_GITHUB_IDS',
  });
  expect(f.calls).toHaveLength(0);
});
test('GitHub setup prints both manual options and a workflow using the variable', async () => {
  const f = fixture();
  const output = await f.run('setup:github', ...repo, '--all-products');
  expect(output).toContain('all refs');
  expect(output).toContain('gh variable set LIMRUN_BINDING_ID --repo github.com/acme/ios --body binding_01');
  expect(output).toContain('Settings → Secrets and variables → Actions → Variables');
  expect(output).toContain('LIMRUN_BINDING_ID with value binding_01');
  expect(output).toContain('.github/workflows/limrun.yml');
  expect(output).toContain('LIMRUN_WORKLOAD_IDENTITY_BINDING_ID: ${{ vars.LIMRUN_BINDING_ID }}');
  expect(output).toContain('lim whoami');
  expect(output).toContain('lim workload-identity binding instructions binding_01');
});
test('rejects the removed GitHub write flag before saving a binding', async () => {
  const f = fixture();
  await expect(f.run('setup:github', ...main, '--all-products', '--set-github-variable')).rejects.toThrow();
  expect(f.calls).toHaveLength(0);
});
test('setup previews, creates, reuses, and changes grants only with --update', async () => {
  const f = fixture();
  const args = [
    ...ids,
    '--permission',
    'proxy:*:connect',
    '--permission',
    'idtoken:*:create',
    '--permission',
    'support:*:all',
    '--json',
  ];
  const preview = await f.run('setup:github', ...main, ...args, '--dry-run');
  expect(preview.provider.condition).toBe("assertion.repository_owner_id == '123'");
  expect(preview.binding.condition).toBe(
    "assertion.repository_id == '456' && assertion.ref == 'refs/heads/main'",
  );
  expect(f.writes()).toHaveLength(0);
  const result = await f.run('setup:github', ...main, ...args);
  expect(result.bindingId).toBe('binding_01');
  expect(result.instructions.code).toContain(
    'LIMRUN_WORKLOAD_IDENTITY_BINDING_ID: ${{ vars.LIMRUN_BINDING_ID }}',
  );
  expect(result.instructions.code).toContain('id-token: write');
  const { instructions: replay } = await f.run('binding:instructions', result.bindingId, '--json');
  expect(replay.code).toEqual(result.instructions.code);
  expect(replay.step).toContain('gh variable set LIMRUN_BINDING_ID --body binding_01');
  expect(replay.step).toContain('New repository variable');
  expect(result.binding.permissions).toEqual(['proxy:*:connect', 'idtoken:*:create', 'support:*:all']);
  expect(await f.run('setup:github', ...main, ...args)).toMatchObject({
    providerAction: 'reuse',
    bindingAction: 'reuse',
  });
  await expect(f.run('setup:github', ...main, ...ids, '--all-products')).rejects.toMatchObject({
    code: 'UPDATE_REQUIRED',
  });
  expect(f.writes().map((r) => r.method)).toEqual(['POST', 'POST']);
  expect(await f.run('setup:github', ...main, ...ids, '--all-products', '--update', '--quiet')).toBe(
    'binding_01',
  );
  expect(f.writes().at(-1)?.method).toBe('PUT');
  expect(f.rows.get('binding_01')?.permissions).toEqual(grants(undefined, true));
});
test('an existing provider or binding with different trust is never silently changed', async () => {
  const f = fixture();
  await f.run('setup:github', ...main, '--all-products');
  const b = f.rows.get('binding_01')!;
  b.enabled = false;
  await expect(f.run('setup:github', ...main, '--all-products', '--update')).rejects.toMatchObject({
    code: 'CONFIGURATION_CONFLICT',
  });
  b.enabled = true;
  f.rows.get('federationprovider_01')!.condition = 'false';
  await expect(f.run('setup:github', ...main, '--all-products', '--update')).rejects.toMatchObject({
    code: 'CONFIGURATION_CONFLICT',
  });
  expect(f.writes()).toHaveLength(2);
});
test('management commands preserve fields on update, render instructions and handle 204 deletes', async () => {
  const f = fixture();
  const p = await f.run(
    'provider:create',
    '--issuer',
    'https://token.actions.githubusercontent.com',
    '--name',
    'team',
    '--condition',
    "assertion.repository_owner == 'acme'",
    '--jwks-url',
    'https://keys.example.com',
    '--json',
  );
  expect(p.enabled).toBe(true);
  expect(await f.run('provider:list', '--json')).toEqual([p]);
  expect(await f.run('provider:get', p.id, '--json')).toEqual(p);
  await f.run('provider:update', p.id, '--audience', 'custom -- value');
  const b = await f.run(
    'binding:create',
    '--name',
    'smoke',
    '--provider-id',
    p.id,
    '--condition',
    'true',
    '--permission',
    'support:*:read',
    '--json',
  );
  expect(b.instructions.code).toContain('LIMRUN_WORKLOAD_IDENTITY_AUDIENCE: "custom -- value"');
  expect(await f.run('binding:list', '--json')).toHaveLength(1);
  expect(await f.run('binding:get', b.id, '--json')).toMatchObject({ enabled: true, providerId: p.id });
  expect(await f.run('binding:update', b.id, '--no-enabled', '--json')).toMatchObject({
    enabled: false,
    permissions: ['support:*:read'],
  });
  expect(await f.run('binding:instructions', b.id, '--json')).toMatchObject({
    bindingId: b.id,
    enabled: false,
  });
  await f.run('binding:delete', b.id);
  await f.run('provider:delete', p.id);
  expect(f.rows.size).toBe(0);
});
test('guidance for failed approval and recovery from ambiguous writes', async () => {
  const f = fixture();
  f.status.deny = true;
  await expect(f.run('provider:list')).rejects.toMatchObject({
    code: 'FEDERATION_ACCESS_DENIED',
    suggestions: expect.arrayContaining([expect.stringContaining('Manage workload identity')]),
  });
  f.status.deny = false;
  f.status.bindingFailure = true;
  await expect(f.run('setup:github', ...main, '--all-products')).rejects.toMatchObject({
    providerId: 'federationprovider_01',
    code: 'BINDING_SAVE_FAILED',
  });
  f.status.bindingFailure = false;
  expect(await f.run('setup:github', ...main, '--all-products', '--json')).toMatchObject({
    providerAction: 'reuse',
    bindingAction: 'create',
  });
});
const providerCases = [
  ['gitlab', ['--namespace-id', '12', '--project-id', '34', '--branch', 'main'], 'id_tokens:'],
  [
    'kubernetes',
    [
      '--issuer',
      'https://k.example.com',
      '--jwks-url',
      'https://k.example.com/keys',
      '--namespace',
      'ci',
      '--service-account',
      'bot',
    ],
    'serviceAccountToken:',
  ],
  [
    'aws',
    ['--issuer', 'https://team.tokens.sts.global.api.aws', '--role-arn', 'arn:aws:iam::123456789012:role/ci'],
    'aws sts',
  ],
  ['gcp', ['--service-account', '12345'], 'Metadata-Flavor'],
  ['e2b', ['--project-id', 'proj', '--template-id', 'ci'], 'X-Limrun-Subject-Token'],
  [
    'oidc',
    [
      '--name',
      'ci',
      '--issuer',
      'https://example.com',
      '--jwks-url',
      'https://example.com/keys',
      '--provider-condition',
      "assertion.tenant == 'team'",
      '--condition',
      "assertion.sub == 'ci'",
    ],
    'TOKEN_FILE',
  ],
] as const;
test.each(providerCases)('setup and rediscover %s instructions', async (kind, argv, needle) => {
  const f = fixture();
  const result = await f.run('setup:' + kind, ...argv, '--all-products', '--json');
  const guide = await f.run('binding:instructions', result.bindingId, '--json');
  expect(guide.instructions.code).toContain(needle);
  expect(guide.instructions).toEqual(result.instructions);
});
test.each([
  ['github', main],
  ...providerCases.filter(([kind]) => kind !== 'oidc').map(([kind, argv]) => [kind, argv] as const),
] as const)('%s replaces either CEL rule independently or both together', async (kind, argv) => {
  const f = fixture();
  const run = (...args: string[]) => f.run('setup:' + kind, ...argv, '--all-products', '--json', ...args);
  const defaults = await run('--dry-run');
  const provider = defaults.provider.condition + " && assertion.tenant == 'acme'";
  const binding = "assertion.sub == 'build' &&\nassertion.environment == 'prod'";
  const flags = ['--provider-condition', provider, '--condition', binding];
  expect(await run('--dry-run', '--provider-condition', provider)).toMatchObject({
    provider: { condition: provider },
    binding: { condition: defaults.binding.condition },
  });
  expect(await run('--dry-run', '--condition', binding)).toMatchObject({
    provider: { condition: defaults.provider.condition },
    binding: { condition: binding },
  });
  expect(f.writes()).toHaveLength(0);
  const result = await run(...flags);
  expect(result.provider.condition).toBe(provider);
  expect(result.binding.condition).toBe(binding);
  expect(await run(...flags)).toMatchObject({ providerAction: 'reuse', bindingAction: 'reuse' });
  await expect(run('--update')).rejects.toMatchObject({ code: 'CONFIGURATION_CONFLICT' });
  expect(f.writes()).toHaveLength(2);
});
test.each(['--provider-condition', '--condition'])(
  'rejects an empty %s override without saving',
  async (flag) => {
    const f = fixture();
    await expect(f.run('setup:github', ...main, '--all-products', flag, '   ')).rejects.toMatchObject({
      code: 'INVALID_CONDITION',
    });
    expect(f.writes()).toHaveLength(0);
  },
);
test('custom GitHub rules report the actual scope and can reuse an ID-based provider', async () => {
  const f = fixture();
  const provider = "assertion.repository_owner_id == '123'";
  const binding = "assertion.repository_id == '456' && assertion.ref.startsWith('refs/tags/')";
  const args = [...repo, '--all-products', '--provider-condition', provider, '--condition', binding];
  const output = await f.run('setup:github', ...args);
  expect(output).toContain(provider);
  expect(output).toContain(binding);
  expect(output).not.toMatch(/all refs|case-sensitive GitHub names/);
  const result = await f.run('setup:github', ...args, '--json');
  expect(result.bindingAction).toBe('reuse');
  expect(result.usesIds).toBeUndefined();
  expect(f.writes()).toHaveLength(2);
});
test.each(kinds)('%s help includes both CEL rules and a claim reference', (kind) => {
  const cmd = COMMANDS['workload-identity:setup:' + kind]!;
  expect(cmd.description).toMatch(/Token claims and example values\nhttps:\/\//);
  expect(cmd.examples).toEqual(
    expect.arrayContaining([
      expect.stringMatching(/--provider-condition "assertion.*--condition "assertion/s),
    ]),
  );
});
test('escape GitHub expressions in audiences', () => {
  expect(instructions('github', '${{ secrets.EXAMPLE }}', { id: 'binding_test' }).code).not.toContain(
    '${{ secrets.EXAMPLE }}',
  );
});
