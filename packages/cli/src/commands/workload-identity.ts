import { Args, Flags, type Command, type Interfaces } from '@oclif/core';
import { BaseCommand } from '../base-command';
import { fail, grants, loginHelp, products } from '../lib/permissions';
import { checkConfig, manage, type Provider, type Binding } from '../lib/workload-identity/api';
import { setup } from '../lib/workload-identity/setup';
import { detect, instructions } from '../lib/workload-identity/instructions';
import { kinds, preset, type Kind } from '../lib/workload-identity/presets';

const auth = {
  'api-key': Flags.string({
    description: 'Personal CLI key approved for workload identity management. Overrides the saved login.',
    env: 'LIM_API_KEY',
  }),
  json: BaseCommand.baseFlags.json,
  quiet: BaseCommand.baseFlags.quiet,
};
abstract class ManagementCommand extends BaseCommand {
  static baseFlags = auth as unknown as typeof BaseCommand.baseFlags;

  protected override setParsedFlags(flags: Record<string, unknown>) {
    super.setParsedFlags(flags);
    if (this.usesWorkloadIdentity())
      fail('ADMIN_LOGIN_REQUIRED', 'A workload cannot manage its own identity provider or bindings.', [
        'Run setup outside the workload. Unset LIMRUN_WORKLOAD_IDENTITY_BINDING_ID and workload token variables, including those in .env.',
        loginHelp,
      ]);
  }
}
const text = (description: string, required = false) => Flags.string({ description, required });
const grantFlags = {
  permission: Flags.string({
    multiple: true,
    description: 'Grant resource:target:action. Repeat for each grant. See lim permissions list.',
  }),
  'all-products': Flags.boolean({
    description: `Grant *:all on ${products.join(', ')}. Combine with --permission for other resources.`,
  }),
  'ttl-seconds': Flags.integer({
    min: 1,
    max: 14400,
    description: 'Maximum session lifetime, 1 to 14400 seconds. New bindings default to 900.',
  }),
};
const condition = 'CEL boolean expression over verified claims in assertion.';
const issuer = 'Exact HTTPS issuer in the OIDC token.';
const jwks = 'Public HTTPS signing keys URL (jwks_uri in the discovery document).';
const audience = 'Expected token audience. Defaults to limrun.';

const examples: Record<Kind, { args: string; provider: string; binding: string; claims: string }> = {
  github: {
    args: '--repo acme/mobile',
    provider: "assertion.repository_owner == 'acme'",
    binding: "assertion.repository == 'acme/mobile' && assertion.ref.startsWith('refs/tags/v')",
    claims: 'https://docs.github.com/en/actions/reference/security/oidc',
  },
  gitlab: {
    args: '--namespace-id 123 --project-id 456 --branch main',
    provider: "assertion.namespace_id == '123'",
    binding:
      "assertion.project_id == '456' && assertion.ref_type == 'branch' && assertion.ref == 'main' && assertion.ref_protected == 'true'",
    claims: 'https://docs.gitlab.com/ci/secrets/id_token_authentication/',
  },
  aws: {
    args: '--issuer https://example.tokens.sts.global.api.aws --role-arn arn:aws:iam::123456789012:role/ci',
    provider: "assertion['https://sts.amazonaws.com/'].aws_account == '123456789012'",
    binding: "assertion.sub == 'arn:aws:iam::123456789012:role/ci'",
    claims: 'https://docs.limrun.com/access/workload-identity-federation/aws#claims',
  },
  gcp: {
    args: '--service-account 107517467455664443765',
    provider: "assertion.sub == '107517467455664443765'",
    binding:
      "assertion.sub == '107517467455664443765' && assertion.email == 'ci@example.iam.gserviceaccount.com'",
    claims: 'https://docs.cloud.google.com/docs/authentication/token-types',
  },
  kubernetes: {
    args: '--issuer https://cluster.example.com --jwks-url https://cluster.example.com/openid/v1/jwks --namespace builds --service-account ci',
    provider: "assertion.sub.startsWith('system:serviceaccount:builds:')",
    binding:
      "assertion.sub == 'system:serviceaccount:builds:ci' && assertion['kubernetes.io'].pod.name.startsWith('runner-')",
    claims: 'https://docs.limrun.com/access/workload-identity-federation/kubernetes#claims',
  },
  e2b: {
    args: '--project-id example --template-id mobile',
    provider: "assertion.sub.startsWith('spiffe://id.e2b.dev/example/')",
    binding: "assertion.template_id == 'mobile' && assertion.sandbox_id == 'i7ukmivelrxcz505lstke'",
    claims: 'https://docs.limrun.com/access/workload-identity-federation/e2b#claims',
  },
  oidc: {
    args: '--name ci --issuer https://id.example.com --jwks-url https://id.example.com/keys',
    provider: "assertion.tenant == 'acme'",
    binding: "assertion.sub == 'ci'",
    claims: 'https://openid.net/specs/openid-connect-core-1_0.html#IDToken',
  },
};

