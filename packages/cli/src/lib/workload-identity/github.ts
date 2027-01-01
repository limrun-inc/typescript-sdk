import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { fail } from '../permissions';

const execute = promisify(execFile);
async function run(command: string, args: string[]) {
  const { stdout } = await execute(command, args, {
    timeout: 15000,
    env: { ...process.env, GH_PROMPT_DISABLED: '1', GIT_TERMINAL_PROMPT: '0' },
  });
  return stdout.trim();
}
const repoPattern = /^[A-Za-z0-9][A-Za-z0-9-]*\/[A-Za-z0-9_.-]+$/;
export async function repository(input?: string, branch?: string) {
  const remote =
    input === undefined ? await run('git', ['config', '--get', 'remote.origin.url']).catch(() => '') : '';
  const repo =
    input ??
    /^(?:https:\/\/github\.com\/|(?:ssh:\/\/)?git@github\.com[:/])([^/]+\/[^/]+?)\/?$/i
      .exec(remote)?.[1]
      ?.replace(/\.git$/, '');
  if (!repo || !repoPattern.test(repo) || /\/\.{1,2}$/.test(repo))
    fail('MISSING_REPOSITORY', 'Expected a GitHub repository.', [
      'Pass --repo OWNER/REPO or run inside a repository with a github.com origin.',
    ]);
  const metadata = await run('gh', [
    'api',
    '--hostname',
    'github.com',
    'repos/' + repo,
    '--jq',
    '[.full_name, .default_branch, (.owner.id | tostring), (.id | tostring)] | @tsv',
  ]).catch(() => '');
  const [canonical, defaultBranch, ownerId, repoId] = metadata.split('\t');
  if (canonical && canonical.toLowerCase() !== repo.toLowerCase())
    fail('REPOSITORY_CHANGED', 'The repository has moved.', [
      'Check its current owner and pass --repo OWNER/REPO.',
    ]);
  const ref = branch ?? defaultBranch;
  if (ref && (/[\p{Cc} ~^:?*\[\\]/u.test(ref) || ref.startsWith('refs/heads/')))
    fail('INVALID_BRANCH', 'Expected a short branch name.', [
      'Pass --branch main without the refs/heads/ prefix.',
    ]);
  if (!ref?.trim())
    fail('MISSING_BRANCH', 'Could not determine the default branch.', [
      'Pass --branch main or authenticate gh with access to this repository.',
    ]);
  return {
    repo: canonical || repo,
    branch: ref,
    ...(/^\d+$/.test(ownerId ?? '') && /^\d+$/.test(repoId ?? '') ? { ownerId, repoId } : {}),
  };
}
export async function setVariable(repo: string, bindingId: string) {
  const args = ['variable', 'set', 'LIMRUN_BINDING_ID', '--repo', 'github.com/' + repo, '--body', bindingId];
  try {
    await run('gh', args);
  } catch {
    fail(
      'GITHUB_VARIABLE_FAILED',
      `Binding ${bindingId} is saved. Could not set the Actions variable.`,
      [
        'Check gh authentication and repository variable write access, then run:',
        'gh ' + args.join(' '),
        'lim workload-identity binding instructions ' + bindingId,
      ],
      { bindingId },
    );
  }
}
