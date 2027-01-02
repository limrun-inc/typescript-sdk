import { createHash } from 'node:crypto';
import { fail } from '../permissions';
import type { Provider } from './api';

export const kinds = ['github', 'gitlab', 'kubernetes', 'e2b', 'gcp', 'aws', 'oidc'] as const;
export type Kind = (typeof kinds)[number];
export const issuers = {
  github: 'https://token.actions.githubusercontent.com',
  gitlab: 'https://gitlab.com',
  gcp: 'https://accounts.google.com',
  e2b: 'https://id.e2b.dev',
};
export type Options = {
  repo?: string;
  'owner-id'?: string;
  'repo-id'?: string;
  branch?: string;
  issuer?: string;
  'jwks-url'?: string;
  audience?: string;
  name?: string;
  'namespace-id'?: string;
  'project-id'?: string;
  namespace?: string;
  'service-account'?: string;
  'template-id'?: string;
  'role-arn'?: string;
  'provider-condition'?: string;
  condition?: string;
  'provider-name'?: string;
};
export type Preset = {
  provider: Provider;
  name: string;
  condition: string;
  repo?: string;
  branch?: string;
  usesIds?: boolean;
};
function short(value: string) {
  return Buffer.byteLength(value) <= 128 ?
      value
    : value.slice(0, 24) + '-' + createHash('sha256').update(value).digest('hex').slice(0, 20);
}
// CEL string literals protect conditions even when a branch name contains quotes.
function literal(value: string) {
  return "'" + value.replace(/\\/g, '\\\\').replace(/'/g, "\\'") + "'";
}
export function preset(kind: Kind, f: Options): Preset {
  const need = (key: keyof Options) => {
    const value = f[key];
    if (!value?.trim() || /[\p{Cc}]/u.test(value))
      fail('MISSING_INPUT', `Pass --${key} for ${kind}.`, [
        `See lim workload-identity setup ${kind} --help.`,
      ]);
    return value;
  };
  function build(
    owner: string,
    name: string,
    issuer: string,
    jwksUrl: string,
    ownerCondition = '',
    condition = '',
  ): Preset {
    return {
      provider: {
        name: f['provider-name'] ?? short(kind + '-' + owner),
        issuer,
        jwksUrl,
        audience: f.audience ?? 'limrun',
        condition: f['provider-condition'] ?? ownerCondition,
        enabled: true,
      },
      name: f.name ?? short(kind + '-' + name),
      condition: f.condition ?? condition,
    };
  }
  switch (kind) {
    case 'github': {
      const repo = need('repo');
      if (!/^[A-Za-z0-9][A-Za-z0-9-]*\/[A-Za-z0-9_.-]+$/.test(repo) || /\/\.{1,2}$/.test(repo))
        fail('INVALID_REPOSITORY', 'Expected a GitHub repository.', ['Pass --repo OWNER/REPO.']);
      const branch = f.branch;
      if (
        branch !== undefined &&
        (!branch || /[\p{Cc} ~^:?*\[\\]/u.test(branch) || branch.startsWith('refs/heads/'))
      )
        fail('INVALID_BRANCH', 'Expected a short branch name.', [
          'Pass --branch main without the refs/heads/ prefix.',
        ]);
      const ownerId = f['owner-id'],
        repoId = f['repo-id'];
      if (
        (ownerId !== undefined || repoId !== undefined) &&
        (!/^[1-9][0-9]*$/.test(ownerId ?? '') || !/^[1-9][0-9]*$/.test(repoId ?? ''))
      )
        fail('INVALID_GITHUB_IDS', 'Expected both numeric GitHub IDs.', [
          'Pass --owner-id and --repo-id together or omit both to match exact names.',
        ]);
      const owner = repo.split('/')[0]!;
      const target =
        repoId ? `assertion.repository_id == ${literal(repoId)}` : `assertion.repository == ${literal(repo)}`;
      return {
        ...build(
          owner,
          branch ? repo + '@' + branch : repo,
          issuers.github,
          issuers.github + '/.well-known/jwks',
          ownerId ?
            `assertion.repository_owner_id == ${literal(ownerId)}`
          : `assertion.repository_owner == ${literal(owner)}`,
          branch ? `${target} && assertion.ref == ${literal('refs/heads/' + branch)}` : target,
        ),
        repo,
        branch,
        // A custom rule can use arbitrary claims, independent of the ID flags.
        usesIds:
          f['provider-condition'] === undefined && f.condition === undefined ? Boolean(repoId) : undefined,
      };
    }
    case 'gitlab': {
      const group = need('namespace-id'),
        project = need('project-id'),
        branch = need('branch');
      return build(
        group,
        project + '@' + branch,
        issuers.gitlab,
        issuers.gitlab + '/oauth/discovery/keys',
        `assertion.namespace_id == ${literal(group)}`,
        `assertion.project_id == ${literal(
          project,
        )} && assertion.ref_type == 'branch' && assertion.ref == ${literal(branch)}`,
      );
    }
    case 'kubernetes': {
      const ns = need('namespace'),
        sa = need('service-account'),
        issuer = need('issuer');
      const sub = `system:serviceaccount:${ns}:${sa}`;
      return build(
        issuer + '-' + ns,
        issuer + '-' + ns + '-' + sa,
        issuer,
        need('jwks-url'),
        `assertion.sub.startsWith(${literal('system:serviceaccount:' + ns + ':')})`,
        `assertion.sub == ${literal(sub)}`,
      );
    }
    case 'e2b': {
      const project = need('project-id'),
        template = need('template-id');
      if (!/^[a-zA-Z0-9_-]+$/.test(project))
        fail('INVALID_PROJECT', 'Expected an E2B project ID.', [
          'Pass --project-id with the project ID only.',
        ]);
      return build(
        project,
        project + '-' + template,
        issuers.e2b,
        issuers.e2b + '/.well-known/jwks.json',
        `assertion.sub.startsWith(${literal('spiffe://id.e2b.dev/' + project + '/')})`,
        `assertion.template_id == ${literal(template)}`,
      );
    }
    case 'gcp': {
      const id = need('service-account'),
        check = `assertion.sub == ${literal(id)}`;
      if (!/^\d+$/.test(id))
        fail('INVALID_SERVICE_ACCOUNT', 'Google requires the numeric service account ID.', [
          "Run gcloud iam service-accounts describe EMAIL --format='value(uniqueId)'",
        ]);
      return build(id, id, issuers.gcp, 'https://www.googleapis.com/oauth2/v3/certs', check, check);
    }
    case 'aws': {
      const issuer = need('issuer'),
        arn = need('role-arn'),
        check = `assertion.sub == ${literal(arn)}`;
      return build(arn, arn, issuer, issuer + '/.well-known/jwks.json', check, check);
    }
    case 'oidc':
      return build(need('issuer'), need('name'), need('issuer'), need('jwks-url'));
  }
}