function setupExamples(kind: Kind) {
  const { args, provider, binding } = examples[kind];
  const command = `lim workload-identity setup ${kind} ${args}`;
  const preview = "--permission 'ios:*:all' --dry-run --json";
  const custom = [command, `--provider-condition "${provider}"`, `--condition "${binding}"`, preview].join(
    ' \\\n    ',
  );
  if (kind === 'oidc') return [custom];
  if (kind === 'github')
    return [
      `${command} --all-products --dry-run --json`,
      `${command} --all-products`,
      `${command} --branch main --permission 'ios:*:all'`,
      custom,
    ];
  return [`${command} ${preview}`, custom];
}
function providerInputs(kind: Kind): Interfaces.FlagInput {
  switch (kind) {
    case 'github':
      return {
        repo: text('GitHub repository in case-sensitive OWNER/REPO form.', true),
        branch: text(
          'Restrict access to this branch. Omit to trust all refs, including tags and pull request refs.',
        ),
        'owner-id': text('Numeric GitHub owner ID. Pass with --repo-id to match immutable IDs.'),
        'repo-id': text('Numeric GitHub repository ID. Pass with --owner-id.'),
      };
    case 'gitlab':
      return {
        'namespace-id': text('GitLab.com namespace ID.', true),
        'project-id': text('GitLab project ID.', true),
        branch: text('Trusted branch.', true),
      };
    case 'e2b':
      return { 'project-id': text('E2B project ID.', true), 'template-id': text('E2B template ID.', true) };
    case 'gcp':
      return {
        'service-account': text(
          "Numeric service account ID. Run gcloud iam service-accounts describe EMAIL --format='value(uniqueId)'.",
          true,
        ),
      };
    case 'aws':
      return {
        issuer: text(issuer + ' Run aws iam get-outbound-web-identity-federation-info.', true),
        'role-arn': text('Trusted IAM role ARN.', true),
      };
    case 'kubernetes':
      return {
        issuer: text(issuer + ' Run kubectl get --raw /.well-known/openid-configuration.', true),
        'jwks-url': text(jwks, true),
        namespace: text('Kubernetes namespace.', true),
        'service-account': text('Service account name.', true),
      };
    case 'oidc':
      return {
        issuer: text(issuer, true),
        'jwks-url': text(jwks, true),
      };
  }
}
function showInstructions(guide: ReturnType<typeof instructions>, id: string, audience: string) {
  return [
    `Binding ID: ${id}`,
    `Audience: ${audience}`,
    guide.step,
    '',
    guide.code,
    '',
    'Check the organization and permissions in the lim whoami result.',
    `Show again: lim workload-identity binding instructions ${id}`,
  ].join('\n');
}

function setupCommand(kind: Kind): Command.Class {
  const extra = providerInputs(kind);
  return class Setup extends ManagementCommand {
    static summary = `Configure ${
      {
        github: 'GitHub Actions',
        gitlab: 'GitLab.com',
        aws: 'AWS',
        gcp: 'Google Cloud',
        e2b: 'E2B',
        oidc: 'OIDC',
        kubernetes: 'Kubernetes',
      }[kind]
    } workload identity without prompts`;
    static description = [
      'Create or reuse a provider and binding. Pass --permission or --all-products. Preview both rules with --dry-run. Setup prints instructions and leaves your workflow unchanged. --quiet prints the binding ID.',
      'Both CEL rules must pass. Use assertion to read verified token claims such as assertion.sub. ' +
        (kind === 'oidc' ?
          'Supply both rules. Check your issuer for custom claims.'
        : 'Each override replaces its entire generated rule. Include every restriction you want to keep.'),
      'Token claims and example values\n' + examples[kind].claims,
      loginHelp,
    ].join('\n\n');
    static examples = setupExamples(kind);
    static flags = {
      ...auth,
      ...grantFlags,
      ...extra,
      'provider-condition': text(
        kind === 'oidc' ?
          'CEL rule for the trusted tenant.'
        : 'Replace the provider CEL rule that restricts the trusted tenant.',
        kind === 'oidc',
      ),
      condition: text(
        kind === 'oidc' ?
          'CEL rule for this workload.'
        : 'Replace the binding CEL rule, including any workload and branch restrictions.',
        kind === 'oidc',
      ),
      name: text('Binding name. Defaults to the workload identity.', kind === 'oidc'),
      'provider-name': text('Provider name. Defaults to the trusted owner.'),
      audience: text(audience),
      'dry-run': Flags.boolean({
        description: 'Show the planned configuration without saving changes.',
      }),
      update: Flags.boolean({
        description:
          'Replace permissions and any specified lifetime on the matching binding. Never changes trust conditions.',
      }),
    };
    async run() {
      const { flags: f } = await this.parse(Setup);
      this.setParsedFlags(f);
      const permissions = grants(f.permission, f['all-products']);
      const desired = preset(kind, f);
      const result = await manage(this.client, (api) =>
        setup(api, kind, desired, {
          permissions,
          ttl: f['ttl-seconds'],
          dryRun: f['dry-run'],
          update: f.update,
        }),
      );
      if (f.json) return this.outputJson(result);
      if (result.dryRun) return this.output(JSON.stringify(result, null, 2));
      if (f.quiet) return this.output(result.bindingId);
      this.output(
        [
          `Organization: ${result.organizationId}`,
          `Provider: ${result.provider.name} (${result.providerAction})`,
          `Binding: ${result.binding.name} (${result.bindingAction})`,
          `Permissions: ${result.binding.permissions.join(', ')}`,
          ...(f['provider-condition'] !== undefined || f.condition !== undefined ?
            [
              `Provider condition: ${result.provider.condition}`,
              `Binding condition: ${result.binding.condition}`,
            ]
          : kind === 'github' ?
            [
              `GitHub ref: ${
                desired.branch ?
                  'refs/heads/' + desired.branch
                : 'all refs (including tags and pull request refs)'
              }`,
            ]
          : []),
          ...(result.usesIds === false ?
            [
              'Trust uses case-sensitive GitHub names. Review the binding after renames because names can be reused.',
            ]
          : []),
          showInstructions(result.instructions, result.bindingId, result.provider.audience),
        ].join('\n'),
      );
    }
  };
}

