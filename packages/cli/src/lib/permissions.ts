import catalog from './permission-catalog.json';

export const reference = 'lim permissions list';
export const products = catalog.filter((r) => r.instance).map((r) => r.resource);
export const loginHelp =
  'Run lim login outside CI as an organization admin. Keep Manage workload identity checked (the default) and approve the permissions the job needs. Unset LIM_API_KEY in your shell and .env if it overrides the login.';

export function fail(
  code: string,
  message: string,
  suggestions: string[],
  details: { bindingId?: string; providerId?: string; status?: number } = {},
): never {
  throw Object.assign(new Error(message), { code, suggestions, ...details });
}

const descriptions: Record<string, string> = {
  accesstoken:
    'Delegate permissions to short-lived access tokens. A workload can grant only permissions it holds.',
  analytics: 'Read organization usage analytics.',
  android: 'Android emulator instances.',
  apikey: 'Manage API keys as a signed-in member.',
  applerelay: 'Connect to the Apple relay.',
  asset: 'Store and retrieve files. Creation requires * or a name target.',
  billing: 'Billing operations require a signed-in person with the appropriate billing account role.',
  chrome: 'Chrome browser instances.',
  device: 'Install an app on a physical device.',
  gradle: 'Gradle build instances.',
  idtoken:
    'Allow instances you create to request OIDC tokens for external services. The instance role must include idtoken:*:create.',
  ios: 'iOS simulator instances.',
  macos: 'macOS virtual machines.',
  member: 'Manage organization membership as a signed-in member.',
  nodepool: 'Read or manage organization node pools.',
  organization: 'Manage organization settings as a signed-in member.',
  proxy: 'Use proxy:*:connect to route instance traffic through a proxy. Managing proxies requires all.',
  remotecache: 'Read or populate the remote build cache.',
  remoteexecution: 'Run remote build actions.',
  secret: 'Read or manage named secrets.',
  support:
    'Create opens tickets and submits feedback. Read covers organization conversations. Write allows replies and changes to email recipients.',
  tunnel: 'Connect to or manage private tunnels.',
  windows: 'Windows virtual machines.',
  xcode: 'Xcode build instances.',
};

export function describe(resource: string) {
  const row = catalog.find((r) => r.resource === resource);
  if (!row)
    fail('UNKNOWN_RESOURCE', `Unknown permission resource '${resource}'.`, [
      `Choose from ${catalog.map((r) => r.resource).join(', ')}. See ${reference}.`,
    ]);
  const targets = ['*'];
  if (row.instance || ['asset', 'secret', 'tunnel', 'nodepool', 'proxy'].includes(resource))
    targets.push('<id>');
  if (row.nameActions.length) targets.push('name/<path>', 'name/<folder>/*');
  const examples = [`${resource}:*:${row.actions.includes('read') ? 'read' : row.actions[0]}`];
  if (row.nameActions.length) examples.push(`${resource}:name/ci/*:all`);
  if (resource === 'proxy') examples.push('proxy:*:connect');
  if (resource === 'support') examples.push('support:*:create', 'support:*:write');
  return { ...row, description: descriptions[resource], targets, examples };
}
export const resources = catalog.map((r) => describe(r.resource));

/** Check the offline grammar. Server-side evaluation checks CEL and the caller's authority. */
export function validate(permission: string, binding = false) {
  const first = permission.indexOf(':'),
    last = permission.lastIndexOf(':');
  const resource = permission.slice(0, first),
    target = permission.slice(first + 1, last),
    action = permission.slice(last + 1);
  const hint = `Run ${reference} for supported resources and actions.`;
  if (first < 1 || last <= first + 1 || !action || !target.trim())
    fail('INVALID_PERMISSION', 'Expected resource:target:action.', ["Example: 'ios:*:read'.", hint]);
  if (resource === '*') {
    if (binding)
      fail('WILDCARD_RESOURCE', 'Workload bindings require explicit resource types.', [
        "Use --permission 'ios:*:all' or --all-products for the seven instance products.",
        hint,
      ]);
    if (target !== '*' || !catalog.some((r) => r.apiKeyActions.includes(action)))
      fail('INVALID_PERMISSION', 'A resource wildcard requires a wildcard target and a supported action.', [
        hint,
      ]);
    return { permission, workloadIdentity: false, apiKey: true, accessToken: action === 'all' };
  }
  const row = describe(resource);
  const help = `Run lim permissions describe ${resource}.`;
  if (row.instance && action === 'create' && target !== '*')
    fail('INVALID_TARGET', 'Instance creation needs a wildcard target.', [
      `Use '${resource}:*:create' or scope creation to a folder with '${resource}:name/ci/*:all'.`,
      help,
    ]);
  if (binding && !row.workloadIdentityActions.length)
    fail('UNSUPPORTED_RESOURCE', `Workload bindings cannot grant ${resource}.`, [hint]);
  const actions = target.startsWith('name/') ? row.nameActions : row.actions;
  if (!actions.includes(action) || (binding && !row.workloadIdentityActions.includes(action)))
    fail('INVALID_ACTION', `Invalid action or target for ${resource}.`, [
      actions.length ?
        `Supported actions for this target: ${actions.join(', ')}.`
      : `Use ${row.targets.join(' or ')}.`,
      ...(actions.length === 1 && target === '*' ? [`Use '${resource}:*:${actions[0]}'.`] : []),
      help,
    ]);
  const invalidTarget = (): never =>
    fail('INVALID_TARGET', `Invalid target for ${resource}:${action}.`, [
      `Targets: ${row.targets.join(', ')}.`,
      help,
    ]);
  const template = target.includes('${');
  if (target.startsWith('name/')) {
    const name = target.slice(5).replace(/\$\{[^{}]+\}/g, 'x');
    if (name.includes('${') || Buffer.byteLength(permission) > 4096) invalidTarget();
    if (row.instance) {
      const folder = name.endsWith('/*'),
        path = folder ? name.slice(0, -2) : name;
      if (path.length > (folder ? 208 : 256) || !/^[a-z0-9][a-z0-9._-]*(\/[a-z0-9][a-z0-9._-]*)*$/.test(path))
        invalidTarget();
    } else if (
      Buffer.byteLength(name) > 512 ||
      /[\\\p{Cc}]/u.test(name) ||
      name.split('/').some((s) => !s || s === '.' || s === '..')
    )
      invalidTarget();
  } else if (target !== '*') {
    if (
      !row.targets.includes('<id>') ||
      !/^[a-z_]+_[0-7][0-9a-hjkmnp-tv-z]{25}$/.test(target) ||
      (!target.startsWith(resource + '_') && !(resource === 'xcode' && target.startsWith('sandbox_'))) ||
      (resource === 'asset' && action === 'create')
    )
      invalidTarget();
  }
  return {
    permission,
    workloadIdentity: row.workloadIdentityActions.includes(action),
    apiKey: !template && row.apiKeyActions.includes(action),
    accessToken: !template && row.workloadIdentityActions.length > 0,
    ...(template ? { requiresServerValidation: true } : {}),
  };
}

export function grants(input: string[] | undefined, all: boolean) {
  const values = Array.from(new Set([...(all ? products.map((p) => p + ':*:all') : []), ...(input ?? [])]));
  if (!values.length)
    fail('MISSING_PERMISSIONS', 'Choose what the workload may do.', [
      "Pass --permission 'ios:*:all' (repeatable) or --all-products.",
      `See ${reference}.`,
    ]);
  if (values.length > 100)
    fail('TOO_MANY_PERMISSIONS', 'A binding takes up to 100 grants.', [`See ${reference}.`]);
  for (const value of values) validate(value, true);
  return values;
}
