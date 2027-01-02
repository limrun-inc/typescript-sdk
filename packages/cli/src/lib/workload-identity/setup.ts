import { fail } from '../permissions';
import { checkConfig, type Management, type Provider, type Binding, type Saved } from './api';
import { setVariable } from './github';
import { instructions } from './instructions';
import type { Kind, Preset } from './presets';

function conflict(kind: 'provider' | 'binding', reason: string, ids: string[]) {
  return fail('CONFIGURATION_CONFLICT', `Conflicting ${kind}: ${reason}.`, [
    ...ids.map((id) => `lim workload-identity ${kind} get ${id}`),
    `Review the existing ${kind} before changing it with lim workload-identity ${kind} update.`,
  ]);
}
function matchProvider(rows: Saved<Provider>[], config: Provider) {
  const candidates = rows.filter(
    (p) =>
      p.name === config.name ||
      (p.issuer === config.issuer && p.audience === config.audience && p.condition === config.condition),
  );
  if (candidates.length > 1)
    conflict(
      'provider',
      'multiple matches',
      candidates.map((p) => p.id),
    );
  const p = candidates[0];
  if (
    p &&
    (!p.enabled ||
      p.issuer !== config.issuer ||
      p.jwksUrl !== config.jwksUrl ||
      p.condition !== config.condition ||
      p.audience !== config.audience)
  )
    conflict('provider', 'disabled or different trust settings', [p.id]);
  return p;
}
function matchBinding(rows: Saved<Binding>[], config: Binding) {
  const candidates = rows.filter(
    (b) => b.name === config.name || (b.providerId === config.providerId && b.condition === config.condition),
  );
  if (candidates.length > 1)
    conflict(
      'binding',
      'multiple matches',
      candidates.map((b) => b.id),
    );
  const b = candidates[0];
  if (b && (!b.enabled || b.providerId !== config.providerId || b.condition !== config.condition))
    conflict('binding', 'disabled or different trust settings', [b.id]);
  return b;
}

export type SetupOptions = {
  permissions: string[];
  ttl?: number;
  dryRun: boolean;
  update: boolean;
  variable: boolean;
};
export async function setup(api: Management, kind: Kind, desired: Preset, opts: SetupOptions) {
  checkConfig(desired.provider);
  const [providers, bindings] = await Promise.all([api.providers.list(), api.bindings.list()]);
  const names = desired.nameTrust;
  const saved = providers.find((p) => p.name === desired.provider.name);
  if (desired.usesIds === false && saved?.condition.startsWith('assertion.repository_owner_id == ')) {
    fail('GITHUB_IDS_REQUIRED', 'The existing GitHub provider requires numeric IDs.', [
      'Authenticate gh with read access to this repository, then rerun setup to verify the owner and repository IDs.',
    ]);
  }
  // Keep an exact name-based pair when gh first becomes available. New bindings still prefer IDs.
  if (
    names &&
    desired.usesIds &&
    saved?.condition === names.owner &&
    bindings.some(
      (b) => b.providerId === saved.id && b.name === desired.name && b.condition === names.binding,
    )
  ) {
    desired = {
      ...desired,
      provider: { ...desired.provider, condition: names.owner },
      condition: names.binding,
      usesIds: false,
    };
  }
  const previous = matchProvider(providers, desired.provider);
  const config: Binding = {
    name: desired.name,
    condition: desired.condition,
    providerId: previous?.id ?? 'pending',
    permissions: opts.permissions,
    enabled: true,
    maxSessionDurationSeconds: opts.ttl ?? 900,
  };
  checkConfig(config);
  const existing = matchBinding(bindings, config);
  if (existing) {
    config.name = existing.name;
    config.maxSessionDurationSeconds = opts.ttl ?? existing.maxSessionDurationSeconds;
  }
  const changed =
    existing &&
    (existing.maxSessionDurationSeconds !== config.maxSessionDurationSeconds ||
      JSON.stringify([...existing.permissions].sort()) !== JSON.stringify([...config.permissions].sort()));
  if (changed && !opts.update && !opts.dryRun)
    fail(
      'UPDATE_REQUIRED',
      `Binding ${existing.id} has different permissions or lifetime.`,
      [
        `lim workload-identity binding get ${existing.id}`,
        'Preview with --dry-run. Pass --update to replace its grants and apply the requested lifetime.',
      ],
      { bindingId: existing.id },
    );
  const plan = {
    organizationId: api.organizationId,
    kind,
    providerAction: previous ? 'reuse' : 'create',
    bindingAction:
      existing ?
        changed ? 'update'
        : 'reuse'
      : 'create',
    ...(desired.repo ?
      {
        repo: desired.repo,
        usesIds: desired.usesIds,
        githubVariable: opts.variable ? 'LIMRUN_BINDING_ID' : undefined,
      }
    : {}),
  };
  if (opts.dryRun)
    return {
      ...plan,
      dryRun: true as const,
      provider: previous ?? desired.provider,
      binding: { ...config, providerId: previous?.id },
      previousBinding: existing,
      requiresUpdate: Boolean(changed),
    };
  const provider = previous ?? (await api.providers.save(desired.provider));
  config.providerId = provider.id;
  let binding: Saved<Binding>;
  try {
    binding = existing && !changed ? existing : await api.bindings.save(config, existing?.id);
  } catch (err) {
    if (previous) throw err;
    const message = err instanceof Error ? err.message : 'Request failed';
    const status = (err as { status?: number })?.status;
    fail(
      'BINDING_SAVE_FAILED',
      `Provider ${provider.id} was created. Could not confirm the binding: ${message}`,
      [
        'Run lim workload-identity binding list before retrying setup. Existing matching resources will be reused.',
        ...(status === 403 ?
          ['Run lim whoami to check that your login covers every requested permission.']
        : []),
      ],
      { providerId: provider.id, status },
    );
  }
  if (opts.variable && desired.repo) await setVariable(desired.repo, binding.id);
  return {
    ...plan,
    dryRun: false as const,
    provider,
    binding,
    bindingId: binding.id,
    instructions: instructions(kind, provider.audience, binding, opts.variable),
  };
}