const id = { id: Args.string({ required: true, description: 'ID from the corresponding list command.' }) };
type Resource = 'provider' | 'binding';
function readCommand(resource: Resource, action: 'list' | 'get' | 'delete'): Command.Class {
  return class Read extends ManagementCommand {
    static summary = `${
      action === 'list' ? 'List'
      : action === 'get' ? 'Show'
      : 'Delete'
    } workload identity ${resource}${action === 'list' ? 's' : ''}`;
    static description =
      loginHelp +
      (action === 'delete' ?
        ' Deletion stops new exchanges after replication. Issued tokens keep their expiry.'
      : '');
    static args = action === 'list' ? {} : id;
    static flags = auth;
    async run() {
      const { flags, args } = await this.parse(Read);
      this.setParsedFlags(flags);
      await manage(this.client, async (api) => {
        const collection = resource === 'provider' ? api.providers : api.bindings;
        if (action === 'list') {
          const rows = await collection.list();
          if (flags.json) return this.outputJson(rows);
          if (flags.quiet) return this.output(rows.map((r) => r.id).join('\n'));
          if (!rows.length) return this.output(`No ${resource}s. See lim workload-identity setup --help.`);
          return this.outputTable(
            ['ID', 'Name', 'Enabled', resource === 'provider' ? 'Issuer' : 'Provider'],
            rows.map((r) => [r.id, r.name, String(r.enabled), 'issuer' in r ? r.issuer : r.providerId]),
          );
        }
        const key = args.id!;
        if (action === 'delete') {
          const result = await collection.remove(key);
          return this.outputResult(result, flags.quiet ? key : `Deleted ${resource} ${key}.`);
        }
        const result = await collection.get(key);
        this.outputResult(result, flags.quiet ? result.id : JSON.stringify(result, null, 2));
      });
    }
  };
}

const enabled = () =>
  Flags.boolean({
    allowNo: true,
    description: 'Use --no-enabled to disable. New resources default to enabled.',
  });
const idArgs = (create: boolean) => (create ? {} : id);
function writeProvider(create: boolean): Command.Class {
  return class Write extends ManagementCommand {
    static summary = (create ? 'Create' : 'Update') + ' an OIDC provider';
    static description = `${loginHelp} Changes to a provider affect all bindings using it.`;
    static flags = {
      ...auth,
      issuer: text(issuer, create),
      'jwks-url': text(jwks, create),
      audience: text(audience),
      condition: text(condition, create),
      name: text('Provider name.', create),
      enabled: enabled(),
    };
    static examples = [
      create ?
        `lim workload-identity provider create --name acme --issuer https://id.example.com --jwks-url https://id.example.com/keys --condition "assertion.tenant == 'acme'"`
      : 'lim workload-identity provider update PROVIDER_ID --no-enabled',
    ];
    static args = idArgs(create);
    async run() {
      const { flags: f, args } = await this.parse(Write);
      this.setParsedFlags(f);
      if (
        !create &&
        [f.name, f.condition, f.issuer, f['jwks-url'], f.audience, f.enabled].every((v) => v === undefined)
      )
        fail('MISSING_INPUT', 'Specify a provider change.', [
          'See lim workload-identity provider update --help.',
        ]);
      await manage(this.client, async (api) => {
        const old = create ? undefined : await api.providers.get(args.id!);
        const config: Provider = {
          name: f.name ?? old!.name,
          issuer: f.issuer ?? old!.issuer,
          jwksUrl: f['jwks-url'] ?? old!.jwksUrl,
          condition: f.condition ?? old!.condition,
          audience: f.audience ?? old?.audience ?? 'limrun',
          enabled: f.enabled ?? old?.enabled ?? true,
        };
        checkConfig(config);
        const saved = await api.providers.save(config, old?.id);
        this.outputResult(
          saved,
          f.quiet ?
            saved.id
          : `Provider ${saved.id} saved. Use --provider-id ${saved.id} with lim workload-identity binding create.`,
        );
      });
    }
  };
}
function writeBinding(create: boolean): Command.Class {
  return class Write extends ManagementCommand {
    static summary = (create ? 'Create' : 'Update') + ' a workload permission binding';
    static description = `${loginHelp} Passing permissions replaces the entire grant list. Use lim permissions list for all resources.`;
    static args = idArgs(create);
    static flags = {
      ...auth,
      ...grantFlags,
      name: text('Binding name.', create),
      'provider-id': text('Provider from lim workload-identity provider list.', create),
      condition: text(condition, create),
      enabled: enabled(),
    };
    static examples = [
      create ?
        `lim workload-identity binding create --provider-id PROVIDER_ID --name ci --condition "assertion.sub == 'ci'" --permission 'ios:*:all'`
      : "lim workload-identity binding update BINDING_ID --permission 'proxy:*:connect' --permission 'ios:*:all'",
    ];
    async run() {
      const { flags: f, args } = await this.parse(Write);
      this.setParsedFlags(f);
      const requested =
        create || f.permission || f['all-products'] ? grants(f.permission, f['all-products']) : undefined;
      if (
        !create &&
        [f.name, f.condition, f['provider-id'], requested, f['ttl-seconds'], f.enabled].every(
          (v) => v === undefined,
        )
      )
        fail('MISSING_INPUT', 'Specify a binding change.', [
          'See lim workload-identity binding update --help.',
        ]);
      await manage(this.client, async (api) => {
        const old = create ? undefined : await api.bindings.get(args.id!);
        const config: Binding = {
          name: f.name ?? old!.name,
          providerId: f['provider-id'] ?? old!.providerId,
          condition: f.condition ?? old!.condition,
          permissions: requested ?? old!.permissions,
          maxSessionDurationSeconds: f['ttl-seconds'] ?? old?.maxSessionDurationSeconds ?? 900,
          enabled: f.enabled ?? old?.enabled ?? true,
        };
        checkConfig(config);
        const provider = await api.providers.get(config.providerId);
        const binding = await api.bindings.save(config, old?.id);
        const guide = instructions(detect(provider, binding), provider.audience, binding);
        this.outputResult(
          { ...binding, instructions: guide },
          f.quiet ? binding.id : showInstructions(guide, binding.id, provider.audience),
        );
      });
    }
  };
}
class Instructions extends ManagementCommand {
  static summary = 'Print provider setup and verification instructions for an existing binding';
  static args = id;
  static flags = {
    ...auth,
    format: Flags.string({
      options: [...kinds],
      description: 'Override provider detection, for example --format kubernetes for a custom cluster.',
    }),
  };
  async run() {
    const { flags, args } = await this.parse(Instructions);
    this.setParsedFlags(flags);
    await manage(this.client, async (api) => {
      const b = await api.bindings.get(args.id),
        p = await api.providers.get(b.providerId);
      const guide = instructions((flags.format as Kind | undefined) ?? detect(p, b), p.audience, b);
      this.outputResult(
        { bindingId: b.id, audience: p.audience, enabled: p.enabled && b.enabled, instructions: guide },
        (p.enabled && b.enabled ? '' : 'Provider or binding disabled.\n') +
          showInstructions(guide, b.id, p.audience),
      );
    });
  }
}
export const COMMANDS: Record<string, Command.Class> = {
  'workload-identity:binding:instructions': Instructions,
};
for (const kind of kinds) COMMANDS['workload-identity:setup:' + kind] = setupCommand(kind);
for (const resource of ['provider', 'binding'] as const) {
  for (const action of ['get', 'list', 'delete'] as const)
    COMMANDS[`workload-identity:${resource}:${action}`] = readCommand(resource, action);
  for (const action of ['create', 'update'] as const)
    COMMANDS[`workload-identity:${resource}:${action}`] = (
      resource === 'provider' ? writeProvider : writeBinding)(action === 'create');
}
